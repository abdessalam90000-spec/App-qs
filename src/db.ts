import { SCHEMA_STATEMENTS, SEED_CATEGORIES, SEED_LAWS, SEED_PETITIONS } from './schema'
import { hashPassword, randomCode, randomId, sha256Hex, nowIso, signPayload, padNum, formatDate } from './lib'

export type D1Result<T> = { results?: T[]; meta?: { last_row_id?: number; changes?: number } }
export interface D1Stmt {
  bind(...values: unknown[]): D1Stmt
  first<T = Record<string, unknown>>(): Promise<T | null>
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>
  run(): Promise<D1Result<unknown>>
}
export interface D1Like {
  prepare(sql: string): D1Stmt
  exec?(sql: string): unknown
}
export interface Env {
  DB: D1Like
  RECEIPT_SECRET?: string
  [key: string]: unknown
}

/* ------------------------------ تنفيذ الاستعلامات ------------------------------ */

export async function all<T = Record<string, unknown>>(db: D1Like, sql: string, ...params: unknown[]): Promise<T[]> {
  const stmt = params.length ? db.prepare(sql).bind(...params) : db.prepare(sql)
  const res = await stmt.all<T>()
  return res.results || []
}

export async function first<T = Record<string, unknown>>(db: D1Like, sql: string, ...params: unknown[]): Promise<T | null> {
  const stmt = params.length ? db.prepare(sql).bind(...params) : db.prepare(sql)
  const res = await stmt.first<T>()
  return (res ?? null) as T | null
}

export async function run(db: D1Like, sql: string, ...params: unknown[]): Promise<D1Result<unknown>> {
  const stmt = params.length ? db.prepare(sql).bind(...params) : db.prepare(sql)
  return stmt.run()
}

export async function insertId(db: D1Like, sql: string, ...params: unknown[]): Promise<number> {
  const res = await run(db, sql, ...params)
  return Number(res.meta?.last_row_id || 0)
}

/* ------------------------------ التهيئة ------------------------------ */

let initPromise: Promise<void> | null = null

export function ensureSchema(db: D1Like): Promise<void> {
  if (!initPromise) {
    initPromise = (async () => {
      for (const stmt of SCHEMA_STATEMENTS) {
        await db.prepare(stmt).run()
      }
      await seed(db)
    })().catch((err) => {
      initPromise = null
      throw err
    })
  }
  return initPromise
}

export async function getSetting(db: D1Like, key: string, fallback = ''): Promise<string> {
  const row = await first<{ value: string }>(db, 'SELECT value FROM settings WHERE key = ?', key)
  return row?.value ?? fallback
}

export async function setSetting(db: D1Like, key: string, value: string): Promise<void> {
  await run(
    db,
    `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`,
    key,
    value
  )
}

export const DEFAULT_SETTINGS: Record<string, string> = {
  office_name: 'مكتب المحاماة والاستشارات القانونية',
  office_short: 'استشارة أونلاين',
  office_tagline: 'استشارات قانونية من المكتب إلى بيتك',
  office_phone: '+212 5 22 00 00 00',
  office_whatsapp: '+212 6 61 00 00 00',
  office_email: 'contact@istishara.ma',
  office_address: 'شارع محمد الخامس، الطابق 3، رقم 12 — الدار البيضاء',
  office_city: 'الدار البيضاء',
  office_hours: 'الاثنين — الجمعة: 09:00 إلى 18:00 | السبت: 09:00 إلى 13:00',
  office_ice: 'ICE: 002345678000091',
  office_bar: 'هيئة المحامين بالدار البيضاء',
  receipt_prefix: 'RC',
  receipt_footer: 'هذا الوصل يثبت أداء أتعاب الاستشارة القانونية المحددة أعلاه، ويُعتبر سنداً للمطالبة بالخدمة. لا يشمل الوصل أتعاب التقاضي أو المرافعة أمام المحاكم.',
  allow_registration: '1',
  announcement: 'خدمة جديدة: عرائض جاهزة للتحرير إلكترونياً + توصيل الوثائق إلى المكتب.',
  default_delivery_fee: '50',
  free_delivery_from: '500',
  office_bank_name: 'التجاري وفا بنك',
  office_bank_account: '007 780 000123456789012 34',
  office_bank_iban: 'MA64 0111 0000 0000 0000 0000 000',
}

function decodeSecret(): string {
  return 'fallback-signing-key-do-not-use-in-production'
}

export async function signingKey(db: D1Like, env: Env): Promise<string> {
  if (env.RECEIPT_SECRET) return String(env.RECEIPT_SECRET)
  const row = await first<{ value: string }>(db, 'SELECT value FROM app_meta WHERE key = ?', 'signing_key')
  if (row?.value) return row.value
  const key = randomId(32) + decodeSecret()
  await run(db, 'INSERT OR IGNORE INTO app_meta (key, value) VALUES (?, ?)', 'signing_key', key)
  const again = await first<{ value: string }>(db, 'SELECT value FROM app_meta WHERE key = ?', 'signing_key')
  return again?.value || key
}

/* ------------------------------ البذور ------------------------------ */

async function seed(db: D1Like): Promise<void> {
  const seeded = await first<{ value: string }>(db, 'SELECT value FROM app_meta WHERE key = ?', 'seed_version')
  if (seeded?.value === '3') return

  const countCats = await first<{ c: number }>(db, 'SELECT COUNT(*) AS c FROM categories')
  if (!countCats || Number(countCats.c) === 0) {
    for (const c of SEED_CATEGORIES) {
      await run(
        db,
        'INSERT OR IGNORE INTO categories (slug, name, description, fee, icon, sort) VALUES (?, ?, ?, ?, ?, ?)',
        c.slug, c.name, c.description, c.fee, c.icon, c.sort
      )
    }
  }

  const countLaws = await first<{ c: number }>(db, 'SELECT COUNT(*) AS c FROM laws')
  if (!countLaws || Number(countLaws.c) === 0) {
    for (const l of SEED_LAWS) {
      await run(
        db,
        'INSERT INTO laws (category_slug, title, reference, summary, body, tags) VALUES (?, ?, ?, ?, ?, ?)',
        l.category_slug, l.title, l.reference, l.summary, l.body, l.tags
      )
    }
  }

  const countTpl = await first<{ c: number }>(db, 'SELECT COUNT(*) AS c FROM petition_templates')
  if (!countTpl || Number(countTpl.c) === 0) {
    for (const p of SEED_PETITIONS) {
      await run(
        db,
        'INSERT OR IGNORE INTO petition_templates (slug, title, description, body, sort) VALUES (?, ?, ?, ?, ?)',
        p.slug, p.title, p.description, p.body, p.sort
      )
    }
  }

  const countUsers = await first<{ c: number }>(db, 'SELECT COUNT(*) AS c FROM users')
  if (!countUsers || Number(countUsers.c) === 0) {
    const adminHash = await hashPassword('Admin@2026')
    const lawyerHash = await hashPassword('Lawyer@2026')
    const clientHash = await hashPassword('Client@2026')

    await run(
      db,
      'INSERT INTO users (name, email, phone, city, password_hash, role, speciality, bar_number) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      'المحامي عبد الرحيم بناني', 'admin@istishara.ma', '+212661000001', 'الدار البيضاء', adminHash, 'admin', 'محام بهيئة الدار البيضاء', 'BAR-1998-0451'
    )
    await run(
      db,
      'INSERT INTO users (name, email, phone, city, password_hash, role, speciality, bar_number) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      'الأستاذة سلمى الإدريسي', 'lawyer@istishara.ma', '+212661000002', 'الرباط', lawyerHash, 'lawyer', 'عقاري — تجاري', 'BAR-2011-1207'
    )
    await run(
      db,
      'INSERT INTO users (name, email, phone, city, password_hash, role, speciality, bar_number) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      'يوسف العمراني', 'client@istishara.ma', '+212662000003', 'مراكش', clientHash, 'client', null, null
    )

    const admin = await first<{ id: number }>(db, 'SELECT id FROM users WHERE email = ?', 'admin@istishara.ma')
    const lawyer = await first<{ id: number }>(db, 'SELECT id FROM users WHERE email = ?', 'lawyer@istishara.ma')
    const client = await first<{ id: number }>(db, 'SELECT id FROM users WHERE email = ?', 'client@istishara.ma')

    const cats = await all<{ id: number; slug: string; fee: number }>(db, 'SELECT id, slug, fee FROM categories')
    const catOf = (slug: string) => cats.find((c) => c.slug === slug)

    const demo = [
      {
        cat: 'real-estate',
        subject: 'نزاع حول حدود عقار محفظ',
        body: 'أملك بقعة أرضية محفظة بالرسم العقاري رقم 45120/12، ولاحظت أن الجار المجاور قام بتمديد سياجه داخل ملكيتي بحوالي مترين وربع. هل يمكنني مباشرة مسطرة قضائية، وما هي الوثائق التي يجب إعدادها؟',
        status: 'answered',
        paid: 1,
        priority: 'high',
        messages: [
          { from: 'client', body: 'السلام عليكم، لدي نزاع حول حدود عقاري المحفظ. الجار مدد السياج داخل ملكيتي. ما هي الخطوات؟' },
          { from: 'lawyer', body: 'وعليكم السلام. قبل أي مسطرة يجب توثيق الوضعية بمحضر معاينة يحرره مفوض قضائي، مع استخراج شهادة الملكية الحديثة (أقل من 30 يوماً). هل تتوفر على الرسم العقاري؟' },
          { from: 'client', body: 'نعم، الرسم موجود وشهادة الملكية استخرجتها الأسبوع الماضي.' },
          { from: 'lawyer', body: 'ممتاز. الخطوة الموالية: طلب إصلاحي في مواجهة الجار عبر مفوض قضائي، ثم عريضة افتتاحية أمام المحكمة الابتدائية. سأحضر لك نموذج الإنذار ومشروع المقال في العرائض.' },
          { from: 'client', body: 'شكراً جزيلاً، سأنتظر النموذج. هل يمكنني رفع صورة للرسم العقاري هنا؟' },
          { from: 'lawyer', body: 'نعم يمكنك إرسال صورة واضحة أو ملف PDF، وسيتم الاحتفاظ به في الملف المرفق بالاستشارة فقط.' },
        ],
      },
      {
        cat: 'labor',
        subject: 'طرد تعسفي بعد 6 سنوات من العمل',
        body: 'اشتغلت في شركة خاصة لمدة 6 سنوات، وتم إخباري شفهياً بالتوقف عن العمل دون أي إشعار كتابي. أريد معرفة حقوقي وكيف أقدر أثبت الطرد التعسفي.',
        status: 'open',
        paid: 0,
        priority: 'urgent',
        messages: [
          { from: 'client', body: 'تم طردي شفهياً بعد 6 سنوات عمل، بدون أي وثيقة. ما العمل؟' },
          { from: 'lawyer', body: 'أهم خطوة الآن هي إثبات العلاقة الشغلية: عقد العمل، كشوف الأجرة، تصريح CNSS، مراسلات واتساب مع المشغل. لا تحذف أي شيء من هاتفك.' },
          { from: 'client', body: 'لدي كشوف الأجرة لآخر 24 شهراً وتصريح CNSS.' },
        ],
      },
      {
        cat: 'family',
        subject: 'طلب النفقة بعد الانفصال',
        body: 'انفصلت عن زوجي منذ 8 أشهر ولدي طفلان في الحضانة. لم يتلقَّ أي مبلغ نفقة منذ الانفصال. ما هي مسطرة المطالبة بالنفقة وما المدة التي تستغرقها؟',
        status: 'closed',
        paid: 1,
        priority: 'normal',
        messages: [
          { from: 'client', body: 'أريد المطالبة بالنفقة لطفلين بعد الانفصال. ما المسطرة؟' },
          { from: 'lawyer', body: 'المسطرة تبدأ بمقال افتتاحي أمام قسم قضاء الأسرة بمحكمة محل سكنك، مرفقاً بعقد الزواج وشهادتي ميلاد الطفلين. يمكن طلب النفقة بأثر رجعي من تاريخ الإهمال إذا أثبتِ ذلك.' },
          { from: 'client', body: 'هل يمكن تقديم شهادة الشهود على عدم الأداء؟' },
          { from: 'lawyer', body: 'نعم، شهادة الشهود مقبولة مع باقي القرائن. سأجهز لك قائمة الوثائق الكاملة في ملف الاستشارة.' },
        ],
      },
    ]

    let counter = 0
    for (const d of demo) {
      const cat = catOf(d.cat)
      if (!cat) continue
      counter++
      const code = `CS-${new Date().getFullYear()}-${padNum(counter, 4)}`
      const status = d.status
      const consId = await insertId(
        db,
        `INSERT INTO consultations (code, client_id, lawyer_id, category_id, subject, body, priority, status, fee, payment_status, channel, created_at, updated_at, answered_at, closed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'web', datetime('now', ?), datetime('now', ?), ?, ?)`,
        code, client?.id || 0, lawyer?.id || null, cat.id, d.subject, d.body, d.priority, status, cat.fee,
        d.paid ? 'paid' : 'unpaid', `-${(4 - counter) * 2} days`, `-${(4 - counter) * 2} days`,
        status !== 'new' ? nowIso() : null, status === 'closed' ? nowIso() : null
      )
      let offset = (4 - counter) * 2 * 24 * 60
      for (const m of d.messages) {
        offset += 12
        await run(
          db,
          `INSERT INTO messages (consultation_id, sender_id, body, kind, created_at, delivered_at, read_at)
           VALUES (?, ?, ?, 'text', datetime('now', ?), datetime('now', ?), datetime('now', ?))`,
          consId,
          m.from === 'client' ? client?.id || 0 : lawyer?.id || 0,
          m.body,
          `-${offset} minutes`, `-${offset - 1} minutes`, `-${offset - 2} minutes`
        )
      }
      await run(db, `UPDATE consultations SET last_message_at = datetime('now', ?) WHERE id = ?`, `-${offset} minutes`, consId)
      if (status === 'closed') {
        await run(db, 'UPDATE consultations SET rating = 5, feedback = ? WHERE id = ?', 'تعامل احترافي وسرعة في الرد، شكراً.', consId)
      }
      if (d.paid) {
        await insertId(
          db,
          `INSERT INTO payments (consultation_id, client_id, amount, method, reference, status, confirmed_by, created_at, confirmed_at)
           VALUES (?, ?, ?, 'bank_transfer', ?, 'confirmed', ?, datetime('now', ?), datetime('now', ?))`,
          consId, client?.id || 0, cat.fee, `VIR-${padNum(1000 + counter, 5)}`, admin?.id || null,
          `-${(4 - counter) * 24} hours`, `-${(4 - counter) * 24} hours`
        )
        await issueReceipt(db, {
          consultationId: consId,
          clientId: client?.id || 0,
          amount: cat.fee,
          issuedBy: admin?.id || null,
          note: 'أتعاب استشارة قانونية',
          secret: 'local-dev-signing-secret',
          prefix: 'RC',
          consultationCode: code,
        })
      }
      await run(
        db,
        'INSERT INTO notifications (user_id, title, body, link, kind) VALUES (?, ?, ?, ?, ?)',
        client?.id || 0, 'تحديث على استشارتك', `الاستشارة ${code}: ${d.subject}`, `/c/${consId}`, 'consultation'
      )
    }

    // عريضة تجريبية
    const tpl = await first<{ body: string; title: string; slug: string }>(db, 'SELECT * FROM petition_templates WHERE slug = ?', 'complaint-prosecutor')
    if (tpl && client) {
      await run(
        db,
        'INSERT INTO petitions (code, client_id, template_slug, title, body, status) VALUES (?, ?, ?, ?, ?, ?)',
        'PET-2026-0001', client.id, tpl.slug, 'شكاية إلى وكيل الملك — اعتداء جسدي',
        tpl.body.replace('{{name}}', 'يوسف العمراني').replace('{{address}}', 'حي المسيرة، مراكش').replace('{{phone}}', '+212662000003')
          .replace('{{city}}', 'مراكش').replace('{{accused}}', 'شخص مجهول').replace('{{fact}}', 'اعتداء جسدي بتاريخ 12 من الشهر الجاري')
          .replace('{{date}}', formatDate(nowIso())).replace('{{report_no}}', 'PV-2026-4471'),
        'submitted'
      )
    }
    // توصيل تجريبي
    if (client) {
      await run(
        db,
        `INSERT INTO deliveries (code, client_id, address, phone, city, window_at, note, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        'DLV-2026-0001', client.id, 'شارع الحسن الثاني، إقامة النخيل، شقة 12، مراكش', '+212662000003', 'مراكش',
        'غداً بين 10:00 و12:00', 'نسخ أصلية من الرسم العقاري وشهادة الملكية.', 'assigned'
      )
    }
  }

  for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
    await run(db, 'INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)', k, v)
  }
  await run(
    db,
    `INSERT INTO app_meta (key, value) VALUES ('seed_version', '3')
     ON CONFLICT(key) DO UPDATE SET value = '3'`
  )
}

/* ------------------------------ إصدار وصل الحقوق ------------------------------ */

export interface IssueReceiptInput {
  consultationId: number
  clientId: number
  amount: number
  issuedBy: number | null
  note?: string
  secret: string
  prefix: string
  consultationCode: string
}

export function receiptBodyText(r: {
  serial: string
  verifyCode: string
  officeName: string
  officeAddress: string
  officePhone: string
  clientName: string
  clientEmail: string
  consultationCode: string
  consultationSubject: string
  categoryName: string
  amount: number
  amountWords: string
  issuedAt: string
}): string {
  return [
    `وصل حقوق رقم: ${r.serial}`,
    `كود التحقق: ${r.verifyCode}`,
    '',
    `المكتب: ${r.officeName}`,
    `العنوان: ${r.officeAddress}`,
    `الهاتف: ${r.officePhone}`,
    '',
    `الزبون: ${r.clientName} (${r.clientEmail})`,
    `مرجع الاستشارة: ${r.consultationCode}`,
    `الموضوع: ${r.consultationSubject}`,
    `القسم: ${r.categoryName}`,
    '',
    `المبلغ المؤدى: ${r.amount} درهم مغربي`,
    `المبلغ بالحروف: ${r.amountWords}`,
    '',
    `تاريخ الإصدار: ${r.issuedAt}`,
    '',
    `للتحقق من صحة هذا الوصل، أدخل كود التحقق في بوابة التحقق الرسمية للمكتب، أو امسح رمز الاستجابة السريعة المرفق.`,
  ].join('\n')
}

export async function issueReceipt(db: D1Like, input: IssueReceiptInput): Promise<{ id: number; serial: string; verifyCode: string }> {
  const year = new Date().getFullYear()
  const existing = await first<{ c: number }>(db, `SELECT COUNT(*) AS c FROM receipts WHERE serial LIKE ?`, `%-${year}-%`)
  let seq = Number(existing?.c || 0) + 1
  let serial = `${input.prefix}-${year}-${padNum(seq, 6)}`
  // ضمان عدم التكرار
  for (let i = 0; i < 20; i++) {
    const dup = await first<{ id: number }>(db, 'SELECT id FROM receipts WHERE serial = ?', serial)
    if (!dup) break
    seq++
    serial = `${input.prefix}-${year}-${padNum(seq, 6)}`
  }
  let verifyCode = randomCode(4) + '-' + randomCode(4)
  for (let i = 0; i < 20; i++) {
    const dup = await first<{ id: number }>(db, 'SELECT id FROM receipts WHERE verify_code = ?', verifyCode)
    if (!dup) break
    verifyCode = randomCode(4) + '-' + randomCode(4)
  }

  const issuedAt = nowIso()
  const payloadHash = await sha256Hex(`${serial}|${input.consultationCode}|${input.clientId}|${input.amount}|${issuedAt}`)
  const signature = await signPayload(input.secret, `${payloadHash}|${verifyCode}|${input.amount}`)

  const id = await insertId(
    db,
    `INSERT INTO receipts (serial, verify_code, consultation_id, client_id, amount, status, payload_hash, signature, issued_by, issued_at, note)
     VALUES (?, ?, ?, ?, ?, 'issued', ?, ?, ?, ?, ?)`,
    serial, verifyCode, input.consultationId, input.clientId, input.amount, payloadHash, signature, input.issuedBy, issuedAt, input.note || null
  )
  return { id, serial, verifyCode }
}
