/**
 * مخطط قاعدة البيانات — Cloudflare D1 (SQLite)
 * كل الجمل idempotent حتى يمكن تشغيلها عند كل إقلاع بأمان.
 */
export const SCHEMA_STATEMENTS: string[] = [
  `CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    phone TEXT,
    city TEXT,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'client',
    speciality TEXT,
    bar_number TEXT,
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    created_at TEXT DEFAULT (datetime('now')),
    expires_at TEXT NOT NULL,
    user_agent TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS categories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    description TEXT,
    fee INTEGER NOT NULL DEFAULT 300,
    icon TEXT,
    sort INTEGER DEFAULT 0
  )`,
  `CREATE TABLE IF NOT EXISTS consultations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT UNIQUE NOT NULL,
    client_id INTEGER NOT NULL,
    lawyer_id INTEGER,
    category_id INTEGER NOT NULL,
    subject TEXT NOT NULL,
    body TEXT NOT NULL,
    priority TEXT NOT NULL DEFAULT 'normal',
    status TEXT NOT NULL DEFAULT 'new',
    fee INTEGER NOT NULL DEFAULT 0,
    payment_status TEXT NOT NULL DEFAULT 'unpaid',
    channel TEXT DEFAULT 'web',
    rating INTEGER,
    feedback TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now')),
    answered_at TEXT,
    closed_at TEXT,
    last_message_at TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_cons_client ON consultations(client_id)`,
  `CREATE INDEX IF NOT EXISTS idx_cons_lawyer ON consultations(lawyer_id)`,
  `CREATE INDEX IF NOT EXISTS idx_cons_status ON consultations(status)`,
  `CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    consultation_id INTEGER NOT NULL,
    sender_id INTEGER NOT NULL,
    body TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'text',
    attachment_name TEXT,
    attachment_mime TEXT,
    attachment_size INTEGER,
    attachment_data TEXT,
    client_msg_id TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    delivered_at TEXT,
    read_at TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_msg_cons ON messages(consultation_id, id)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_msg_client_id ON messages(consultation_id, client_msg_id) WHERE client_msg_id IS NOT NULL`,
  `CREATE TABLE IF NOT EXISTS typing_state (
    consultation_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    updated_at TEXT DEFAULT (datetime('now')),
    PRIMARY KEY (consultation_id, user_id)
  )`,
  `CREATE TABLE IF NOT EXISTS receipts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    serial TEXT UNIQUE NOT NULL,
    verify_code TEXT UNIQUE NOT NULL,
    consultation_id INTEGER NOT NULL,
    client_id INTEGER NOT NULL,
    amount INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'issued',
    payload_hash TEXT NOT NULL,
    signature TEXT NOT NULL,
    issued_by INTEGER,
    issued_at TEXT DEFAULT (datetime('now')),
    revoked_at TEXT,
    note TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_receipts_cons ON receipts(consultation_id)`,
  `CREATE INDEX IF NOT EXISTS idx_receipts_client ON receipts(client_id)`,
  `CREATE TABLE IF NOT EXISTS payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    consultation_id INTEGER NOT NULL,
    client_id INTEGER NOT NULL,
    amount INTEGER NOT NULL,
    method TEXT NOT NULL DEFAULT 'bank_transfer',
    reference TEXT,
    status TEXT NOT NULL DEFAULT 'pending',
    confirmed_by INTEGER,
    created_at TEXT DEFAULT (datetime('now')),
    confirmed_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS laws (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    category_slug TEXT,
    title TEXT NOT NULL,
    reference TEXT,
    summary TEXT,
    body TEXT,
    tags TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS petitions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT UNIQUE NOT NULL,
    client_id INTEGER NOT NULL,
    consultation_id INTEGER,
    template_slug TEXT,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'draft',
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS petition_templates (
    slug TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    description TEXT,
    body TEXT NOT NULL,
    sort INTEGER DEFAULT 0
  )`,
  `CREATE TABLE IF NOT EXISTS deliveries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT UNIQUE NOT NULL,
    client_id INTEGER NOT NULL,
    consultation_id INTEGER,
    address TEXT NOT NULL,
    phone TEXT NOT NULL,
    city TEXT,
    window_at TEXT,
    note TEXT,
    status TEXT NOT NULL DEFAULT 'requested',
    courier TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    body TEXT,
    link TEXT,
    kind TEXT DEFAULT 'info',
    read_at TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  )`,
  `CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(user_id, read_at)`,
  `CREATE TABLE IF NOT EXISTS presence (
    user_id INTEGER PRIMARY KEY,
    last_seen TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS audit_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    actor_id INTEGER,
    action TEXT NOT NULL,
    entity TEXT,
    entity_id TEXT,
    meta TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS app_meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  )`,
]

export const SEED_CATEGORIES = [
  { slug: 'real-estate', name: 'القسم العقاري', fee: 500, icon: 'fa-house-chimney', sort: 1, description: 'التحفيظ، الشهر العقاري، النزاعات العقارية، الإيجار، البيع والشراء.' },
  { slug: 'civil', name: 'القسم المدني', fee: 400, icon: 'fa-file-contract', sort: 2, description: 'العقود، الالتزامات، الديون، المسؤولية المدنية، التعويض.' },
  { slug: 'criminal', name: 'القسم الجزائي', fee: 600, icon: 'fa-gavel', sort: 3, description: 'الشكايات، الجنح، الجنايات، الدفاع، الطعون.' },
  { slug: 'family', name: 'الأحوال الشخصية', fee: 450, icon: 'fa-users', sort: 4, description: 'الزواج، الطلاق، النفقة، الحضانة، الميراث.' },
  { slug: 'commercial', name: 'القسم التجاري', fee: 550, icon: 'fa-briefcase', sort: 5, description: 'تأسيس الشركات، العقود التجارية، الشيكات، الإفلاس.' },
  { slug: 'labor', name: 'قسم الشغل', fee: 350, icon: 'fa-helmet-safety', sort: 6, description: 'عقود العمل، الطرد التعسفي، الأجور، التعويضات.' },
]

export const SEED_LAWS = [
  {
    category_slug: 'real-estate',
    title: 'التحفيظ العقاري — مبدأ التفويت',
    reference: 'الظهير 12 غشت 1913',
    summary: 'التحفيظ يمنح الملكية حجية مطلقة بعد انصرام آجال الطعن.',
    tags: 'تحفيظ,عقار,رسم عقاري',
    body: `المادة 1: التحفيظ العقاري هو عملية قانونية تهدف إلى تأسيس وضعية قانونية ثابتة للعقار بناء على رسم عقاري.

المادة 2: لا يخضع للتحفيظ إلا العقار المحفظ أو غير المحفظ الذي يقبل التحفيظ وفق الشروط المقررة قانوناً.

المادة 30: بعد انصرام الآجال المقررة قانوناً للطعن، تصبح البيانات المضمنة بالرسم العقاري حجة مطلقة لا تقبل الطعن.

ملاحظة عملية: قبل أي تصرف في العقار، يجب استخراج شهادة الملكية الحديثة (لا تتجاوز 30 يوماً) وتفقد التقييدات والتحملات المسجلة بالرسم.`,
  },
  {
    category_slug: 'civil',
    title: 'المسؤولية التقصيرية والتعويض',
    reference: 'ق.ل.ع — المادة 77 وما بعدها',
    summary: 'أركان المسؤولية: الخطأ، الضرر، والعلاقة السببية.',
    tags: 'تعويض,ضرر,خطأ',
    body: `المادة 77: كل من أحدث بخطئه ضرراً بغيره يلزم بإصلاح ذلك الضرر.

أركان المسؤولية التقصيرية:
1) الخطأ: إخلال بواجب قانوني أو عدم بذل العناية المعتادة.
2) الضرر: مادي (خسارة وفوات كسب) أو معنوي.
3) العلاقة السببية: أن يكون الضرر نتيجة مباشرة للخطأ.

إثبات الضرر: يُقبل بشهادة الشهود، والخبرة التقنية، والوثائق. يُنصح بتوثيق الحالة فوراً عبر محضر رسمي أو تقرير خبير.`,
  },
  {
    category_slug: 'criminal',
    title: 'الشكاية والمطالبة بالحق المدني',
    reference: 'ق.م.ج',
    summary: 'حق المتضرر في تقديم شكاية والمطالبة بالتعويض أمام المحكمة الزجرية.',
    tags: 'شكاية,جنحة,حق مدني',
    body: `خطوات عملية:
1) تحرير شكاية موجهة إلى وكيل الملك أو النيابة العامة مع سرد الوقائع بدقة.
2) إرفاق الوثائق: محضر، صور، شهادات طبية، وصولات، تسجيلات مباحة.
3) المطالبة بالحق المدني أمام المحكمة الزجرية في نفس الدعوى.

آجال التقادم: تختلف حسب نوع الجريمة؛ الجنح 3 سنوات عادة من يوم وقوع الجريمة (ما لم ينص خلاف ذلك).

تنبيه: الشكاية الكاذبة قد تعرض صاحبها للمتابعة. يجب الالتزام بالدقة والصدق.`,
  },
  {
    category_slug: 'family',
    title: 'النفقة والحضانة — الأساس والحساب',
    reference: 'مدونة الأسرة',
    summary: 'النفقة حق للمحضون وتشمل الغذاء والكسوة والسكنى والتعليم.',
    tags: 'نفقة,حضانة,مدونة الأسرة',
    body: `النفقة تشمل حسب الحالة: الغذاء، الكسوة، العلاج، السكنى، والتعليم.

معايير التقدير: متوسط حال المُنفق، وما يحتاجه المنفق عليه، وتطور الأسعار.

الحضانة تُمنح عادة للأم ثم للأب ثم للجدة من جهة الأم، مع مراعاة مصلحة المحضون.

مسطرة عملية: طلب إصلاحي أمام المحكمة الابتدائية (قسم قضاء الأسرة) مرفق بعقد الزواج، شهادة الميلاد، وإثبات مدخول الطرف الآخر إن أمكن.`,
  },
  {
    category_slug: 'commercial',
    title: 'الشيك بدون رصيد — المسطرة والآثار',
    reference: 'القانون التجاري',
    summary: 'منح الشيك دون مؤونة موجب للعقوبات وإمكانية المطالبة بالتعويض.',
    tags: 'شيك,تجاري,تنفيذ',
    body: `عند إرجاع الشيك لعدم كفاية الرصيد:
1) الحصول على شهادة عدم الأداء من البنك.
2) القيام بإنذار رسمي عبر مفوض قضائي داخل الأجل القانوني.
3) تقديم شكاية أمام النيابة العامة (يُنصح بالتزامن مع الدعوى المدنية).

ملاحظة: يمكن استعمال شهادة عدم الأداء كسند تنفيذي في بعض الحالات وفق القانون المنظم لذلك.

خيار بديل: مسطرة الأمر بالأداء لأداء الدين التجاري إذا توفرت الشروط.`,
  },
  {
    category_slug: 'labor',
    title: 'الطرد التعسفي — حقوق العامل',
    reference: 'مدونة الشغل',
    summary: 'الطرد بدون سبب مشروع يفتح الحق في التعويض عن الضرر.',
    tags: 'شغل,طرد,تعويض',
    body: `شروط صحة الطرد: سبب مشروع، ومسطرة مسموعة (استماع، إنذار، أو محضر مكتب التشغيل في بعض الحالات).

الحقوق المستحقة غالباً عند الطرد التعسفي:
- تعويض عن الضرر.
- ما تبقى من الأجرة والعطلة السنوية المؤدى عنها.
- التعويض عن الإخطار إن لم تُحترم مدته.

مسطرة: اللجوء إلى مفتش الشغل، ثم المحكمة الاجتماعية داخل آجال التقادم.

تنبيه: تحتفظ بأي وثيقة تثبت العلاقة الشغلية (عقد، كشوف الأجر، مراسلات، شهادات).`,
  },
]

export const SEED_PETITIONS = [
  {
    slug: 'eviction-opposition',
    title: 'عريضة تعرض على نزع الملكية',
    description: 'للاعتراض على مسطرة نزع الملكية لأجل المنفعة العامة.',
    sort: 1,
    body: `إلى السيد رئيس المحكمة الإدارية بـ{{city}}

الموضوع: عريضة تعرض على مسطرة نزع الملكية.

الطالب: {{name}}، الساكن بـ{{address}}، الهاتف: {{phone}}.

تعرض بموجب هذه العريضة على المسطرة المتخذة من طرف {{authority}} بخصوص العقار {{property}}، وذلك للأسباب التالية:
1) عدم احترام المسطرة القانونية السابقة للإعلان عن المنفعة العامة.
2) تقدير مبالغ التعويض تقديراً غير منصف مقارنة بالقيمة الحقيقية للسوق.
3) عدم تمكين الطالب من الاطلاع على ملف التحفيظ والمحاضر المرتبطة بالعملية.

لهذه الأسباب، يلتمس الطالب الحكم بإلغاء مقرر المنفعة العامة وما ترتب عنه، وبتعيين خبير لتقييم العقار، مع تحميل الجهة المدعى عليها الصائر.

وتقبلوا فائق التقدير والاحترام.

المرفقات: شهادة الملكية، الرسم العقاري، صور فوتوغرافية، محضر المعاينة.`,
  },
  {
    slug: 'payment-order',
    title: 'عريضة الأمر بالأداء',
    description: 'لتحصيل دين تجاري ثابت كتابةً.',
    sort: 2,
    body: `إلى السيد رئيس المحكمة التجارية بـ{{city}}

الموضوع: طلب إصدار أمر بالأداء.

الطالب: {{name}}، {{address}}، الهاتف: {{phone}}.

المطلوب منه الأداء: {{debtor}}، {{debtor_address}}.

الوقائع: بموجب {{document}} المبرم بتاريخ {{date}}، أصبح في ذمة المطلوب منه مبلغ {{amount}} درهم، وقد امتنع عن الأداء رغم المطالبة الودية والإنذار الرسمي المؤرخ بـ{{notice_date}}.

وحيث إن الدين ثابت كتابةً وحق الطالب غير متنازع فيه، فإنه يلتمس إصدار أمر بأداء المبلغ المذكور مع الفوائد القانونية والصائر.

المرفقات: {{document}}، الإنذار الرسمي، شهادة عدم الأداء.`,
  },
  {
    slug: 'complaint-prosecutor',
    title: 'شكاية إلى وكيل الملك',
    description: 'شكاية موجهة للنيابة العامة مع طلب المطالبة بالحق المدني.',
    sort: 3,
    body: `إلى السيد وكيل الملك لدى المحكمة الابتدائية بـ{{city}}

الموضوع: تقديم شكاية والمطالبة بالحق المدني.

المشتكي: {{name}}، {{address}}، الهاتف: {{phone}}.

المشتكى به: {{accused}}.

الوقائع: بتاريخ {{date}}، تعرض المشتكي لـ{{fact}}، وقد خلف ذلك أضراراً مادية ومعنوية موثقة بالمحضر رقم {{report_no}} والشهادة الطبية المرفقة.

وبناءً عليه، يلتمس المشتكي:
1) فتح بحث في الوقائع المذكورة.
2) متابعة المشتكى به من أجل ما يناسبها من النصوص القانونية.
3) إحالة الملف على المحكمة مع المطالبة بالحق المدني والتعويض.

وتقبلوا فائق التقدير.

المرفقات: المحضر، صور، شهادة طبية، وثائق إثبات الهوية.`,
  },
  {
    slug: 'divorce-petition',
    title: 'مقال افتتاحي — دعوى الطلاق',
    description: 'مقال افتتاحي أمام قسم قضاء الأسرة.',
    sort: 4,
    body: `إلى السيد رئيس المحكمة الابتدائية بـ{{city}} — قسم قضاء الأسرة

الموضوع: مقال افتتاحي للطلاق.

المدعية: {{name}}، {{address}}، الهاتف: {{phone}}.

المدعى عليه: {{spouse}}، {{spouse_address}}.

الوقائع: تزوج الطرفان بتاريخ {{date}} بموجب العقد العدلي رقم {{contract_no}}، وقد تعذر استمرار العلاقة الزوجية بسبب {{reason}}، بعد استنفاد محاولات الصلح عبر {{attempts}}.

الملتمسات:
1) الحكم بالطلاق مع حفظ حقوق المدعية بما فيها النفقة والعدة.
2) تعيين الحاضن وتحديد واجبات الزيارة بما يحقق مصلحة المحضون.
3) تحميل المدعى عليه الصائر.

المرفقات: عقد الزواج، شهادة الميلاد، شهادات المحضونين، إثبات المداخيل.`,
  },
]
