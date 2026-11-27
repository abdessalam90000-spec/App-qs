import { Hono } from 'hono'
import type { AppEnv } from '../api-helpers'
import { jsonError, requireUser, requireStaff, audit, notify, canAccessConsultation, type SessionUser } from '../api-helpers'
import { all, first, run, insertId, getSetting, signingKey, issueReceipt } from '../db'
import { clampText, nowIso, formatDate, statusLabel, priorityLabel, padNum, randomCode, money } from '../lib'
import { arabicAmountWords } from '../words'

const consultations = new Hono<AppEnv>()

function mapConsultation(row: any) {
  return {
    id: row.id,
    code: row.code,
    subject: row.subject,
    body: row.body,
    status: row.status,
    statusLabel: statusLabel(row.status),
    priority: row.priority,
    priorityLabel: priorityLabel(row.priority),
    fee: row.fee,
    feeLabel: `${money(row.fee)} درهم`,
    paymentStatus: row.payment_status,
    paymentLabel: statusLabel(row.payment_status),
    channel: row.channel,
    rating: row.rating,
    feedback: row.feedback,
    createdAt: row.created_at,
    createdAtLabel: formatDate(row.created_at, true),
    updatedAt: row.updated_at,
    answeredAt: row.answered_at,
    closedAt: row.closed_at,
    lastMessageAt: row.last_message_at,
    category: row.category_name ? { id: row.category_id, name: row.category_name, slug: row.category_slug, icon: row.category_icon } : null,
    lawyer: row.lawyer_name ? { id: row.lawyer_id, name: row.lawyer_name, speciality: row.lawyer_speciality } : null,
    client: row.client_name ? { id: row.client_id, name: row.client_name, email: row.client_email, phone: row.client_phone, city: row.client_city } : undefined,
    unread: row.unread ?? 0,
    hasReceipt: !!row.receipt_serial,
  }
}

const SELECT_CONS = `
  SELECT c.*, cat.name AS category_name, cat.slug AS category_slug, cat.icon AS category_icon,
         u.name AS lawyer_name, u.speciality AS lawyer_speciality,
         cl.name AS client_name, cl.email AS client_email, cl.phone AS client_phone, cl.city AS client_city,
         (SELECT r.serial FROM receipts r WHERE r.consultation_id = c.id AND r.status = 'issued' ORDER BY r.id DESC LIMIT 1) AS receipt_serial
    FROM consultations c
    LEFT JOIN categories cat ON cat.id = c.category_id
    LEFT JOIN users u ON u.id = c.lawyer_id
    LEFT JOIN users cl ON cl.id = c.client_id`

/* ------------------------------ الأقسام والتعريفة ------------------------------ */

consultations.get('/categories', async (c) => {
  const rows = await all<any>(c.env.DB, 'SELECT * FROM categories ORDER BY sort, id')
  return c.json({ ok: true, categories: rows })
})

/* ------------------------------ القائمة ------------------------------ */

consultations.get('/', async (c) => {
  const user = requireUser(c)
  const scope = c.req.query('scope') || (user.role === 'client' ? 'mine' : 'assigned')
  const status = c.req.query('status')
  const q = clampText(c.req.query('q') || '', 80)

  const where: string[] = []
  const params: unknown[] = []

  if (user.role === 'client' || scope === 'mine') {
    where.push('c.client_id = ?')
    params.push(user.id)
  } else if (user.role === 'lawyer' && scope !== 'all') {
    where.push('(c.lawyer_id = ? OR c.lawyer_id IS NULL)')
    params.push(user.id)
  }

  if (status && status !== 'all') {
    if (status === 'unread') return await unreadList(c)
    where.push('c.status = ?')
    params.push(status)
  }
  if (q) {
    where.push('(c.subject LIKE ? OR c.code LIKE ? OR c.body LIKE ?)')
    params.push(`%${q}%`, `%${q}%`, `%${q}%`)
  }

  const sql = `${SELECT_CONS} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY COALESCE(c.last_message_at, c.created_at) DESC LIMIT 200`
  const rows = await all<any>(c.env.DB, sql, ...params)
  await attachUnread(c.env.DB, rows, user.id)
  return c.json({ ok: true, consultations: rows.map(mapConsultation) })
})

/** يضيف عدّاد الرسائل غير المقروءة لكل استشارة (الرسائل الواردة من غير المستخدم). */
async function attachUnread(db: any, rows: any[], userId: number) {
  if (!rows.length) return
  const ids = rows.map((r) => r.id)
  const counts = await all<any>(
    db,
    `SELECT consultation_id, COUNT(*) AS n FROM messages
      WHERE read_at IS NULL AND sender_id <> ? AND consultation_id IN (${ids.map(() => '?').join(',')})
      GROUP BY consultation_id`,
    userId, ...ids
  )
  const map = new Map<number, number>(counts.map((c) => [Number(c.consultation_id), Number(c.n)]))
  for (const r of rows) r.unread = map.get(Number(r.id)) || 0
}

async function unreadList(c: any) {
  const user = requireUser(c)
  const rows = await all<any>(
    c.env.DB,
    `${SELECT_CONS}
     WHERE (c.client_id = ? OR c.lawyer_id = ?)
       AND EXISTS (SELECT 1 FROM messages m WHERE m.consultation_id = c.id AND m.sender_id <> ? AND m.read_at IS NULL)
     ORDER BY c.last_message_at DESC LIMIT 100`,
    user.id, user.id, user.id
  )
  return c.json({ ok: true, consultations: rows.map(mapConsultation) })
}

/* ------------------------------ إنشاء استشارة ------------------------------ */

consultations.post('/', async (c) => {
  const user = requireUser(c)
  const body: any = await c.req.json().catch(() => ({}))
  const subject = clampText(body.subject, 160)
  const text = clampText(body.body, 6000)
  const categoryId = Number(body.categoryId || 0)
  const priority = ['normal', 'high', 'urgent'].includes(body.priority) ? body.priority : 'normal'
  const channel = clampText(body.channel || 'web', 20)

  if (subject.length < 5) return jsonError(c, 'موضوع الاستشارة قصير جداً (5 أحرف على الأقل)')
  if (text.length < 20) return jsonError(c, 'اشرح حالتك بتفصيل أكبر (20 حرفاً على الأقل)')
  const cat = await first<any>(c.env.DB, 'SELECT * FROM categories WHERE id = ?', categoryId)
  if (!cat) return jsonError(c, 'اختر القسم القانوني المناسب')

  const year = new Date().getFullYear()
  const countRow = await first<{ c: number }>(c.env.DB, 'SELECT COUNT(*) AS c FROM consultations WHERE code LIKE ?', `CS-${year}-%`)
  const code = `CS-${year}-${padNum(Number(countRow?.c || 0) + 1, 4)}`

  const lawyer = await first<any>(
    c.env.DB,
    `SELECT u.id FROM users u
      WHERE u.role IN ('lawyer','admin') AND u.active = 1
      ORDER BY (u.role = 'lawyer') DESC,
               (SELECT COUNT(*) FROM consultations c WHERE c.lawyer_id = u.id AND c.status IN ('new','open')) ASC,
               u.id LIMIT 1`
  )

  const id = await insertId(
    c.env.DB,
    `INSERT INTO consultations (code, client_id, lawyer_id, category_id, subject, body, priority, status, fee, payment_status, channel, created_at, updated_at, last_message_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'unpaid', ?, ?, ?, ?)`,
    code, user.id, lawyer?.id || null, categoryId, subject, text, priority,
    lawyer ? 'open' : 'new', Number(cat.fee || 0), channel, nowIso(), nowIso(), nowIso()
  )

  // رسالة افتتاحية داخل المحادثة
  await run(
    c.env.DB,
    `INSERT INTO messages (consultation_id, sender_id, body, kind, created_at, delivered_at, read_at)
     VALUES (?, ?, ?, 'text', ?, ?, ?)`,
    id, user.id, text, nowIso(), nowIso(), nowIso()
  )

  await notify(c.env.DB, user.id, 'تم استلام استشارتك', `الاستشارة ${code} مسجلة. سيتواصل معك المحامي المختص في أقرب وقت.`, `#/c/${id}`, 'consultation')
  if (lawyer?.id) {
    await notify(c.env.DB, lawyer.id, 'استشارة جديدة موكلة إليك', `${code} — ${subject}`, `#/c/${id}`, 'consultation')
  }
  await audit(c.env, user.id, 'consultation.create', 'consultation', id, { code })

  const row = await first<any>(c.env.DB, `${SELECT_CONS} WHERE c.id = ?`, id)
  return c.json({
    ok: true,
    consultation: mapConsultation(row),
    payment: { required: true, amount: Number(cat.fee || 0), instructions: await paymentInstructions(c.env.DB) },
  })
})

export async function paymentInstructions(db: any) {
  return {
    bank: await getSetting(db, 'office_bank_name', 'التجاري وفا بنك'),
    account: await getSetting(db, 'office_bank_account', '007 780 000123456789012 34'),
    holder: await getSetting(db, 'office_name', 'مكتب المحاماة والاستشارات القانونية'),
    note: 'بعد التحويل، أدخل مرجع العملية في صفحة الاستشارة لتأكيد الأداء واستخراج وصل الحقوق.',
    cash: 'يمكن أيضاً الأداء نقداً بالمكتب وتلقي الوصل فوراً.',
  }
}

/* ------------------------------ تفاصيل ------------------------------ */

consultations.get('/:id', async (c) => {
  const user = requireUser(c)
  const id = Number(c.req.param('id'))
  const row = await first<any>(c.env.DB, `${SELECT_CONS} WHERE c.id = ?`, id)
  if (!row) return jsonError(c, 'الاستشارة غير موجودة', 404)
  if (!canAccessConsultation(user, row)) return jsonError(c, 'لا تملك صلاحية الوصول لهذه الاستشارة', 403)

  const messages = await all<any>(
    c.env.DB,
    `SELECT m.id, m.sender_id, m.body, m.kind, m.attachment_name, m.attachment_mime, m.attachment_size, m.created_at, m.delivered_at, m.read_at, u.name AS sender_name, u.role AS sender_role
       FROM messages m JOIN users u ON u.id = m.sender_id
      WHERE m.consultation_id = ? ORDER BY m.id ASC LIMIT 500`,
    id
  )
  const receipts = await all<any>(c.env.DB, 'SELECT * FROM receipts WHERE consultation_id = ? ORDER BY id DESC', id)
  const payments = await all<any>(c.env.DB, 'SELECT * FROM payments WHERE consultation_id = ? ORDER BY id DESC', id)
  const staff = await all<any>(
    c.env.DB,
    `SELECT u.id, u.name, u.role, u.speciality, p.last_seen FROM users u LEFT JOIN presence p ON p.user_id = u.id
      WHERE u.role IN ('lawyer','admin') AND u.active = 1`
  )

  return c.json({
    ok: true,
    consultation: mapConsultation(row),
    messages: messages.map((m) => ({
      id: m.id, body: m.body, kind: m.kind, senderId: m.sender_id, senderName: m.sender_name, senderRole: m.sender_role,
      mine: m.sender_id === user.id,
      attachment: m.attachment_name ? { name: m.attachment_name, mime: m.attachment_mime, size: m.attachment_size } : null,
      createdAt: m.created_at, timeLabel: formatDate(m.created_at, true),
      deliveredAt: m.delivered_at, readAt: m.read_at,
    })),
    receipts: receipts.map((r) => ({ id: r.id, serial: r.serial, verifyCode: r.verify_code, amount: r.amount, status: r.status, issuedAt: r.issued_at })),
    payments: payments.map((p) => ({ id: p.id, amount: p.amount, method: p.method, reference: p.reference, status: p.status, createdAt: p.created_at })),
    participants: staff.map((s) => ({
      id: s.id, name: s.name, role: s.role, speciality: s.speciality,
      online: s.last_seen ? Date.now() - new Date(String(s.last_seen).replace(' ', 'T') + 'Z').getTime() < 90000 : false,
    })),
    payment: await paymentInstructions(c.env.DB),
  })
})

/* ------------------------------ إسناد / تغيير الحالة ------------------------------ */

consultations.post('/:id/assign', async (c) => {
  const staff = requireStaff(c)
  const id = Number(c.req.param('id'))
  const body: any = await c.req.json().catch(() => ({}))
  const lawyerId = Number(body.lawyerId || staff.id)
  const target = await first<any>(c.env.DB, 'SELECT id, role, name FROM users WHERE id = ? AND active = 1', lawyerId)
  if (!target || (target.role !== 'lawyer' && target.role !== 'admin')) return jsonError(c, 'المحامي غير موجود')
  const row = await first<any>(c.env.DB, 'SELECT * FROM consultations WHERE id = ?', id)
  if (!row) return jsonError(c, 'الاستشارة غير موجودة', 404)
  await run(c.env.DB, `UPDATE consultations SET lawyer_id = ?, status = CASE WHEN status = 'new' THEN 'open' ELSE status END, updated_at = ? WHERE id = ?`, lawyerId, nowIso(), id)
  await notify(c.env.DB, row.client_id, 'تم تعيين محامٍ لاستشارتك', `${target.name} يتابع الآن استشارتك ${row.code}.`, `#/c/${id}`, 'consultation')
  await notify(c.env.DB, lawyerId, 'استشارة مسندة إليك', `${row.code} — ${row.subject}`, `#/c/${id}`, 'consultation')
  await audit(c.env, staff.id, 'consultation.assign', 'consultation', id, { lawyerId })
  return c.json({ ok: true })
})

consultations.post('/:id/status', async (c) => {
  const staff = requireStaff(c)
  const id = Number(c.req.param('id'))
  const body: any = await c.req.json().catch(() => ({}))
  const status = String(body.status || '')
  const allowed = ['new', 'open', 'answered', 'closed', 'cancelled']
  if (!allowed.includes(status)) return jsonError(c, 'حالة غير صحيحة')
  const row = await first<any>(c.env.DB, 'SELECT * FROM consultations WHERE id = ?', id)
  if (!row) return jsonError(c, 'الاستشارة غير موجودة', 404)

  const answeredAt = status === 'answered' && !row.answered_at ? nowIso() : row.answered_at
  const closedAt = status === 'closed' ? nowIso() : row.closed_at
  await run(
    c.env.DB,
    'UPDATE consultations SET status = ?, answered_at = ?, closed_at = ?, updated_at = ? WHERE id = ?',
    status, answeredAt, closedAt, nowIso(), id
  )
  await notify(c.env.DB, row.client_id, 'تحديث حالة الاستشارة', `الاستشارة ${row.code}: ${statusLabel(status)}`, `#/c/${id}`, 'consultation')
  await audit(c.env, staff.id, 'consultation.status', 'consultation', id, { status })
  return c.json({ ok: true })
})

/* ------------------------------ التقييم ------------------------------ */

consultations.post('/:id/rate', async (c) => {
  const user = requireUser(c)
  const id = Number(c.req.param('id'))
  const body: any = await c.req.json().catch(() => ({}))
  const rating = Math.min(5, Math.max(1, Number(body.rating || 5)))
  const feedback = clampText(body.feedback, 800)
  const row = await first<any>(c.env.DB, 'SELECT * FROM consultations WHERE id = ?', id)
  if (!row) return jsonError(c, 'الاستشارة غير موجودة', 404)
  if (row.client_id !== user.id) return jsonError(c, 'فقط صاحب الاستشارة يمكنه التقييم', 403)
  await run(c.env.DB, 'UPDATE consultations SET rating = ?, feedback = ?, updated_at = ? WHERE id = ?', rating, feedback || null, nowIso(), id)
  return c.json({ ok: true })
})

/* ------------------------------ الأداء واستخراج الوصل ------------------------------ */

consultations.post('/:id/pay', async (c) => {
  const user = requireUser(c)
  const id = Number(c.req.param('id'))
  const body: any = await c.req.json().catch(() => ({}))
  const reference = clampText(body.reference, 80)
  const method = ['bank_transfer', 'cash', 'card', 'mobile'].includes(body.method) ? body.method : 'bank_transfer'

  const row = await first<any>(c.env.DB, `${SELECT_CONS} WHERE c.id = ?`, id)
  if (!row) return jsonError(c, 'الاستشارة غير موجودة', 404)
  if (row.client_id !== user.id && user.role === 'client') return jsonError(c, 'لا تملك صلاحية على هذه الاستشارة', 403)
  if (row.payment_status === 'paid') return jsonError(c, 'هذه الاستشارة مؤداة بالفعل')
  if (method === 'bank_transfer' && reference.length < 4) return jsonError(c, 'أدخل مرجع التحويل البنكي')

  await insertId(
    c.env.DB,
    `INSERT INTO payments (consultation_id, client_id, amount, method, reference, status, created_at)
     VALUES (?, ?, ?, ?, ?, 'pending', ?)`,
    id, row.client_id, row.fee, method, reference || null, nowIso()
  )
  await run(c.env.DB, `UPDATE consultations SET payment_status = 'pending', updated_at = ? WHERE id = ?`, nowIso(), id)
  const staff = await all<any>(c.env.DB, `SELECT id FROM users WHERE role = 'admin' AND active = 1`)
  for (const s of staff) {
    await notify(c.env.DB, s.id, 'إشعار أداء بانتظار التأكيد', `${row.code} — ${money(row.fee)} درهم (${method})`, `#/admin/consultations`, 'payment')
  }
  await audit(c.env, user.id, 'payment.submit', 'consultation', id, { method, reference })
  return c.json({ ok: true, message: 'تم تسجيل الأداء. سيقوم المكتب بتأكيده واستخراج وصل الحقوق.' })
})

consultations.post('/:id/confirm-payment', async (c) => {
  const staff = requireStaff(c)
  const id = Number(c.req.param('id'))
  const row = await first<any>(c.env.DB, `${SELECT_CONS} WHERE c.id = ?`, id)
  if (!row) return jsonError(c, 'الاستشارة غير موجودة', 404)

  const pending = await first<any>(c.env.DB, `SELECT * FROM payments WHERE consultation_id = ? AND status = 'pending' ORDER BY id DESC LIMIT 1`, id)
  if (pending) {
    await run(c.env.DB, `UPDATE payments SET status = 'confirmed', confirmed_by = ?, confirmed_at = ? WHERE id = ?`, staff.id, nowIso(), pending.id)
  } else {
    await insertId(
      c.env.DB,
      `INSERT INTO payments (consultation_id, client_id, amount, method, status, confirmed_by, created_at, confirmed_at)
       VALUES (?, ?, ?, 'cash', 'confirmed', ?, ?, ?)`,
      id, row.client_id, row.fee, staff.id, nowIso(), nowIso()
    )
  }
  await run(c.env.DB, `UPDATE consultations SET payment_status = 'paid', updated_at = ? WHERE id = ?`, nowIso(), id)

  const secret = await signingKey(c.env.DB, c.env as any)
  const prefix = await getSetting(c.env.DB, 'receipt_prefix', 'RC')
  const existing = await first<any>(c.env.DB, `SELECT * FROM receipts WHERE consultation_id = ? AND status = 'issued'`, id)
  let receipt = existing
  if (!existing) {
    const created = await issueReceipt(c.env.DB, {
      consultationId: id,
      clientId: row.client_id,
      amount: row.fee,
      issuedBy: staff.id,
      note: 'أتعاب استشارة قانونية',
      secret, prefix, consultationCode: row.code,
    })
    receipt = { id: created.id, serial: created.serial, verify_code: created.verifyCode }
  }

  await notify(
    c.env.DB, row.client_id, 'تم تأكيد الأداء — وصل الحقوق جاهز',
    `وصل رقم ${receipt.serial} — يمكنك نسخه من صفحة الاستشارة.`, `#/receipt/${receipt.id}`, 'success'
  )
  await audit(c.env, staff.id, 'payment.confirm', 'consultation', id, { serial: receipt.serial })
  return c.json({ ok: true, receipt: { id: receipt.id, serial: receipt.serial, verifyCode: receipt.verify_code } })
})

/* ------------------------------ إلغاء الأداء ------------------------------ */

consultations.post('/:id/refund', async (c) => {
  const staff = requireStaff(c)
  const id = Number(c.req.param('id'))
  const row = await first<any>(c.env.DB, 'SELECT * FROM consultations WHERE id = ?', id)
  if (!row) return jsonError(c, 'الاستشارة غير موجودة', 404)
  await run(c.env.DB, `UPDATE consultations SET payment_status = 'refunded', updated_at = ? WHERE id = ?`, nowIso(), id)
  await run(c.env.DB, `UPDATE receipts SET status = 'revoked', revoked_at = ? WHERE consultation_id = ? AND status = 'issued'`, nowIso(), id)
  await audit(c.env, staff.id, 'payment.refund', 'consultation', id)
  return c.json({ ok: true })
})

/* ------------------------------ كود تحقق سريع ------------------------------ */

consultations.get('/:id/qr', async (c) => {
  const user = requireUser(c)
  const id = Number(c.req.param('id'))
  const row = await first<any>(c.env.DB, 'SELECT * FROM consultations WHERE id = ?', id)
  if (!row) return jsonError(c, 'غير موجود', 404)
  if (row.client_id !== user.id && user.role === 'client') return jsonError(c, 'غير مسموح', 403)
  return c.json({ ok: true, code: randomIdLike(row.code) })
})

function randomIdLike(code: string) {
  return `https://istishara.ma/#/track/${code}`
}

export default consultations
