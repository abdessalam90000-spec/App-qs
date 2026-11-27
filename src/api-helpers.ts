import { Hono } from 'hono'
import { getCookie, setCookie, deleteCookie } from 'hono/cookie'
import type { Env } from './db'
import { all, first, run } from './db'
import { nowIso } from './lib'

export type Role = 'client' | 'lawyer' | 'admin'

export interface SessionUser {
  id: number
  name: string
  email: string
  phone: string | null
  city: string | null
  role: Role
  speciality: string | null
  bar_number: string | null
  active: number
}

export type AppEnv = { Bindings: Env; Variables: { user: SessionUser | null } }

export const SESSION_COOKIE = 'nzaha_sid'

export function jsonError(c: any, message: string, status = 400, extra: Record<string, unknown> = {}) {
  return c.json({ ok: false, error: message, ...extra }, status as any)
}

export async function loadUser(env: Env, token: string | null): Promise<SessionUser | null> {
  if (!token) return null
  const row = await first<SessionUser & { expires_at: string }>(
    env.DB,
    `SELECT u.id, u.name, u.email, u.phone, u.city, u.role, u.speciality, u.bar_number, u.active, s.expires_at
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token = ?`,
    token
  )
  if (!row) return null
  if (new Date(row.expires_at.replace(' ', 'T') + 'Z').getTime() < Date.now()) {
    await run(env.DB, 'DELETE FROM sessions WHERE token = ?', token)
    return null
  }
  if (!row.active) return null
  const { expires_at, ...user } = row as any
  return user as SessionUser
}

export function tokenFrom(c: any): string | null {
  const header = c.req.header('authorization') || ''
  if (header.toLowerCase().startsWith('bearer ')) return header.slice(7).trim()
  const cookie = getCookie(c, SESSION_COOKIE)
  return cookie || null
}

export async function authMiddleware(c: any, next: any) {
  const user = await loadUser(c.env as Env, tokenFrom(c))
  c.set('user', user)
  // تسجيل الحضور (نبض) — يستعمل لعرض «متصل الآن»
  if (user) {
    await run(
      c.env.DB,
      `INSERT INTO presence (user_id, last_seen) VALUES (?, datetime('now'))
       ON CONFLICT(user_id) DO UPDATE SET last_seen = datetime('now')`,
      user.id
    )
  }
  await next()
}

export function requireUser(c: any): SessionUser {
  const user = c.get('user') as SessionUser | null
  if (!user) throw new HttpError(401, 'يجب تسجيل الدخول للمتابعة')
  return user
}

export function requireStaff(c: any): SessionUser {
  const user = requireUser(c)
  if (user.role !== 'admin' && user.role !== 'lawyer') throw new HttpError(403, 'هذه الخاصية مخصصة لفريق المكتب')
  return user
}

export class HttpError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export function handleError(err: unknown, c: any) {
  if (err instanceof HttpError) return jsonError(c, err.message, err.status)
  const message = err instanceof Error ? err.message : 'خطأ غير متوقع'
  const stack = err instanceof Error ? err.stack : String(err)
  console.error('[api]', message, '\n', stack)
  return jsonError(c, 'حدث خطأ في الخادم: ' + message, 500)
}

export async function audit(env: Env, actorId: number | null, action: string, entity: string, entityId: string | number, meta?: unknown) {
  try {
    await run(
      env.DB,
      'INSERT INTO audit_log (actor_id, action, entity, entity_id, meta) VALUES (?, ?, ?, ?, ?)',
      actorId, action, entity, String(entityId), meta ? JSON.stringify(meta) : null
    )
  } catch { /* لا نعطّل العملية بسبب فشل السجل */ }
}

export async function notify(env: Env, userId: number, title: string, body: string, link: string, kind = 'info') {
  try {
    await run(
      env.DB,
      'INSERT INTO notifications (user_id, title, body, link, kind, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      userId, title, body, link, kind, nowIso()
    )
  } catch { /* ignore */ }
}

export function newToken(): string {
  const bytes = new Uint8Array(32)
  crypto.getRandomValues(bytes)
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export async function createSession(c: any, userId: number, userAgent?: string) {
  const token = newToken()
  const expires = new Date(Date.now() + 30 * 86400000).toISOString().replace('T', ' ').slice(0, 19)
  await run(
    c.env.DB,
    'INSERT INTO sessions (token, user_id, expires_at, user_agent) VALUES (?, ?, ?, ?)',
    token, userId, expires, (userAgent || '').slice(0, 200)
  )
  setCookie(c, SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'Lax',
    path: '/',
    maxAge: 30 * 86400,
    secure: new URL(c.req.url).protocol === 'https:',
  })
  return token
}

export async function destroySession(c: any) {
  const token = tokenFrom(c)
  if (token) await run(c.env.DB, 'DELETE FROM sessions WHERE token = ?', token)
  deleteCookie(c, SESSION_COOKIE, { path: '/' })
}

export function canAccessConsultation(user: SessionUser, row: { client_id: number; lawyer_id: number | null }): boolean {
  // فريق المكتب (مدير/محامي) يعمل على ملفات المكتب كلها — اللوحة تعرضها لهم أصلًا.
  if (user.role === 'admin' || user.role === 'lawyer') return true
  return row.client_id === user.id
}

export function ip(c: any): string {
  return c.req.header('cf-connecting-ip') || c.req.header('x-forwarded-for') || 'local'
}

export function attachErrorHandlers(app: Hono<AppEnv>) {
  app.onError((err: any, c: any) => handleError(err, c))
}
