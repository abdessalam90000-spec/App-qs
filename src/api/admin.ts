import { Hono } from 'hono'
import type { AppEnv } from '../api-helpers'
import { jsonError, requireStaff, requireUser, audit, notify } from '../api-helpers'
import { all, first, run, insertId, getSetting, setSetting } from '../db'
import { hashPassword, clampText, nowIso, formatDate, statusLabel, money, normalizeEmail, isValidEmail } from '../lib'

const admin = new Hono<AppEnv>()

admin.use('*', async (c, next) => {
  const user = c.get('user')
  if (!user) return jsonError(c, 'يجب تسجيل الدخول', 401)
  if (user.role !== 'admin' && user.role !== 'lawyer') return jsonError(c, 'صلاحيات غير كافية', 403)
  await next()
})

/* ============================ الإحصائيات ============================ */

admin.get('/stats', async (c) => {
  const db = c.env.DB
  const totals = await first<any>(
    db,
    `SELECT
       (SELECT COUNT(*) FROM consultations) AS consultations,
       (SELECT COUNT(*) FROM consultations WHERE status IN ('new','open')) AS active,
       (SELECT COUNT(*) FROM consultations WHERE status = 'closed') AS closed,
       (SELECT COUNT(*) FROM users WHERE role = 'client') AS clients,
       (SELECT COUNT(*) FROM users WHERE role IN ('lawyer','admin')) AS staff,
       (SELECT COALESCE(SUM(amount),0) FROM payments WHERE status = 'confirmed') AS revenue,
       (SELECT COUNT(*) FROM payments WHERE status = 'pending') AS pendingPayments,
       (SELECT COUNT(*) FROM messages WHERE read_at IS NULL) AS unreadMessages,
       (SELECT COUNT(*) FROM receipts WHERE status = 'issued') AS receipts,
       (SELECT COUNT(*) FROM petitions) AS petitions,
       (SELECT COUNT(*) FROM deliveries WHERE status IN ('requested','assigned')) AS deliveries,
       (SELECT COALESCE(AVG(rating),0) FROM consultations WHERE rating IS NOT NULL) AS avgRating`
  )
  const byCategory = await all<any>(
    db,
    `SELECT cat.name, COUNT(c.id) AS total FROM categories cat LEFT JOIN consultations c ON c.category_id = cat.id GROUP BY cat.id ORDER BY total DESC`
  )
  const daily = await all<any>(
    db,
    `SELECT date(created_at) AS day, COUNT(*) AS total FROM consultations
      WHERE created_at >= datetime('now','-13 days') GROUP BY day ORDER BY day`
  )
  const pending = await all<any>(
    db,
    `SELECT c.id, c.code, c.subject, c.fee, c.payment_status, cl.name AS client_name
       FROM consultations c LEFT JOIN users cl ON cl.id = c.client_id
      WHERE c.payment_status IN ('unpaid','pending') ORDER BY c.id DESC LIMIT 10`
  )
  const recentMessages = await all<any>(
    db,
    `SELECT m.id, m.body, m.created_at, m.consultation_id, u.name AS sender_name, c.code
       FROM messages m JOIN users u ON u.id = m.sender_id JOIN consultations c ON c.id = m.consultation_id
      ORDER BY m.id DESC LIMIT 8`
  )
  return c.json({
    ok: true,
    totals: { ...totals, avgRating: Number(Number(totals?.avgRating || 0).toFixed(1)) },
    byCategory,
    daily,
    pending,
    recentMessages: recentMessages.map((m) => ({ ...m, timeLabel: formatDate(m.created_at, true) })),
  })
})

/* ============================ الاستشارات ============================ */

admin.get('/consultations', async (c) => {
  const status = c.req.query('status')
  const q = clampText(c.req.query('q') || '', 80)
  const where: string[] = []
  const params: unknown[] = []
  if (status && status !== 'all') { where.push('c.status = ?'); params.push(status) }
  if (q) { where.push('(c.subject LIKE ? OR c.code LIKE ? OR cl.name LIKE ?)'); params.push(`%${q}%`, `%${q}%`, `%${q}%`) }
  const rows = await all<any>(
    c.env.DB,
    `SELECT c.*, cat.name AS category_name, cl.name AS client_name, cl.email AS client_email, cl.phone AS client_phone,
            u.name AS lawyer_name,
            (SELECT r.serial FROM receipts r WHERE r.consultation_id = c.id AND r.status='issued' ORDER BY r.id DESC LIMIT 1) AS receipt_serial,
            (SELECT COUNT(*) FROM messages m WHERE m.consultation_id = c.id) AS messages_count,
            (SELECT COUNT(*) FROM messages m WHERE m.consultation_id = c.id AND m.sender_id <> c.client_id AND m.read_at IS NULL) AS unread_client
       FROM consultations c
       LEFT JOIN categories cat ON cat.id = c.category_id
       LEFT JOIN users cl ON cl.id = c.client_id
       LEFT JOIN users u ON u.id = c.lawyer_id
     ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
     ORDER BY c.id DESC LIMIT 200`,
    ...params
  )
  return c.json({
    ok: true,
    consultations: rows.map((r) => ({
      id: r.id, code: r.code, subject: r.subject, status: r.status, statusLabel: statusLabel(r.status),
      paymentStatus: r.payment_status, paymentLabel: statusLabel(r.payment_status), fee: r.fee,
      priority: r.priority, createdAt: r.created_at, createdAtLabel: formatDate(r.created_at, true),
      categoryName: r.category_name, clientName: r.client_name, clientEmail: r.client_email, clientPhone: r.client_phone,
      lawyerName: r.lawyer_name, receiptSerial: r.receipt_serial, messagesCount: r.messages_count,
      rating: r.rating, channel: r.channel,
    })),
  })
})

/* ============================ المستخدمون ============================ */

admin.get('/users', async (c) => {
  const rows = await all<any>(
    c.env.DB,
    `SELECT u.id, u.name, u.email, u.phone, u.city, u.role, u.active, u.speciality, u.bar_number, u.created_at,
            (SELECT COUNT(*) FROM consultations c WHERE c.client_id = u.id) AS consultations
       FROM users u ORDER BY u.role DESC, u.id`
  )
  return c.json({ ok: true, users: rows.map((u) => ({ ...u, createdAtLabel: formatDate(u.created_at) })) })
})

admin.post('/users', async (c) => {
  const me = requireStaff(c)
  if (me.role !== 'admin') return jsonError(c, 'هذه العملية للمدير فقط', 403)
  const body: any = await c.req.json().catch(() => ({}))
  const name = clampText(body.name, 120)
  const email = normalizeEmail(body.email)
  const role = ['client', 'lawyer', 'admin'].includes(body.role) ? body.role : 'lawyer'
  const password = String(body.password || '')
  if (name.length < 3) return jsonError(c, 'الاسم مطلوب')
  if (!isValidEmail(email)) return jsonError(c, 'البريد غير صحيح')
  if (password.length < 6) return jsonError(c, 'كلمة المرور قصيرة')
  const dup = await first<any>(c.env.DB, 'SELECT id FROM users WHERE email = ?', email)
  if (dup) return jsonError(c, 'البريد مسجل مسبقاً', 409)
  const id = await insertId(
    c.env.DB,
    'INSERT INTO users (name, email, phone, city, password_hash, role, speciality, bar_number) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    name, email, clampText(body.phone, 30) || null, clampText(body.city, 60) || null,
    await hashPassword(password), role, clampText(body.speciality, 80) || null, clampText(body.barNumber, 40) || null
  )
  await audit(c.env, me.id, 'user.create', 'user', id, { role })
  return c.json({ ok: true, id })
})

admin.put('/users/:id', async (c) => {
  const me = requireStaff(c)
  if (me.role !== 'admin') return jsonError(c, 'هذه العملية للمدير فقط', 403)
  const id = Number(c.req.param('id'))
  const body: any = await c.req.json().catch(() => ({}))
  const row = await first<any>(c.env.DB, 'SELECT * FROM users WHERE id = ?', id)
  if (!row) return jsonError(c, 'المستخدم غير موجود', 404)
  const role = ['client', 'lawyer', 'admin'].includes(body.role) ? body.role : row.role
  const active = body.active === undefined ? row.active : body.active ? 1 : 0
  if (id === me.id && active === 0) return jsonError(c, 'لا يمكنك تعطيل حسابك')
  await run(
    c.env.DB,
    'UPDATE users SET name = ?, phone = ?, city = ?, role = ?, active = ?, speciality = ?, bar_number = ? WHERE id = ?',
    clampText(body.name ?? row.name, 120), clampText(body.phone ?? row.phone, 30) || null,
    clampText(body.city ?? row.city, 60) || null, role, active,
    clampText(body.speciality ?? row.speciality, 80) || null, clampText(body.barNumber ?? row.bar_number, 40) || null, id
  )
  if (body.password) {
    await run(c.env.DB, 'UPDATE users SET password_hash = ? WHERE id = ?', await hashPassword(String(body.password)), id)
  }
  await audit(c.env, me.id, 'user.update', 'user', id, { role, active })
  return c.json({ ok: true })
})

/* ============================ المدفوعات ============================ */

admin.get('/payments', async (c) => {
  const rows = await all<any>(
    c.env.DB,
    `SELECT p.*, c.code AS consultation_code, c.subject, u.name AS client_name
       FROM payments p LEFT JOIN consultations c ON c.id = p.consultation_id LEFT JOIN users u ON u.id = p.client_id
      ORDER BY p.id DESC LIMIT 200`
  )
  const summary = await first<any>(
    c.env.DB,
    `SELECT COALESCE(SUM(CASE WHEN status='confirmed' THEN amount ELSE 0 END),0) AS confirmed,
            COALESCE(SUM(CASE WHEN status='pending' THEN amount ELSE 0 END),0) AS pending,
            COUNT(*) AS count FROM payments`
  )
  return c.json({
    ok: true,
    summary,
    payments: rows.map((p) => ({
      id: p.id, amount: p.amount, method: p.method, reference: p.reference, status: p.status,
      statusLabel: statusLabel(p.status), consultationId: p.consultation_id, consultationCode: p.consultation_code,
      subject: p.subject, clientName: p.client_name, createdAt: p.created_at,
      createdAtLabel: formatDate(p.created_at, true),
    })),
  })
})

/* ============================ الإعدادات ============================ */

admin.get('/settings', async (c) => {
  const rows = await all<any>(c.env.DB, 'SELECT key, value FROM settings ORDER BY key')
  return c.json({ ok: true, settings: Object.fromEntries(rows.map((r) => [r.key, r.value])) })
})

admin.put('/settings', async (c) => {
  const me = requireStaff(c)
  if (me.role !== 'admin') return jsonError(c, 'هذه العملية للمدير فقط', 403)
  const body: any = await c.req.json().catch(() => ({}))
  const allow = Object.keys((await import('../db')).DEFAULT_SETTINGS)
  for (const [k, v] of Object.entries(body || {})) {
    if (!allow.includes(k)) continue
    await setSetting(c.env.DB, k, String(v ?? ''))
  }
  await audit(c.env, me.id, 'settings.update', 'settings', 0, body)
  return c.json({ ok: true })
})

/* ============================ مكتبة القوانين (إدارة) ============================ */

admin.post('/laws', async (c) => {
  const me = requireStaff(c)
  const body: any = await c.req.json().catch(() => ({}))
  const id = await insertId(
    c.env.DB,
    'INSERT INTO laws (category_slug, title, reference, summary, body, tags) VALUES (?, ?, ?, ?, ?, ?)',
    clampText(body.categorySlug, 40) || null, clampText(body.title, 200), clampText(body.reference, 120) || null,
    clampText(body.summary, 400) || null, clampText(body.body, 20000), clampText(body.tags, 200) || null
  )
  await audit(c.env, me.id, 'law.create', 'law', id)
  return c.json({ ok: true, id })
})

admin.put('/laws/:id', async (c) => {
  const me = requireStaff(c)
  const id = Number(c.req.param('id'))
  const body: any = await c.req.json().catch(() => ({}))
  await run(
    c.env.DB,
    'UPDATE laws SET category_slug = ?, title = ?, reference = ?, summary = ?, body = ?, tags = ? WHERE id = ?',
    clampText(body.categorySlug, 40) || null, clampText(body.title, 200), clampText(body.reference, 120) || null,
    clampText(body.summary, 400) || null, clampText(body.body, 20000), clampText(body.tags, 200) || null, id
  )
  return c.json({ ok: true })
})

admin.delete('/laws/:id', async (c) => {
  const me = requireStaff(c)
  await run(c.env.DB, 'DELETE FROM laws WHERE id = ?', Number(c.req.param('id')))
  await audit(c.env, me.id, 'law.delete', 'law', Number(c.req.param('id')))
  return c.json({ ok: true })
})

/* ============================ سجل التدقيق ============================ */

admin.get('/audit', async (c) => {
  const rows = await all<any>(
    c.env.DB,
    `SELECT a.*, u.name AS actor_name FROM audit_log a LEFT JOIN users u ON u.id = a.actor_id ORDER BY a.id DESC LIMIT 150`
  )
  return c.json({
    ok: true,
    entries: rows.map((r) => ({ ...r, createdAtLabel: formatDate(r.created_at, true) })),
  })
})

/* ============================ تصدير ملف القضية ============================ */

admin.get('/consultations/:id/export', async (c) => {
  const id = Number(c.req.param('id'))
  const cons = await first<any>(
    c.env.DB,
    `SELECT c.*, cat.name AS category_name, cl.name AS client_name, cl.email AS client_email, cl.phone AS client_phone, cl.city AS client_city,
            u.name AS lawyer_name
       FROM consultations c LEFT JOIN categories cat ON cat.id = c.category_id
       LEFT JOIN users cl ON cl.id = c.client_id LEFT JOIN users u ON u.id = c.lawyer_id WHERE c.id = ?`,
    id
  )
  if (!cons) return jsonError(c, 'غير موجود', 404)
  const msgs = await all<any>(
    c.env.DB,
    `SELECT m.*, u.name AS sender_name FROM messages m JOIN users u ON u.id = m.sender_id WHERE m.consultation_id = ? ORDER BY m.id`,
    id
  )
  const pays = await all<any>(c.env.DB, 'SELECT * FROM payments WHERE consultation_id = ?', id)
  const recs = await all<any>(c.env.DB, 'SELECT * FROM receipts WHERE consultation_id = ?', id)
  return c.json({
    ok: true,
    file: {
      generatedAt: nowIso(),
      consultation: cons,
      messages: msgs.map((m) => ({ at: m.created_at, from: m.sender_name, body: m.body, kind: m.kind, attachment: m.attachment_name })),
      payments: pays,
      receipts: recs.map((r) => ({ serial: r.serial, verifyCode: r.verify_code, amount: r.amount, status: r.status, issuedAt: r.issued_at })),
    },
  })
})

export default admin
