import { Hono } from 'hono'
import type { AppEnv } from '../api-helpers'
import { jsonError, requireUser, canAccessConsultation, notify, audit, type SessionUser } from '../api-helpers'
import { all, first, run, insertId } from '../db'
import { clampText, nowIso, formatDate } from '../lib'

const messages = new Hono<AppEnv>()

const MAX_ATTACHMENT_BYTES = 700 * 1024

async function loadConsultation(c: any, id: number) {
  const user = requireUser(c)
  const row = await first<any>(c.env.DB, 'SELECT * FROM consultations WHERE id = ?', id)
  if (!row) throw { __http: true, status: 404, message: 'الاستشارة غير موجودة' }
  if (!canAccessConsultation(user, row)) throw { __http: true, status: 403, message: 'لا تملك صلاحية الوصول' }
  return { user, row }
}

function mapMessage(m: any, meId: number) {
  return {
    id: m.id,
    body: m.body,
    kind: m.kind,
    senderId: m.sender_id,
    senderName: m.sender_name,
    senderRole: m.sender_role,
    mine: m.sender_id === meId,
    attachment: m.attachment_name
      ? { name: m.attachment_name, mime: m.attachment_mime, size: m.attachment_size }
      : null,
    status: m.read_at ? 'read' : m.delivered_at ? 'delivered' : 'sent',
    createdAt: m.created_at,
    timeLabel: formatDate(m.created_at, true),
    deliveredAt: m.delivered_at,
    readAt: m.read_at,
  }
}

/* ------------------------------ قراءة الرسائل ------------------------------ */

messages.get('/:id', async (c) => {
  let ctx: { user: SessionUser; row: any }
  try {
    ctx = await loadConsultation(c, Number(c.req.param('id')))
  } catch (e: any) {
    if (e.__http) return jsonError(c, e.message, e.status)
    throw e
  }
  const { user, row } = ctx
  const after = Number(c.req.query('after') || 0)
  const markRead = c.req.query('markRead') === '1'

  const rows = await all<any>(
    c.env.DB,
    `SELECT m.*, u.name AS sender_name, u.role AS sender_role
       FROM messages m JOIN users u ON u.id = m.sender_id
      WHERE m.consultation_id = ? AND m.id > ? ORDER BY m.id ASC LIMIT 200`,
    row.id, after
  )

  // تأكيد الوصول: كل رسالة وصلت للخادم وتم جلبها من الطرف الآخر تُعلَّم «وصلت»
  const incoming = rows.filter((m) => m.sender_id !== user.id && !m.delivered_at).map((m) => m.id)
  if (incoming.length) {
    await run(
      c.env.DB,
      `UPDATE messages SET delivered_at = COALESCE(delivered_at, ?) WHERE id IN (${incoming.map(() => '?').join(',')})`,
      nowIso(), ...incoming
    )
    for (const m of rows) {
      if (incoming.includes(m.id)) m.delivered_at = m.delivered_at || nowIso()
    }
  }

  let readIds: number[] = []
  if (markRead) {
    readIds = rows.filter((m) => m.sender_id !== user.id && !m.read_at).map((m) => m.id)
    if (readIds.length) {
      await run(
        c.env.DB,
        `UPDATE messages SET delivered_at = COALESCE(delivered_at, ?), read_at = ? WHERE id IN (${readIds.map(() => '?').join(',')})`,
        nowIso(), nowIso(), ...readIds
      )
      for (const m of rows) if (readIds.includes(m.id)) { m.read_at = nowIso(); m.delivered_at = m.delivered_at || nowIso() }
    }
  }

  const typing = await all<any>(
    c.env.DB,
    `SELECT t.user_id, u.name FROM typing_state t JOIN users u ON u.id = t.user_id
      WHERE t.consultation_id = ? AND t.user_id <> ? AND t.updated_at > datetime('now','-12 seconds')`,
    row.id, user.id
  )

  const partnerLastSeen = await first<any>(
    c.env.DB,
    `SELECT MAX(p.last_seen) AS last_seen FROM presence p
      WHERE p.user_id IN (SELECT id FROM users WHERE role IN ('lawyer','admin') AND id <> ?)`,
    user.id
  )
  const partnerOnline = partnerLastSeen?.last_seen
    ? Date.now() - new Date(String(partnerLastSeen.last_seen).replace(' ', 'T') + 'Z').getTime() < 90000
    : false

  return c.json({
    ok: true,
    messages: rows.map((m) => mapMessage(m, user.id)),
    typing: typing.map((t) => ({ id: t.user_id, name: t.name })),
    partnerOnline: user.role === 'client' ? partnerOnline : false,
    serverTime: nowIso(),
    consultationStatus: row.status,
  })
})

/* ------------------------------ إرسال رسالة ------------------------------ */

messages.post('/:id', async (c) => {
  let ctx: { user: SessionUser; row: any }
  try {
    ctx = await loadConsultation(c, Number(c.req.param('id')))
  } catch (e: any) {
    if (e.__http) return jsonError(c, e.message, e.status)
    throw e
  }
  const { user, row } = ctx
  const body: any = await c.req.json().catch(() => ({}))
  const text = clampText(body.body, 6000)
  const clientMsgId = clampText(body.clientMsgId, 60) || null
  const fileName = clampText(body.attachmentName, 160)
  const fileMime = clampText(body.attachmentMime, 100)
  const fileData = typeof body.attachmentData === 'string' ? body.attachmentData : ''

  if (!text && !fileData) return jsonError(c, 'الرسالة فارغة')
  let size = 0
  if (fileData) {
    if (!/^(data:)?[a-zA-Z0-9+/=,:;.\-_ ]+$/.test(fileData.slice(0, 120))) return jsonError(c, 'صيغة الملف غير صحيحة')
    size = Math.floor((fileData.length * 3) / 4)
    if (size > MAX_ATTACHMENT_BYTES) return jsonError(c, 'حجم الملف كبير جداً (الحد 700 كيلوبايت). استعمل رابطاً خارجياً للملفات الكبيرة.')
  }

  if (clientMsgId) {
    const dup = await first<any>(c.env.DB, 'SELECT * FROM messages WHERE consultation_id = ? AND client_msg_id = ?', row.id, clientMsgId)
    if (dup) {
      return c.json({ ok: true, duplicate: true, message: mapMessage({ ...dup, sender_name: user.name, sender_role: user.role }, user.id) })
    }
  }

  const kind = fileData ? (/^image\//.test(fileMime) ? 'image' : 'file') : 'text'
  const id = await insertId(
    c.env.DB,
    `INSERT INTO messages (consultation_id, sender_id, body, kind, attachment_name, attachment_mime, attachment_size, attachment_data, client_msg_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    row.id, user.id, text || (fileName ? `📎 ${fileName}` : ''), kind,
    fileName || null, fileMime || null, size || null, fileData || null, clientMsgId, nowIso()
  )

  await run(c.env.DB, `UPDATE consultations SET last_message_at = ?, updated_at = ? WHERE id = ?`, nowIso(), nowIso(), row.id)
  await run(c.env.DB, 'DELETE FROM typing_state WHERE consultation_id = ? AND user_id = ?', row.id, user.id)

  // إشعار الطرف الآخر
  const recipient = user.id === row.client_id ? row.lawyer_id : row.client_id
  if (recipient) {
    await notify(c.env.DB, recipient, `رسالة جديدة من ${user.name}`, text.slice(0, 90) || 'مرفق جديد', `#/c/${row.id}`, 'message')
  }
  await audit(c.env, user.id, 'message.send', 'consultation', row.id, { kind })

  const saved = await first<any>(
    c.env.DB,
    `SELECT m.*, u.name AS sender_name, u.role AS sender_role FROM messages m JOIN users u ON u.id = m.sender_id WHERE m.id = ?`,
    id
  )
  return c.json({ ok: true, message: mapMessage(saved, user.id), deliveredAt: saved?.delivered_at || null })
})

/* ------------------------------ إشعار «يكتب الآن» ------------------------------ */

messages.post('/:id/typing', async (c) => {
  let ctx: { user: SessionUser; row: any }
  try {
    ctx = await loadConsultation(c, Number(c.req.param('id')))
  } catch (e: any) {
    if (e.__http) return jsonError(c, e.message, e.status)
    throw e
  }
  const { user, row } = ctx
  await run(
    c.env.DB,
    `INSERT INTO typing_state (consultation_id, user_id, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(consultation_id, user_id) DO UPDATE SET updated_at = excluded.updated_at`,
    row.id, user.id, nowIso()
  )
  return c.json({ ok: true })
})

/* ------------------------------ تعليم مقروء ------------------------------ */

messages.post('/:id/read', async (c) => {
  let ctx: { user: SessionUser; row: any }
  try {
    ctx = await loadConsultation(c, Number(c.req.param('id')))
  } catch (e: any) {
    if (e.__http) return jsonError(c, e.message, e.status)
    throw e
  }
  const { user, row } = ctx
  const res = await run(
    c.env.DB,
    `UPDATE messages SET delivered_at = COALESCE(delivered_at, ?), read_at = COALESCE(read_at, ?)
      WHERE consultation_id = ? AND sender_id <> ? AND read_at IS NULL`,
    nowIso(), nowIso(), row.id, user.id
  )
  return c.json({ ok: true, updated: res.meta?.changes || 0 })
})

/* ------------------------------ المرفقات ------------------------------ */

messages.get('/:id/attachment/:msgId', async (c) => {
  let ctx: { user: SessionUser; row: any }
  try {
    ctx = await loadConsultation(c, Number(c.req.param('id')))
  } catch (e: any) {
    if (e.__http) return c.text(e.message, e.status)
    throw e
  }
  const msg = await first<any>(c.env.DB, 'SELECT * FROM messages WHERE id = ? AND consultation_id = ?', Number(c.req.param('msgId')), ctx.row.id)
  if (!msg?.attachment_data) return c.text('المرفق غير موجود', 404)
  const raw = String(msg.attachment_data)
  const base64 = raw.includes(',') ? raw.slice(raw.indexOf(',') + 1) : raw
  const bin = atob(base64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return new Response(bytes, {
    headers: {
      'content-type': msg.attachment_mime || 'application/octet-stream',
      'content-disposition': `inline; filename="${encodeURIComponent(msg.attachment_name || 'file')}"`,
      'cache-control': 'private, max-age=3600',
    },
  })
})

/* ------------------------------ بث لحظي (SSE) ------------------------------ */

messages.get('/:id/stream', async (c) => {
  let ctx: { user: SessionUser; row: any }
  try {
    ctx = await loadConsultation(c, Number(c.req.param('id')))
  } catch (e: any) {
    if (e.__http) return jsonError(c, e.message, e.status)
    throw e
  }
  const { user, row } = ctx
  const db = c.env.DB
  const since = Number(c.req.query('since') || 0)

  const stream = new ReadableStream({
    async start(controller) {
      const enc = new TextEncoder()
      let lastId = since
      let closed = false
      const send = (event: string, data: unknown) => {
        if (closed) return
        try {
          controller.enqueue(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`))
        } catch { closed = true }
      }
      send('hello', { ok: true, serverTime: nowIso() })

      const tick = async () => {
        if (closed) return
        try {
          const rows = await all<any>(
            db,
            `SELECT m.*, u.name AS sender_name, u.role AS sender_role
               FROM messages m JOIN users u ON u.id = m.sender_id
              WHERE m.consultation_id = ? AND m.id > ? ORDER BY m.id ASC LIMIT 50`,
            row.id, lastId
          )
          if (rows.length) {
            lastId = rows[rows.length - 1].id
            const incoming = rows.filter((m) => m.sender_id !== user.id && !m.delivered_at).map((m) => m.id)
            if (incoming.length) {
              await run(db, `UPDATE messages SET delivered_at = ? WHERE id IN (${incoming.map(() => '?').join(',')})`, nowIso(), ...incoming)
            }
            send('messages', { messages: rows.map((m) => mapMessage(m, user.id)) })
          }
          const typing = await all<any>(
            db,
            `SELECT t.user_id, u.name FROM typing_state t JOIN users u ON u.id = t.user_id
              WHERE t.consultation_id = ? AND t.user_id <> ? AND t.updated_at > datetime('now','-12 seconds')`,
            row.id, user.id
          )
          send('typing', { typing: typing.map((t) => ({ id: t.user_id, name: t.name })) })
        } catch (err) {
          send('error', { message: 'تعذر التحديث' })
        }
      }

      await tick()
      const interval = setInterval(tick, 3000)
      const timeout = setTimeout(() => {
        clearInterval(interval)
        closed = true
        try { controller.close() } catch { /* ignore */ }
      }, 55000)

      ;(c as any).__cleanup = () => {
        clearInterval(interval)
        clearTimeout(timeout)
        closed = true
      }
    },
    cancel() {
      const cleanup = (c as any).__cleanup
      if (cleanup) cleanup()
    },
  })

  return new Response(stream, {
    headers: {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      'x-accel-buffering': 'no',
      connection: 'keep-alive',
    },
  })
})

/* ------------------------------ تفاصيل رسالة واحدة ------------------------------ */

messages.get('/:id/message/:msgId', async (c) => {
  let ctx: { user: SessionUser; row: any }
  try {
    ctx = await loadConsultation(c, Number(c.req.param('id')))
  } catch (e: any) {
    if (e.__http) return jsonError(c, e.message, e.status)
    throw e
  }
  const msg = await first<any>(
    c.env.DB,
    `SELECT m.*, u.name AS sender_name, u.role AS sender_role FROM messages m JOIN users u ON u.id = m.sender_id
      WHERE m.id = ? AND m.consultation_id = ?`,
    Number(c.req.param('msgId')), ctx.row.id
  )
  if (!msg) return jsonError(c, 'الرسالة غير موجودة', 404)
  return c.json({ ok: true, message: mapMessage(msg, ctx.user.id) })
})

export default messages
