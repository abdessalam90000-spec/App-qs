import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { logger } from 'hono/logger'
import type { Env } from './db'
import { ensureSchema, first, signingKey } from './db'
import { verifySignature } from './lib'
import { attachErrorHandlers, authMiddleware, jsonError } from './api-helpers'
import auth from './api/auth'
import consultations from './api/consultations'
import messages from './api/messages'
import receipts, { verify, qrSvg, buildReceipt } from './api/receipts'
import content from './api/content'
import admin from './api/admin'
import { renderVerifyPage } from './verify-page'
import { SHELL } from './shell'

export type { Env }

const app = new Hono<{ Bindings: Env; Variables: { user: any } }>()

app.use('*', logger())

app.get('/healthz', (c) => c.json({ ok: true, service: 'istishara', time: new Date().toISOString() }))

/* ------------------------------ API ------------------------------ */

app.use('/api/*', cors({ origin: (o) => o || '*', credentials: true, maxAge: 3600 }))
app.use('/api/*', async (c, next) => {
  await ensureSchema(c.env.DB)
  await next()
})
app.use('/api/*', authMiddleware)

app.route('/api/auth', auth)
app.route('/api/consultations', consultations)
app.route('/api/messages', messages)
app.route('/api/receipts', receipts)
app.route('/api/verify', verify)
app.route('/api/admin', admin)
app.route('/api', content)

/* ------------------------------ PWA / manifest fallback ------------------------------ */

app.get('/manifest.webmanifest', (c) => c.redirect('/static/manifest.webmanifest', 302))
app.get('/sw.js', (c) => c.redirect('/static/sw.js', 302))

/* ------------------------------ شل التطبيق (SPA) ------------------------------ */

const shellRoutes = ['/', '/index.html', '/login', '/register', '/app', '/admin', '/admin/*']
for (const route of shellRoutes) {
  app.get(route, (c) =>
    c.html(SHELL, 200, {
      'cache-control': 'no-cache',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'strict-origin-when-cross-origin',
    })
  )
}

/* ------------------------------ صفحة التحقق العامة (خادمياً، بلا JS) ------------------------------ */

function verifyOrigin(c: any): string {
  const proto = c.req.header('x-forwarded-proto') || new URL(c.req.url).protocol.replace(':', '')
  const host = c.req.header('x-forwarded-host') || c.req.header('host') || new URL(c.req.url).host
  return `${proto === 'https' ? 'https' : 'http'}://${host}`
}

app.get('/v', (c) => c.html(renderVerifyPage('', { found: false, message: 'أدخل الكود' })))

app.get('/v/:code', async (c) => {
  const code = String(c.req.param('code') || '').trim()
  await ensureSchema(c.env.DB)
  const origin = verifyOrigin(c)
  const row = await first<any>(c.env.DB, 'SELECT * FROM receipts WHERE UPPER(verify_code) = ?', code.toUpperCase())
  if (!row) {
    return c.html(
      renderVerifyPage(code, { found: false }),
      404,
      { 'cache-control': 'no-cache' }
    )
  }
  const view = await buildReceipt(c.env, row, origin)
  const secret = await signingKey(c.env.DB, c.env as any)
  const valid = await verifySignature(secret, `${row.payload_hash}|${row.verify_code}|${row.amount}`, row.signature)
  const payload = {
    found: true,
    valid: valid && row.status === 'issued',
    receipt: { ...view, status: row.status },
    qrSvg: qrSvg(view.verifyUrl, 160),
  }
  return c.html(renderVerifyPage(code, payload as any), 200, { 'cache-control': 'no-cache' })
})

app.onError((err, c) => {
  console.error(err)
  if (c.req.path.startsWith('/api')) return jsonError(c, 'حدث خطأ في الخادم', 500)
  return c.html(
    `<html lang="ar" dir="rtl"><body style="font-family:system-ui;padding:40px;text-align:center">
      <h2>حدث خطأ غير متوقع</h2><p style="color:#666">يرجى إعادة المحاولة أو التواصل مع المكتب.</p>
      <a href="/">العودة للرئيسية</a></body></html>`,
    500
  )
})

app.notFound((c) => {
  if (c.req.path.startsWith('/api')) return jsonError(c, 'المسار غير موجود', 404)
  return c.html(SHELL, 200, { 'cache-control': 'no-cache' })
})

attachErrorHandlers(app as any)

export default app
