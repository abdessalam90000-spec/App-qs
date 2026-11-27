/**
 * صفحة التحقق العامة من وصل الحقوق — تُصيَّر خادمياً (بلا JavaScript).
 * الغرض: عندما يمسح أي شخص رمز QR أو يفتح رابط /v/:code،
 * يرى نتيجة التحقق فوراً وبتنسيق صحيح، حتى قبل تحميل التطبيق.
 */
import { esc } from './lib'

const CSS = `
*{box-sizing:border-box}body{margin:0;min-height:100dvh;padding:20px 14px;
font-family:'Cairo',system-ui,-apple-system,'Segoe UI',Tahoma,sans-serif;
background:radial-gradient(900px 480px at 50% -12%,#126b5d,#082f29 62%);color:#eaf3f1}
.wrap{max-width:620px;margin:0 auto}
.head{text-align:center;padding:16px 0 22px}
.seal{width:64px;height:64px;margin:0 auto 12px;border-radius:20px;display:grid;place-items:center;
font-size:28px;background:linear-gradient(150deg,#dcbb4d,#a8842a);color:#082f29;
box-shadow:0 18px 40px -12px rgba(201,162,39,.6)}
.head h1{margin:0 0 4px;font-size:19px}.head p{margin:0;font-size:12.5px;color:rgba(255,255,255,.6)}
.card{background:#fff;color:#10201d;border-radius:22px;overflow:hidden;box-shadow:0 26px 60px -22px rgba(0,0,0,.5)}
.banner{padding:15px 18px;display:flex;gap:10px;align-items:flex-start;font-size:13.5px;font-weight:700;line-height:1.6}
.ok{background:#e9f7f1;color:#0d6b45;border-bottom:1px solid #c9ead9}
.bad{background:#fdecea;color:#b3261e;border-bottom:1px solid #f6d4d1}
.warn{background:#fff6e0;color:#8a5a00;border-bottom:1px solid #f5e0b0}
.rhead{background:linear-gradient(150deg,#0d4f45,#082f29);color:#fff;padding:20px 18px;position:relative}
.rhead h2{margin:0 0 3px;font-size:17px}.rhead p{margin:0;font-size:11.5px;color:rgba(255,255,255,.7)}
.serial{display:inline-flex;gap:7px;align-items:center;margin-top:12px;padding:6px 12px;border-radius:10px;
background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.22);
font-family:'Courier New',monospace;font-size:13px;font-weight:700;letter-spacing:.04em}
.body{padding:4px 18px 18px}
.amount{margin:16px 0;padding:16px;border-radius:14px;text-align:center;
background:linear-gradient(150deg,#faf2db,#fffdf6);border:1px solid #f0e2b8}
.amount .lbl{font-size:11.5px;color:#a8842a;font-weight:700}
.amount .val{font-size:30px;font-weight:800;color:#082f29;line-height:1.15;margin:2px 0}
.amount .words{font-size:11.5px;color:#354744;font-weight:600}
.row{display:flex;justify-content:space-between;gap:14px;padding:7px 0;font-size:13px;border-bottom:1px dashed #e2e8e6}
.row:last-child{border-bottom:none}
.row .k{color:#6b7d7a;font-weight:600;flex:0 0 auto}
.row .v{font-weight:700;text-align:left;word-break:break-word}
.qr{display:flex;gap:14px;align-items:center;padding:14px 0 4px}
.qr svg{width:96px;height:96px;flex:0 0 auto;border:1px solid #e2e8e6;border-radius:10px;padding:4px;background:#fff}
.qr div{font-size:11.5px;color:#6b7d7a;line-height:1.6}
.code{display:inline-block;margin-top:4px;padding:3px 9px;border-radius:6px;background:#f2faf8;
color:#0d4f45;font-family:'Courier New',monospace;font-weight:800;font-size:13px;letter-spacing:.1em}
.foot{padding:12px 18px;background:#fafcfb;border-top:1px solid #e2e8e6;font-size:10.5px;color:#6b7d7a;line-height:1.7}
.actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:16px}
.btn{flex:1 1 auto;min-width:140px;text-align:center;padding:12px 16px;border-radius:12px;
font-weight:800;font-size:13.5px;text-decoration:none;border:1px solid transparent}
.btn-main{background:linear-gradient(150deg,#dcbb4d,#a8842a);color:#082f29}
.btn-ghost{background:rgba(255,255,255,.1);border-color:rgba(255,255,255,.25);color:#fff}
.verifybox{margin-top:16px;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.14);
padding:14px;border-radius:14px}
.verifybox label{display:block;font-size:11.5px;margin-bottom:6px;color:rgba(255,255,255,.65)}
.verifybox .inp{display:flex;gap:8px}
.verifybox input{flex:1;padding:11px 13px;border-radius:11px;border:1px solid rgba(255,255,255,.2);
background:rgba(0,0,0,.2);color:#fff;font-family:'Courier New',monospace;letter-spacing:.14em;
text-align:center;text-transform:uppercase;font-weight:800;font-size:14px;outline:none}
.verifybox input::placeholder{color:rgba(255,255,255,.35);letter-spacing:.1em}
.verifybox button{padding:11px 18px;border-radius:11px;border:none;font-weight:800;font-size:13px;
background:#fff;color:#0d4f45;cursor:pointer;font-family:inherit}
.tiny{font-size:11px;color:rgba(255,255,255,.45);text-align:center;margin-top:18px;line-height:1.8}
@media print{body{background:#fff;padding:0}.head,.actions,.verifybox,.tiny{display:none}
.card{box-shadow:none;border:1px solid #ccc}}
`

function shell(title: string, inner: string): string {
  return `<!DOCTYPE html>
<html lang="ar" dir="rtl"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#0d4f45">
<title>${esc(title)}</title>
<link rel="icon" href="/static/icons/favicon.svg" type="image/svg+xml">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800&display=swap" rel="stylesheet">
<style>${CSS}</style></head>
<body><div class="wrap">
  <div class="head">
    <div class="seal">⚖</div>
    <h1>بوابة التحقق من وصل الحقوق</h1>
    <p>تحقق رسمي من صحة الوصل ومصدره لدى المكتب</p>
  </div>
  ${inner}
  <div class="verifybox">
    <label for="code">التحقق من وصل آخر — أدخل كود التحقق</label>
    <form class="inp" method="get" action="/v">
      <input id="code" name="code" placeholder="XXXX-XXXX" autocomplete="off" required maxlength="24">
      <button type="submit">تحقق</button>
    </form>
  </div>
  <p class="tiny">كل وصل يُوقَّع رقمياً عند إصداره. أي تعديل على المبلغ أو الرقم يُبطل التوقيع.<br>
  <a href="/" style="color:rgba(255,255,255,.7)">← الدخول إلى منصة الاستشارات</a></p>
</div></body></html>`
}

export interface VerifyView {
  found: boolean
  valid: boolean
  message?: string
  receipt?: {
    serial: string
    verifyCode: string
    amount: number
    amountWords: string
    amountLabel: string
    status: string
    issuedAtLabel: string
    signature: string
    note?: string | null
    office: Record<string, string>
    client: { name: string; email: string }
    consultation: { code: string; subject: string; categoryName: string }
  }
  qrSvg?: string
}

function fmt(n: number): string {
  return new Intl.NumberFormat('ar-MA', { maximumFractionDigits: 0 }).format(Number(n) || 0)
}

export function renderVerifyPage(code: string, view: VerifyView): string {
  if (!view.found) {
    return shell('وصل غير موجود', `<div class="card">
      <div class="banner bad"><span>✕</span><div>
        <strong>لا يوجد وصل بهذا الكود</strong><br>
        الكود «${esc(code)}» غير مسجل في سجلات المكتب. تحقق من الكتابة أو اطلب الوصل من المكتب.</div></div>
      <div class="body" style="padding:18px">
        <p style="margin:0;font-size:13px;color:#6b7d7a;line-height:1.9">
          إن كنت تعتقد أن هذا خطأ، تواصل مع المكتب مع ذكر رقم الوصل إن توفر.</p>
      </div></div>`)
  }

  const r = view.receipt!
  if (!view.valid) {
    return shell('وصل ملغى', `<div class="card">
      <div class="banner warn"><span>!</span><div>
        <strong>الوصل موجود لكنه غير ساري</strong><br>
        ${r.status === 'revoked' ? 'تم إلغاء هذا الوصل من طرف المكتب.' : 'تعذر التحقق من التوقيع الرقمي.'}
        ${r.status === 'revoked' ? 'لا يُعتد به كسند أداء.' : ''}</div></div>
      ${receiptCard(r, view.qrSvg)}
    </div>`)
  }

  return shell(`وصل ${r.serial} — موثّق`, `<div class="card">
    <div class="banner ok"><span>✓</span><div>
      <strong>وصل صحيح وصادر من المكتب</strong><br>
      تم التحقق من التوقيع الرقمي ومطابقة السجل.</div></div>
    ${receiptCard(r, view.qrSvg)}
  </div>`)
}

function receiptCard(r: NonNullable<VerifyView['receipt']>, qr?: string): string {
  return `<div class="rhead">
      <h2>وصل حقوق</h2>
      <p>${esc(r.office.name)}</p>
      <div class="serial"># ${esc(r.serial)}</div>
    </div>
    <div class="body">
      <div class="amount">
        <div class="lbl">المبلغ المؤدى</div>
        <div class="val">${fmt(r.amount)} <span style="font-size:14px">درهم</span></div>
        <div class="words">${esc(r.amountWords)}</div>
      </div>
      <div class="row"><span class="k">الزبون</span><span class="v">${esc(r.client.name)}</span></div>
      <div class="row"><span class="k">مرجع الاستشارة</span><span class="v" style="font-family:'Courier New',monospace">${esc(r.consultation.code)}</span></div>
      <div class="row"><span class="k">القسم</span><span class="v">${esc(r.consultation.categoryName)}</span></div>
      <div class="row"><span class="k">تاريخ الإصدار</span><span class="v">${esc(r.issuedAtLabel)}</span></div>
      <div class="row"><span class="k">الحالة</span><span class="v">${r.status === 'issued' ? 'ساري المفعول' : 'ملغى'}</span></div>
      <div class="qr">
        <div>${qr || ''}</div>
        <div><strong>كود التحقق</strong><br><span class="code">${esc(r.verifyCode)}</span><br>
        التوقيع: <span style="font-family:'Courier New',monospace;font-size:10px">${esc(r.signature)}</span></div>
      </div>
    </div>
    <div class="foot">${esc(r.office.footer || '')}
      <br>${esc(r.office.address)} — ${esc(r.office.phone)}</div>`
}
