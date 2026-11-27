import { Hono } from 'hono'
import type { AppEnv } from '../api-helpers'
import { jsonError, requireUser, requireStaff, audit, notify } from '../api-helpers'
import { all, first, run, insertId, getSetting } from '../db'
import { clampText, nowIso, formatDate, statusLabel, padNum } from '../lib'

const content = new Hono<AppEnv>()

/* ============================ مكتبة القوانين ============================ */

content.get('/laws', async (c) => {
  const q = clampText(c.req.query('q') || '', 80)
  const cat = clampText(c.req.query('category') || '', 40)
  const where: string[] = []
  const params: unknown[] = []
  if (q) { where.push('(title LIKE ? OR summary LIKE ? OR tags LIKE ? OR body LIKE ?)'); params.push(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`) }
  if (cat) { where.push('category_slug = ?'); params.push(cat) }
  const rows = await all<any>(
    c.env.DB,
    `SELECT id, category_slug, title, reference, summary, tags, created_at FROM laws
     ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY id`,
    ...params
  )
  return c.json({ ok: true, laws: rows })
})

content.get('/laws/:id', async (c) => {
  const row = await first<any>(c.env.DB, 'SELECT * FROM laws WHERE id = ?', Number(c.req.param('id')))
  if (!row) return jsonError(c, 'المادة غير موجودة', 404)
  return c.json({ ok: true, law: row })
})

/* ============================ العرائض ============================ */

content.get('/petition-templates', async (c) => {
  const rows = await all<any>(c.env.DB, 'SELECT * FROM petition_templates ORDER BY sort, slug')
  return c.json({ ok: true, templates: rows })
})

content.get('/petitions', async (c) => {
  const user = requireUser(c)
  const staff = user.role !== 'client'
  const rows = await all<any>(
    c.env.DB,
    `SELECT p.*, u.name AS client_name FROM petitions p LEFT JOIN users u ON u.id = p.client_id
     ${staff ? '' : 'WHERE p.client_id = ?'} ORDER BY p.id DESC LIMIT 200`,
    ...(staff ? [] : [user.id])
  )
  return c.json({
    ok: true,
    petitions: rows.map((p) => ({
      id: p.id, code: p.code, title: p.title, body: p.body, status: p.status,
      statusLabel: statusLabel(p.status), templateSlug: p.template_slug,
      clientName: p.client_name, createdAt: p.created_at, createdAtLabel: formatDate(p.created_at, true),
      updatedAt: p.updated_at,
    })),
  })
})

content.post('/petitions', async (c) => {
  const user = requireUser(c)
  const body: any = await c.req.json().catch(() => ({}))
  const title = clampText(body.title, 160)
  const text = clampText(body.body, 12000)
  const templateSlug = clampText(body.templateSlug, 60) || null
  const consultationId = body.consultationId ? Number(body.consultationId) : null
  if (title.length < 5) return jsonError(c, 'عنوان العريضة قصير جداً')
  if (text.length < 40) return jsonError(c, 'متن العريضة قصير جداً (40 حرفاً على الأقل)')

  const year = new Date().getFullYear()
  const countRow = await first<{ c: number }>(c.env.DB, 'SELECT COUNT(*) AS c FROM petitions WHERE code LIKE ?', `PET-${year}-%`)
  const code = `PET-${year}-${padNum(Number(countRow?.c || 0) + 1, 4)}`

  const id = await insertId(
    c.env.DB,
    'INSERT INTO petitions (code, client_id, consultation_id, template_slug, title, body, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    code, user.id, consultationId, templateSlug, title, text, body.submit ? 'submitted' : 'draft', nowIso(), nowIso()
  )
  if (body.submit) {
    const staff = await all<any>(c.env.DB, `SELECT id FROM users WHERE role IN ('admin','lawyer') AND active = 1`)
    for (const s of staff) await notify(c.env.DB, s.id, 'عريضة جديدة للمراجعة', `${code} — ${title}`, `#/admin/petitions`, 'petition')
  }
  await audit(c.env, user.id, 'petition.create', 'petition', id, { code })
  return c.json({ ok: true, id, code })
})

content.put('/petitions/:id', async (c) => {
  const user = requireUser(c)
  const id = Number(c.req.param('id'))
  const body: any = await c.req.json().catch(() => ({}))
  const row = await first<any>(c.env.DB, 'SELECT * FROM petitions WHERE id = ?', id)
  if (!row) return jsonError(c, 'العريضة غير موجودة', 404)
  const isOwner = row.client_id === user.id
  const isStaff = user.role !== 'client'
  if (!isOwner && !isStaff) return jsonError(c, 'غير مسموح', 403)

  const title = clampText(body.title ?? row.title, 160)
  const text = clampText(body.body ?? row.body, 12000)
  const status = isStaff && body.status ? String(body.status) : row.status
  await run(c.env.DB, 'UPDATE petitions SET title = ?, body = ?, status = ?, updated_at = ? WHERE id = ?', title, text, status, nowIso(), id)
  if (isStaff && body.status && isOwner === false) {
    await notify(c.env.DB, row.client_id, 'تحديث على عريضتك', `${row.code}: ${statusLabel(status)}`, `#/petitions`, 'petition')
  }
  return c.json({ ok: true })
})

content.delete('/petitions/:id', async (c) => {
  const user = requireUser(c)
  const id = Number(c.req.param('id'))
  const row = await first<any>(c.env.DB, 'SELECT * FROM petitions WHERE id = ?', id)
  if (!row) return jsonError(c, 'غير موجود', 404)
  if (row.client_id !== user.id && user.role !== 'admin') return jsonError(c, 'غير مسموح', 403)
  await run(c.env.DB, 'DELETE FROM petitions WHERE id = ?', id)
  return c.json({ ok: true })
})

/* ============================ التوصيل ============================ */

content.get('/deliveries', async (c) => {
  const user = requireUser(c)
  const staff = user.role !== 'client'
  const rows = await all<any>(
    c.env.DB,
    `SELECT d.*, u.name AS client_name, c.code AS consultation_code FROM deliveries d
     LEFT JOIN users u ON u.id = d.client_id LEFT JOIN consultations c ON c.id = d.consultation_id
     ${staff ? '' : 'WHERE d.client_id = ?'} ORDER BY d.id DESC LIMIT 200`,
    ...(staff ? [] : [user.id])
  )
  return c.json({
    ok: true,
    fee: Number(await getSetting(c.env.DB, 'default_delivery_fee', '50')),
    freeFrom: Number(await getSetting(c.env.DB, 'free_delivery_from', '500')),
    deliveries: rows.map((d) => ({
      id: d.id, code: d.code, address: d.address, phone: d.phone, city: d.city,
      windowAt: d.window_at, note: d.note, status: d.status, statusLabel: statusLabel(d.status),
      courier: d.courier, clientName: d.client_name, consultationCode: d.consultation_code,
      createdAt: d.created_at, createdAtLabel: formatDate(d.created_at, true),
    })),
  })
})

content.post('/deliveries', async (c) => {
  const user = requireUser(c)
  const body: any = await c.req.json().catch(() => ({}))
  const address = clampText(body.address, 300)
  const phone = clampText(body.phone, 30)
  const city = clampText(body.city, 60)
  const windowAt = clampText(body.windowAt, 120)
  const note = clampText(body.note, 500)
  if (address.length < 10) return jsonError(c, 'العنوان غير مكتمل')
  if (!/^[+0-9\s()-]{8,20}$/.test(phone)) return jsonError(c, 'رقم الهاتف غير صحيح')

  const year = new Date().getFullYear()
  const countRow = await first<{ c: number }>(c.env.DB, 'SELECT COUNT(*) AS c FROM deliveries WHERE code LIKE ?', `DLV-${year}-%`)
  const code = `DLV-${year}-${padNum(Number(countRow?.c || 0) + 1, 4)}`
  const id = await insertId(
    c.env.DB,
    `INSERT INTO deliveries (code, client_id, consultation_id, address, phone, city, window_at, note, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'requested', ?, ?)`,
    code, user.id, body.consultationId ? Number(body.consultationId) : null,
    address, phone, city || null, windowAt || null, note || null, nowIso(), nowIso()
  )
  const staff = await all<any>(c.env.DB, `SELECT id FROM users WHERE role = 'admin' AND active = 1`)
  for (const s of staff) await notify(c.env.DB, s.id, 'طلب توصيل جديد', `${code} — ${address.slice(0, 60)}`, '#/admin/delivery', 'delivery')
  await audit(c.env, user.id, 'delivery.create', 'delivery', id, { code })
  return c.json({ ok: true, id, code })
})

content.post('/deliveries/:id/status', async (c) => {
  const staff = requireStaff(c)
  const id = Number(c.req.param('id'))
  const body: any = await c.req.json().catch(() => ({}))
  const status = String(body.status || '')
  if (!['requested', 'assigned', 'done', 'cancelled'].includes(status)) return jsonError(c, 'حالة غير صحيحة')
  const row = await first<any>(c.env.DB, 'SELECT * FROM deliveries WHERE id = ?', id)
  if (!row) return jsonError(c, 'الطلب غير موجود', 404)
  await run(c.env.DB, 'UPDATE deliveries SET status = ?, courier = ?, updated_at = ? WHERE id = ?', status, clampText(body.courier, 80) || row.courier, nowIso(), id)
  await notify(c.env.DB, row.client_id, 'تحديث على طلب التوصيل', `${row.code}: ${statusLabel(status)}`, '#/delivery', 'delivery')
  return c.json({ ok: true })
})

/* ============================ الإشعارات ============================ */

content.get('/notifications', async (c) => {
  const user = requireUser(c)
  const rows = await all<any>(
    c.env.DB,
    'SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 100',
    user.id
  )
  const unread = rows.filter((r) => !r.read_at).length
  return c.json({
    ok: true,
    unread,
    notifications: rows.map((n) => ({
      id: n.id, title: n.title, body: n.body, link: n.link, kind: n.kind, read: !!n.read_at,
      createdAt: n.created_at, createdAtLabel: formatDate(n.created_at, true),
    })),
  })
})

content.post('/notifications/read', async (c) => {
  const user = requireUser(c)
  const body: any = await c.req.json().catch(() => ({}))
  if (body.id) {
    await run(c.env.DB, 'UPDATE notifications SET read_at = ? WHERE id = ? AND user_id = ?', nowIso(), Number(body.id), user.id)
  } else {
    await run(c.env.DB, 'UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL', nowIso(), user.id)
  }
  return c.json({ ok: true })
})

/* ============================ الإعدادات العامة ============================ */

content.get('/settings', async (c) => {
  const keys = ['office_name', 'office_short', 'office_tagline', 'office_phone', 'office_whatsapp', 'office_email',
    'office_address', 'office_city', 'office_hours', 'office_ice', 'office_bar', 'announcement',
    'default_delivery_fee', 'free_delivery_from', 'allow_registration']
  const out: Record<string, string> = {}
  for (const k of keys) out[k] = await getSetting(c.env.DB, k, '')
  out.office_bank_name = await getSetting(c.env.DB, 'office_bank_name', '')
  out.office_bank_account = await getSetting(c.env.DB, 'office_bank_account', '')
  out.office_bank_iban = await getSetting(c.env.DB, 'office_bank_iban', '')
  const cats = await all<any>(c.env.DB, 'SELECT * FROM categories ORDER BY sort, id')
  const lawyers = await all<any>(c.env.DB, `SELECT id, name, speciality, city FROM users WHERE role IN ('lawyer','admin') AND active = 1`)
  return c.json({ ok: true, settings: out, categories: cats, team: lawyers })
})

export default content
