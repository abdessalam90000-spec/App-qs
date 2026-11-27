# استشارة أونلاين — Istishara

منصّة استشارات قانونية (PWA) عربية RTL يعمل بها مكتب محاماة: يطلب الزبون استشارة، يدفع، يتحادث مع المحامي
بأسلوب مِسنجر، ويستلم **وصل حقوق** رقمي موقَّع (HMAC) قابل للنسخ والطباعة والتحقّق العلني.

- **النوع**: Hono v4 + Cloudflare Pages (Worker) + D1 (SQLite) + واجهة PWA بلا إطار.
- **اللغة**: عربية كاملة (RTL)، خط Cairo، وضع ليلي تلقائي، طباعة بالعربية.

## 1. الصفحات والمسارات (Entry URIs)

| المسار | الوصف |
|---|---|
| `/` | التطبيق (SPA) — صفحة الهبوط + لوحات الزبون/المحامي/المدير |
| `/#/new` | طلب استشارة جديد (اختيار التخصص + رسم الخدمة) |
| `/#/consultations` | قائمة الاستشارات بالفلاتر |
| `/#/consultation/:id` | التفاصيل + الدفع + التقييم |
| `/#/chat/:id` | محادثة الزبون ↔ المحامي (علامات ✓ / ✓✓ / أزرق، مؤشّر كتابة، مرفقات) |
| `/#/receipt/:id` | وصل الحقوق: نسخ نصي / نسخ JSON / نسخ رابط التحقق / طباعة / مشاركة |
| `/#/laws` , `/#/petitions` , `/#/delivery` , `/#/notifications` , `/#/profile` , `/#/terms` | المحتوى والخدمات |
| `/#/verify` | تحقّق سريع من كود الوصل |
| `/#/admin/*` | لوحة المكتب (إحصاءات، ملفات، مدفوعات، وصولات، مستخدمون، إعدادات، سجل تدقيق) |
| `/v` , `/v/:code` | **صفحة تحقّق علنية يعرضها السيرفر** (تعمل بدون JavaScript، بها QR) |

## 2. واجهة البرمجة (API)

```
POST /api/auth/register|login|logout        GET/PUT /api/auth/me      GET /api/auth/lawyers
GET  /api/consultations[/:id]               POST /api/consultations
POST /api/consultations/:id/assign|status|rate|pay|confirm-payment|refund
GET  /api/consultations/:id/messages?after=&markRead=1
POST /api/consultations/:id/messages        (idempotent clientMsgId، مرفقات base64 ≤700KB)
POST /api/consultations/:id/typing|read
GET  /api/consultations/:id/stream          (SSE — تحديث فوري، بديل: polling كل 3s)
GET  /api/messages/attachment/:msgId
GET  /api/receipts[/:id]                    POST /api/receipts/:id/revoke
GET  /api/verify/:code                      (علني — تحقّق من صحة الوصل وتوقيعه)
GET  /api/laws[/:slug]  /api/petitions  /api/petition-templates  /api/deliveries
GET  /api/notifications  POST /api/notifications/:id/read
GET  /api/settings                          (علني — اسم المكتب، الرسوم، الشروط)
GET  /api/admin/stats|consultations|users|payments|settings|laws|audit
```

## 3. نموذج البيانات (D1 — جدول واحد للترحيل، DDL متسامح `IF NOT EXISTS`)

`settings, users, sessions, categories, consultations, messages, typing_state, receipts, payments,
laws, petitions, petition_templates, deliveries, notifications, presence, audit_log, app_meta`

- **الدفع → الوصل**: عند `confirm-payment` يُصدَر وصل برقم `RC-YYYY-NNNNNN` وكود تحقّق `XXXX-XXXX`،
  وتوقيع `HMAC-SHA256(payload_hash|verify_code|amount)` مقطوع إلى 20 حرفاً.
- **التحقّق**: صفحة `/v/:code` تعيد بناء الوصل من قاعدة البيانات وتتحقّق من التوقيع → `صحيح` / `ملغى` / `غير موجود`.
- **حالة الرسالة**: `sending → sent ✓ → delivered ✓✓ → read ✓✓ أزرق` (بدعم idempotency عند إعادة الإرسال).
- **الجلسات**: كوكي `nzaha_sid` (httpOnly، 30 يوماً) + دعم `Authorization: Bearer`. كلمة السر PBKDF2-SHA256.

## 4. الحسابات التجريبية

| الدور | البريد | كلمة السر |
|---|---|---|
| زبون | `client@istishara.ma` | `Client@2026` |
| محامٍ | `lawyer@istishara.ma` | `Lawyer@2026` |
| مدير | `admin@istishara.ma` | `Admin@2026` |

> تُغيَّر كلمات السر من `/#/profile` و `/#/admin/settings` قبل التشغيل الحقيقي.

## 5. التشغيل

```bash
npm install
npm run build
npm run start:local      # أو: bash scripts/start-lan.sh
```

### وضع الشبكة المحلية (LAN) — يعمل بدون إنترنت

```bash
bash scripts/start-lan.sh
# من أي جهاز على نفس الشبكة: http://<IP-المكتب>:3000
```
- الخادم يستمع على `0.0.0.0:3000`، وقاعدة D1 محليّة داخل `.wrangler/` (لا حاجة لأي خدمة خارجية).
- الـService Worker يخزّن الواجهة → يعمل التطبيق جزئياً بلا اتصال، ويُظهر `offline.html` عند الانقطاع.
- ملاحظة: على LAN يعمل التطبيق عبر HTTP؛ **تثبيت PWA/APK يحتاج HTTPS** (استعمل النشر أو نفق مثل Cloudflare Tunnel).
- إيقاف الخادم: `bash scripts/stop.sh`.

## 6. تطبيق أندرويد

- **تثبيت مباشر (PWA)**: افتح الموقع في Chrome → «إضافة إلى الشاشة الرئيسية».
- **APK/AAB حقيقي (TWA)**: راجع `android/README.md`. الإعداد جاهز في `android/twa-manifest.json`
  وبناء آلي في `.github/workflows/android.yml` (يُنتج APK للتجربة، و APK+AAB موقّعان عند إضافة أسرار التوقيع).
- لتشغيل بلا شريط عنوان ضع بصمة SHA-256 في `public/static/.well-known/assetlinks.json`.

## 7. النشر (Genspark Hosted)

`wrangler.jsonc` مضبوط على حدود النشر المُدار: **D1 واحد فقط** (`DB` / `istishara-db`)، بدون `kv_namespaces`،
بدون `triggers`، بدون `database_id` ثابت (يُوفَّره المنصّة).
من زر **Deploy → Hosted Deploy** في المشروع. قاعدة البيانات تُنشأ وتُهيّأ تلقائياً عند أول طلب.

## 8. غير منفَّذ بعد (أفكار لاحقة)

- إشعارات Web Push حقيقية (VAPID) — الهيكل موجود في `sw.js` وينتظر مفاتيح.
- مكالمات صوتية/مرئية داخل الاستشارة، وتسجيل جلسات.
- فواتير PDF مُولَّدة على السيرفر، وتصدير محاسبي.
- ترجمة فرنسية/إنجليزية للواجهة، وبوابة دفع حقيقية (CMI/Stripe).
- لوحة إحصاءات متقدمة + تقارير شهرية.
