/**
 * أدوات مشتركة: تجزئة كلمات المرور، الجلسات، الرموز، التوقيع الرقمي.
 * تعتمد على Web Crypto فقط (تعمل على Workers و Node على السواء).
 */

const enc = new TextEncoder()

function b64url(bytes: ArrayBuffer | Uint8Array): string {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  let s = ''
  for (let i = 0; i < arr.length; i++) s += String.fromCharCode(arr[i])
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function randomId(len = 24): string {
  const bytes = new Uint8Array(len)
  crypto.getRandomValues(bytes)
  return b64url(bytes)
}

export function randomDigits(len = 6): string {
  const bytes = new Uint8Array(len)
  crypto.getRandomValues(bytes)
  let out = ''
  for (let i = 0; i < len; i++) out += String(bytes[i] % 10)
  return out
}

const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
export function randomCode(len = 8): string {
  const bytes = new Uint8Array(len)
  crypto.getRandomValues(bytes)
  let out = ''
  for (let i = 0; i < len; i++) out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length]
  return out
}

/* ------------------------------ كلمات المرور ------------------------------ */

const PBKDF2_ITERATIONS = 12000

async function pbkdf2(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: salt as unknown as BufferSource, iterations, hash: 'SHA-256' },
    key,
    256
  )
  return new Uint8Array(bits)
}

export async function hashPassword(password: string): Promise<string> {
  const salt = new Uint8Array(16)
  crypto.getRandomValues(salt)
  const hash = await pbkdf2(password, salt, PBKDF2_ITERATIONS)
  return `pbkdf2$${PBKDF2_ITERATIONS}$${b64url(salt)}$${b64url(hash)}`
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  try {
    const [algo, iter, saltB64, hashB64] = stored.split('$')
    if (algo !== 'pbkdf2') return false
    const salt = Uint8Array.from(atob(saltB64.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
    const expected = Uint8Array.from(atob(hashB64.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
    const actual = await pbkdf2(password, salt, Number(iter))
    if (actual.length !== expected.length) return false
    let diff = 0
    for (let i = 0; i < actual.length; i++) diff |= actual[i] ^ expected[i]
    return diff === 0
  } catch {
    return false
  }
}

/* ------------------------------ التواقيع ------------------------------ */

export async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', enc.encode(input))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

async function hmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
}

/** توقيع قصير قابل للتحقق (أول 20 حرفاً من HMAC‑SHA256 بصيغة base64url). */
export async function signPayload(secret: string, payload: string): Promise<string> {
  const key = await hmacKey(secret)
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(payload))
  return b64url(sig).slice(0, 20)
}

export async function verifySignature(secret: string, payload: string, signature: string): Promise<boolean> {
  const expected = await signPayload(secret, payload)
  if (expected.length !== signature.length) return false
  let diff = 0
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ signature.charCodeAt(i)
  return diff === 0
}

/* ------------------------------ مساعدات ------------------------------ */

export function nowIso(): string {
  return new Date().toISOString().replace('T', ' ').slice(0, 19)
}

export function addDays(days: number): string {
  const d = new Date(Date.now() + days * 86400000)
  return d.toISOString().replace('T', ' ').slice(0, 19)
}

export function money(n: number): string {
  return new Intl.NumberFormat('ar-MA', { maximumFractionDigits: 0 }).format(n || 0)
}

export function padNum(n: number, len = 6): string {
  return String(n).padStart(len, '0')
}

export function normalizeEmail(v: string): string {
  return String(v || '').trim().toLowerCase()
}

export function isValidEmail(v: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normalizeEmail(v))
}

export function clampText(v: unknown, max = 2000): string {
  return String(v ?? '').replace(/\u0000/g, '').slice(0, max).trim()
}

export function statusLabel(status: string): string {
  const map: Record<string, string> = {
    new: 'جديدة بانتظار التوزيع',
    open: 'قيد المعالجة',
    answered: 'تم الرد — بانتظار الإغلاق',
    closed: 'مغلقة',
    cancelled: 'ملغاة',
    draft: 'مسودة',
    submitted: 'مقدَّمة',
    approved: 'مصادق عليها',
    requested: 'مطلوبة',
    assigned: 'في الطريق',
    done: 'تم التسليم',
    unpaid: 'غير مؤداة',
    pending: 'بانتظار التأكيد',
    paid: 'مؤداة',
    refunded: 'مسترجعة',
    issued: 'صادر',
    revoked: 'ملغى',
  }
  return map[status] || status
}

export function priorityLabel(p: string): string {
  return p === 'urgent' ? 'مستعجلة' : p === 'high' ? 'مرتفعة' : 'عادية'
}

const AR_MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'ماي', 'يونيو', 'يوليوز', 'غشت', 'شتنبر', 'أكتوبر', 'نونبر', 'دجنبر']

export function formatDate(value?: string | null, withTime = false): string {  if (!value) return '—'
  const iso = String(value).includes('T') ? String(value) : String(value).replace(' ', 'T') + 'Z'
  const d = new Date(iso)
  if (isNaN(d.getTime())) return String(value)
  const base = `${d.getUTCDate()} ${AR_MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`
  if (!withTime) return base
  const hh = String(d.getUTCHours()).padStart(2, '0')
  const mm = String(d.getUTCMinutes()).padStart(2, '0')
  return `${base} — ${hh}:${mm}`
}

/** تهريب HTML لمنع الحقن في الصفحات المُصيَّرة خادمياً. */
export function esc(s: unknown): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}
