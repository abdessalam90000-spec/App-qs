import { Hono } from 'hono'
import qrcode from 'qrcode-generator'
import type { AppEnv } from '../api-helpers'
import { jsonError, requireUser, requireStaff, audit, type SessionUser } from '../api-helpers'
import { all, first, run, getSetting, signingKey, receiptBodyText } from '../db'
import { formatDate, money, verifySignature } from '../lib'
import { arabicAmountWords } from '../words'

const receipts = new Hono<AppEnv>()

export interface ReceiptView {
  id: number
  serial: string
  verifyCode: string
  status: string
  amount: number
  amountLabel: string
  amountWords: string
  issuedAt: string
  issuedAtLabel: string
  revokedAt: string | null
  note: string | null
  signature: string
  verifyUrl: string
  office: Record<string, string>
  client: { name: string; email: string; phone: string | null; city: string | null }
  consultation: { id: number; code: string; subject: string; categoryName: string; fee: number; status: string }
}

export async function buildReceipt(env: any, row: any, origin: string): Promise<ReceiptView> {
  const office = {
    name: await getSetting(env.DB, 'office_name', 'مكتب المحاماة والاستشارات القانونية'),
    short: await getSetting(env.DB, 'office_short', 'استشارة أونلاين'),
    tagline: await getSetting(env.DB, 'office_tagline', ''),
    phone: await getSetting(env.DB, 'office_phone', ''),
    email: await getSetting(env.DB, 'office_email', ''),
    address: await getSetting(env.DB, 'office_address', ''),
    ice: await getSetting(env.DB, 'office_ice', ''),
    bar: await getSetting(env.DB, 'office_bar', ''),
    footer: await getSetting(env.DB, 'receipt_footer', ''),
  }
  const details = await first<any>(
    env.DB,
    `SELECT c.code, c.subject, c.status, c.fee, cl.name AS client_name, cl.email AS client_email, cl.phone AS client_phone, cl.city AS client_city,
            cat.name AS category_name
       FROM consultations c LEFT JOIN users cl ON cl.id = c.client_id LEFT JOIN categories cat ON cat.id = c.category_id
      WHERE c.id = ?`,
    row.consultation_id
  )
  const amountWords = arabicAmountWords(Number(row.amount))
  return {
    id: row.id,
    serial: row.serial,
    verifyCode: row.verify_code,
    status: row.status,
    amount: Number(row.amount),
    amountLabel: `${money(Number(row.amount))} درهم`,
    amountWords,
    issuedAt: row.issued_at,
    issuedAtLabel: formatDate(row.issued_at, true),
    revokedAt: row.revoked_at,
    note: row.note,
    signature: row.signature,
    verifyUrl: `${origin}/v/${row.verify_code}`,
    office,
    client: {
      name: details?.client_name || '—',
      email: details?.client_email || '—',
      phone: details?.client_phone || null,
      city: details?.client_city || null,
    },
    consultation: {
      id: row.consultation_id,
      code: details?.code || '—',
      subject: details?.subject || '—',
      categoryName: details?.category_name || '—',
      fee: Number(details?.fee || row.amount),
      status: details?.status || '—',
    },
  }
}

export function receiptPlainText(r: ReceiptView): string {
  return [
    '════════ وصل حقوق ════════',
    receiptBodyText({
      serial: r.serial,
      verifyCode: r.verifyCode,
      officeName: r.office.name,
      officeAddress: r.office.address,
      officePhone: r.office.phone,
      clientName: r.client.name,
      clientEmail: r.client.email,
      consultationCode: r.consultation.code,
      consultationSubject: r.consultation.subject,
      categoryName: r.consultation.categoryName,
      amount: r.amount,
      amountWords: r.amountWords,
      issuedAt: r.issuedAtLabel,
    }),
    '',
    `رابط التحقق: ${r.verifyUrl}`,
    `التوقيع الرقمي: ${r.signature}`,
    `الحالة: ${r.status === 'issued' ? 'ساري المفعول' : 'ملغى'}`,
    '',
    r.office.footer,
    `${r.office.name} — ${r.office.address} — ${r.office.phone}`,
    '═══════════════════════════',
  ].join('\n')
}

function qrSvg(text: string, size = 180): string {
  const qr = qrcode(0, 'M')
  qr.addData(text)
  qr.make()
  const count = qr.getModuleCount()
  const cell = size / count
  let path = ''
  for (let r = 0; r < count; r++) {
    for (let col = 0; col < count; col++) {
      if (qr.isDark(r, col)) {
        path += `M${(col * cell).toFixed(2)},${(r * cell).toFixed(2)}h${cell.toFixed(2)}v${cell.toFixed(2)}h-${cell.toFixed(2)}z`
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" shape-rendering="crispEdges"><rect width="${size}" height="${size}" fill="#ffffff"/><path d="${path}" fill="#0b3b33"/></svg>`
}

/* ------------------------------ عرض وصل ------------------------------ */

receipts.get('/:id', async (c) => {
  const user = requireUser(c)
  const id = Number(c.req.param('id'))
  const row = await first<any>(c.env.DB, 'SELECT * FROM receipts WHERE id = ?', id)
  if (!row) return jsonError(c, 'الوصل غير موجود', 404)
  if (user.role === 'client' && row.client_id !== user.id) return jsonError(c, 'غير مسموح', 403)

  const origin = new URL(c.req.url).origin
  const view = await buildReceipt(c.env, row, origin)
  const secret = await signingKey(c.env.DB, c.env as any)
  const valid = await verifySignature(secret, `${row.payload_hash}|${row.verify_code}|${row.amount}`, row.signature)

  return c.json({
    ok: true,
    receipt: view,
    plainText: receiptPlainText(view),
    qrSvg: qrSvg(view.verifyUrl, 200),
    integrity: { valid, algorithm: 'HMAC-SHA256' },
  })
})

/* ------------------------------ قائمة الوصولات ------------------------------ */

receipts.get('/', async (c) => {
  const user = requireUser(c)
  const where = user.role === 'client' ? 'WHERE r.client_id = ?' : ''
  const params = user.role === 'client' ? [user.id] : []
  const rows = await all<any>(
    c.env.DB,
    `SELECT r.*, c.code AS consultation_code, c.subject, cl.name AS client_name
       FROM receipts r LEFT JOIN consultations c ON c.id = r.consultation_id LEFT JOIN users cl ON cl.id = r.client_id
       ${where} ORDER BY r.id DESC LIMIT 200`,
    ...params
  )
  return c.json({
    ok: true,
    receipts: rows.map((r) => ({
      id: r.id, serial: r.serial, verifyCode: r.verify_code, amount: r.amount, status: r.status,
      issuedAt: r.issued_at, issuedAtLabel: formatDate(r.issued_at, true),
      consultationCode: r.consultation_code, subject: r.subject, clientName: r.client_name,
    })),
  })
})

/* ------------------------------ إلغاء وصل ------------------------------ */

receipts.post('/:id/revoke', async (c) => {
  const staff = requireStaff(c)
  const id = Number(c.req.param('id'))
  const body: any = await c.req.json().catch(() => ({}))
  const reason = String(body.reason || '').slice(0, 300)
  const row = await first<any>(c.env.DB, 'SELECT * FROM receipts WHERE id = ?', id)
  if (!row) return jsonError(c, 'الوصل غير موجود', 404)
  await run(c.env.DB, `UPDATE receipts SET status = 'revoked', revoked_at = datetime('now'), note = ? WHERE id = ?`, reason || row.note, id)
  await audit(c.env, staff.id, 'receipt.revoke', 'receipt', id, { reason })
  return c.json({ ok: true })
})

/* ------------------------------ تحقق عام (بدون تسجيل دخول) ------------------------------ */

export const verify = new Hono<AppEnv>()

verify.get('/:code', async (c) => {
  const code = String(c.req.param('code') || '').trim().toUpperCase()
  const row = await first<any>(c.env.DB, 'SELECT * FROM receipts WHERE UPPER(verify_code) = ?', code)
  if (!row) {
    return c.json({ ok: true, found: false, message: 'لا يوجد وصل بهذا الكود في سجلات المكتب.' })
  }
  const origin = new URL(c.req.url).origin
  const view = await buildReceipt(c.env, row, origin)
  const secret = await signingKey(c.env.DB, c.env as any)
  const valid = await verifySignature(secret, `${row.payload_hash}|${row.verify_code}|${row.amount}`, row.signature)
  return c.json({
    ok: true,
    found: true,
    valid: valid && row.status === 'issued',
    receipt: view,
    qrSvg: qrSvg(view.verifyUrl, 160),
  })
})

export { qrSvg }
export default receipts
