import { Hono } from 'hono'
import type { AppEnv } from '../api-helpers'
import {
  createSession, destroySession, jsonError, audit, notify, requireUser, type SessionUser,
} from '../api-helpers'
import { all, first, run, insertId, getSetting } from '../db'
import { hashPassword, verifyPassword, normalizeEmail, isValidEmail, clampText } from '../lib'

const auth = new Hono<AppEnv>()

function publicUser(u: SessionUser) {
  return {
    id: u.id, name: u.name, email: u.email, phone: u.phone, city: u.city,
    role: u.role, speciality: u.speciality, barNumber: u.bar_number,
  }
}

/* ------------------------------ التسجيل ------------------------------ */

auth.post('/register', async (c) => {
  const allow = await getSetting(c.env.DB, 'allow_registration', '1')
  if (allow !== '1') return jsonError(c, 'التسجيل متوقف حالياً. تواصل مع المكتب مباشرة.', 403)

  const body: any = await c.req.json().catch(() => ({}))
  const name = clampText(body.name, 120)
  const email = normalizeEmail(body.email)
  const password = String(body.password || '')
  const phone = clampText(body.phone, 30)
  const city = clampText(body.city, 60)

  if (name.length < 3) return jsonError(c, 'الاسم الكامل مطلوب (3 أحرف على الأقل)')
  if (!isValidEmail(email)) return jsonError(c, 'البريد الإلكتروني غير صحيح')
  if (password.length < 6) return jsonError(c, 'كلمة المرور يجب أن تكون 6 أحرف على الأقل')
  if (phone && !/^[+0-9\s()-]{8,20}$/.test(phone)) return jsonError(c, 'رقم الهاتف غير صحيح')

  const exists = await first<{ id: number }>(c.env.DB, 'SELECT id FROM users WHERE email = ?', email)
  if (exists) return jsonError(c, 'هذا البريد مسجل مسبقاً. جرّب تسجيل الدخول.', 409)

  const hash = await hashPassword(password)
  const id = await insertId(
    c.env.DB,
    'INSERT INTO users (name, email, phone, city, password_hash, role) VALUES (?, ?, ?, ?, ?, ?)',
    name, email, phone || null, city || null, hash, 'client'
  )
  await createSession(c, id, c.req.header('user-agent'))
  await notify(c.env.DB, id, 'مرحباً بك في المنصة', 'تم إنشاء حسابك بنجاح. يمكنك الآن تقديم أول استشارة قانونية.', '#/new', 'success')
  await audit(c.env, id, 'user.register', 'user', id)
  const user = await first<any>(c.env.DB, 'SELECT * FROM users WHERE id = ?', id)
  return c.json({ ok: true, user: publicUser(user) })
})

/* ------------------------------ الدخول ------------------------------ */

auth.post('/login', async (c) => {
  const body: any = await c.req.json().catch(() => ({}))
  const email = normalizeEmail(body.email)
  const password = String(body.password || '')
  if (!email || !password) return jsonError(c, 'أدخل البريد الإلكتروني وكلمة المرور')

  const user = await first<any>(
    c.env.DB,
    'SELECT id, name, email, phone, city, role, speciality, bar_number, active, password_hash FROM users WHERE email = ?',
    email
  )
  const genericFail = () => jsonError(c, 'البريد الإلكتروني أو كلمة المرور غير صحيحة', 401)
  if (!user) { await hashPassword('timing-equalizer'); return genericFail() }
  const valid = await verifyPassword(password, user.password_hash)
  if (!valid) return genericFail()
  if (!user.active) return jsonError(c, 'الحساب معطّل. تواصل مع إدارة المكتب.', 403)

  await createSession(c, user.id, c.req.header('user-agent'))
  await audit(c.env, user.id, 'user.login', 'user', user.id)
  delete user.password_hash
  return c.json({ ok: true, user: publicUser(user) })
})

auth.post('/logout', async (c) => {
  await destroySession(c)
  return c.json({ ok: true })
})

auth.get('/me', async (c) => {
  const user = c.get('user') as SessionUser | null
  if (!user) return c.json({ ok: true, user: null })
  return c.json({ ok: true, user: publicUser(user) })
})

/* ------------------------------ تعديل الملف ------------------------------ */

auth.put('/me', async (c) => {
  const me = requireUser(c)
  const body: any = await c.req.json().catch(() => ({}))
  const name = clampText(body.name ?? me.name, 120)
  const phone = clampText(body.phone ?? me.phone ?? '', 30)
  const city = clampText(body.city ?? me.city ?? '', 60)
  if (name.length < 3) return jsonError(c, 'الاسم الكامل مطلوب')
  await run(c.env.DB, 'UPDATE users SET name = ?, phone = ?, city = ? WHERE id = ?', name, phone || null, city || null, me.id)
  if (body.password) {
    const pwd = String(body.password)
    if (pwd.length < 6) return jsonError(c, 'كلمة المرور الجديدة قصيرة (6 أحرف على الأقل)')
    if (!body.currentPassword) return jsonError(c, 'أدخل كلمة المرور الحالية')
    const row = await first<any>(c.env.DB, 'SELECT password_hash FROM users WHERE id = ?', me.id)
    const ok = await verifyPassword(String(body.currentPassword), row.password_hash)
    if (!ok) return jsonError(c, 'كلمة المرور الحالية غير صحيحة', 403)
    await run(c.env.DB, 'UPDATE users SET password_hash = ? WHERE id = ?', await hashPassword(pwd), me.id)
  }
  return c.json({ ok: true })
})

/* ------------------------------ الفريق (محامون) ------------------------------ */

auth.get('/lawyers', async (c) => {
  const rows = await all<any>(
    c.env.DB,
    `SELECT u.id, u.name, u.speciality, u.city, u.role, p.last_seen,
            (SELECT COUNT(*) FROM consultations c WHERE c.lawyer_id = u.id AND c.status IN ('open','new')) AS load
       FROM users u LEFT JOIN presence p ON p.user_id = u.id
      WHERE u.role IN ('lawyer','admin') AND u.active = 1 ORDER BY u.role DESC, u.id`
  )
  return c.json({
    ok: true,
    lawyers: rows.map((u) => ({
      id: u.id, name: u.name, speciality: u.speciality, city: u.city, role: u.role,
      online: u.last_seen ? Date.now() - new Date(String(u.last_seen).replace(' ', 'T') + 'Z').getTime() < 90000 : false,
      load: u.load,
    })),
  })
})

export default auth
