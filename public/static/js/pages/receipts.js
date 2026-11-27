/* ==========================================================
   وصل الحقوق — العرض، النسخ، QR، الطباعة، التحقق
   ========================================================== */
import { state, layout, get, post, navigate, toast, escapeHtml, money, formatDate, statusBadge } from '../core.js'
import { pageHeader, emptyState, errorCard, guardUser } from '../ui.js'

/* ------------------------------ عرض وصل ------------------------------ */

function receiptMarkup(r, qrSvg, integrity) {
  return `<div class="receipt" id="receipt-card">
    <div class="receipt-head">
      <div class="receipt-status ${r.status === 'revoked' ? 'revoked' : ''}">
        ${r.status === 'issued' ? 'ساري المفعول' : 'ملغى'}</div>
      <h3>وصل حقوق</h3>
      <p>${escapeHtml(r.office.name)}</p>
      <div class="receipt-serial"><i class="fa-solid fa-hashtag"></i> ${escapeHtml(r.serial)}</div>
    </div>
    <div class="perforation"></div>
    <div class="receipt-body">
      <div class="receipt-amount">
        <div class="lbl">المبلغ المؤدى</div>
        <div class="val">${money(r.amount)} <span style="font-size:14px">درهم</span></div>
        <div class="words">${escapeHtml(r.amountWords)}</div>
      </div>

      <div class="receipt-section">
        <div class="receipt-row"><span class="k">الزبون</span><span class="v">${escapeHtml(r.client.name)}</span></div>
        <div class="receipt-row"><span class="k">البريد</span><span class="v" dir="ltr">${escapeHtml(r.client.email)}</span></div>
        ${r.client.phone ? `<div class="receipt-row"><span class="k">الهاتف</span><span class="v" dir="ltr">${escapeHtml(r.client.phone)}</span></div>` : ''}
      </div>

      <div class="receipt-section">
        <div class="receipt-row"><span class="k">مرجع الاستشارة</span><span class="v mono">${escapeHtml(r.consultation.code)}</span></div>
        <div class="receipt-row"><span class="k">الموضوع</span><span class="v">${escapeHtml(r.consultation.subject)}</span></div>
        <div class="receipt-row"><span class="k">القسم</span><span class="v">${escapeHtml(r.consultation.categoryName)}</span></div>
        ${r.note ? `<div class="receipt-row"><span class="k">البيان</span><span class="v">${escapeHtml(r.note)}</span></div>` : ''}
        <div class="receipt-row"><span class="k">تاريخ الإصدار</span><span class="v">${escapeHtml(r.issuedAtLabel)}</span></div>
      </div>

      <div class="receipt-section">
        <div class="receipt-qr">
          <div>${qrSvg || ''}</div>
          <div class="qr-text">
            <strong>كود التحقق</strong><br>
            <code>${escapeHtml(r.verifyCode)}</code><br>
            امسح الرمز أو افتح بوابة التحقق وأدخل الكود للتأكد من صحة الوصل.
          </div>
        </div>
      </div>

      <div class="receipt-row" style="font-size:11px;padding-top:8px">
        <span class="k">التوقيع الرقمي</span>
        <span class="v mono" style="font-size:10.5px;opacity:.75">${escapeHtml(r.signature)}</span>
      </div>
      ${integrity ? `<div class="tiny muted" style="padding-top:4px">
        التحقق الداخلي: ${integrity.valid ? '<span style="color:var(--green-600)">التوقيع مطابق</span>' : '<span style="color:var(--red)">توقيع غير مطابق!</span>'} · ${escapeHtml(integrity.algorithm)}</div>` : ''}
    </div>
    <div class="receipt-foot">${escapeHtml(r.office.footer || '')}
      <br>${escapeHtml(r.office.address)} — ${escapeHtml(r.office.phone)} — ${escapeHtml(r.office.email)}
      ${r.office.ice ? `<br>${escapeHtml(r.office.ice)} · ${escapeHtml(r.office.bar)}` : ''}
    </div>
  </div>`
}

export async function receiptView({ params }) {
  const g = guardUser()
  if (g) return g
  const mode = params.mode        // 'byId' | 'cons'
  const key = params.key

  let data = null
  let error = null
  try {
    if (mode === 'cons') {
      const cons = await get(`/consultations/${key}`)
      const r = cons.receipts?.[0]
      if (!r) {
        return layout(`<div class="page" style="max-width:660px">
          <div class="alert alert-warn"><i class="fa-solid fa-hourglass-half"></i>
            <div><strong>لم يصدر وصل بعد.</strong><br>يصدر الوصل تلقائياً بعد تأكيد المكتب للأداء.</div></div>
          <a class="btn btn-ghost" href="#/c/${key}">رجوع للاستشارة</a></div>`)
      }
      data = await get(`/receipts/${r.id}`)
    } else {
      data = await get(`/receipts/${key}`)
    }
  } catch (e) { error = e }

  if (error) {
    return layout(`<div class="page">${errorCard(error.message, false)}
      <a class="btn btn-ghost" href="#/receipts">وصلاتي</a></div>`)
  }

  const r = data.receipt
  const shareUrl = r.verifyUrl

  return {
    html: layout(`<div class="page" style="max-width:680px">
      <div class="flex between items-center mb-2 no-print">
        <a class="btn btn-ghost btn-sm" href="#/receipts"><i class="fa-solid fa-arrow-right"></i> وصلاتي</a>
        <div class="flex gap-1">
          ${r.status === 'issued' ? '<span class="badge badge-green"><i class="fa-solid fa-circle-check"></i> ساري</span>' : '<span class="badge badge-red">ملغى</span>'}
        </div>
      </div>

      <div class="alert alert-success no-print">
        <i class="fa-solid fa-file-shield"></i>
        <div><strong>هذا وصل حقوق رسمي صادر من المكتب.</strong><br>
        انسخ النص بالأسفل لإرساله في الاستشارة أو ادّخاره كسند.</div>
      </div>

      ${receiptMarkup(r, data.qrSvg, data.integrity)}

      <div class="receipt-actions no-print">
        <button class="btn btn-primary" id="copy-plain"><i class="fa-solid fa-copy"></i> نسخ نص الوصل</button>
        <button class="btn btn-gold" id="copy-json"><i class="fa-solid fa-code"></i> نسخ نسخة رقمية</button>
        <button class="btn btn-ghost" id="copy-link"><i class="fa-solid fa-link"></i> نسخ رابط التحقق</button>
        <button class="btn btn-ghost" id="print-receipt"><i class="fa-solid fa-print"></i> طباعة / PDF</button>
        <button class="btn btn-ghost" id="share-receipt"><i class="fa-solid fa-share-nodes"></i> مشاركة</button>
        <a class="btn btn-ghost" href="#/verify/${encodeURIComponent(r.verifyCode)}"><i class="fa-solid fa-shield-check"></i> التحقق</a>
      </div>

      <div class="card mt-2 no-print"><div class="card-head"><h3><i class="fa-solid fa-copy" style="color:var(--gold-500)"></i> نص الوصل الجاهز للنسخ</h3></div>
        <div class="card-body">
          <textarea class="textarea" id="plain-box" rows="16" readonly
            style="font-family:'Courier New',monospace;font-size:11.5px;line-height:1.75;direction:rtl">${escapeHtml(data.plainText)}</textarea>
          <button class="btn btn-primary btn-block mt-1" id="copy-plain-2"><i class="fa-solid fa-copy"></i> نسخ الكل</button>
        </div></div>

      <div class="card mt-2 no-print"><div class="card-body small muted">
        <div class="flex items-center gap-1 mb-1"><i class="fa-solid fa-shield-halved" style="color:var(--green-600)"></i>
          <strong style="color:var(--ink-2)">كيف يتحقق الطرف الآخر؟</strong></div>
        <p>1) نسخ كود التحقق <span class="mono">${escapeHtml(r.verifyCode)}</span> أو رابط التحقق.<br>
        2) فتح <a href="#/verify">بوابة التحقق</a> وإدخال الكود.<br>
        3) النظام يقارن التوقيع الرقمي HMAC‑SHA256 مع سجل المكتب ويعرض النتيجة.</p>
      </div></div>
    </div>`, {
      after() {
        const copy = (text, msg = 'تم النسخ') => {
          if (navigator.clipboard && window.isSecureContext) {
            navigator.clipboard.writeText(text).then(() => toast(msg, 'success')).catch(() => fallback(text, msg))
          } else fallback(text, msg)
        }
        const fallback = (text, msg) => {
          const box = document.getElementById('plain-box')
          box.value = text
          box.select()
          const ok = document.execCommand('copy')
          toast(ok ? msg : 'تعذر النسخ — النص محدَّد، اضغط Ctrl+C', ok ? 'success' : 'warn')
          box.value = data.plainText
        }
        document.getElementById('copy-plain')?.addEventListener('click', () => copy(data.plainText, 'تم نسخ نص الوصل'))
        document.getElementById('copy-plain-2')?.addEventListener('click', () => copy(data.plainText, 'تم نسخ نص الوصل'))
        document.getElementById('copy-json')?.addEventListener('click', () => copy(JSON.stringify({
          serial: r.serial, verifyCode: r.verifyCode, amount: r.amount, currency: 'MAD',
          issuedAt: r.issuedAt, client: r.client.name, consultation: r.consultation.code,
          signature: r.signature, status: r.status, verifyUrl: r.verifyUrl,
        }, null, 2), 'تم نسخ البيانات الرقمية'))
        document.getElementById('copy-link')?.addEventListener('click', () => copy(shareUrl, 'تم نسخ رابط التحقق'))
        document.getElementById('print-receipt')?.addEventListener('click', () => window.print())
        document.getElementById('share-receipt')?.addEventListener('click', async () => {
          if (navigator.share) {
            try { await navigator.share({ title: `وصل حقوق ${r.serial}`, text: `وصل حقوق رقم ${r.serial} — ${money(r.amount)} درهم`, url: shareUrl }) } catch { /* ignore */ }
          } else copy(shareUrl, 'تم نسخ رابط التحقق')
        })
      },
    }),
  }
}

/* ------------------------------ قائمة الوصولات ------------------------------ */

export async function receiptsPage() {
  const g = guardUser()
  if (g) return g
  let list = []
  try { list = (await get('/receipts')).receipts } catch (e) { return layout(`<div class="page">${errorCard(e.message)}</div>`) }
  const total = list.filter((r) => r.status === 'issued').reduce((a, r) => a + r.amount, 0)

  return layout(`<div class="page">
    ${pageHeader('وصلات الحقوق', `${list.length} وصل`, '<a class="btn btn-ghost btn-sm" href="#/verify"><i class="fa-solid fa-shield-check"></i> تحقق</a>')}
    <div class="stat-grid">
      <div class="stat-card gold"><div class="k">إجمالي المؤدى</div><div class="v">${money(total)} <small>درهم</small></div></div>
      <div class="stat-card"><div class="k">وصلات سارية</div><div class="v">${list.filter((r) => r.status === 'issued').length}</div></div>
    </div>
    <div class="card mt-2"><div class="card-body flush">
      ${list.length ? list.map((r) => `<a class="list-item" href="#/receipt/${r.id}" style="color:inherit">
        <div class="avatar sm" style="background:var(--gold-100);color:var(--gold-600)"><i class="fa-solid fa-receipt"></i></div>
        <div class="list-item-main"><strong>${escapeHtml(r.serial)}</strong>
          <span>${escapeHtml(r.consultationCode || '')} · ${escapeHtml(String(r.subject || '').slice(0, 40))}</span>
          <span class="tiny muted">${formatDate(r.issuedAt, true)}</span></div>
        <div class="list-item-side"><strong style="font-size:13px">${money(r.amount)} د</strong>${statusBadge(r.status)}</div>
      </a>`).join('')
      : emptyState('fa-receipt', 'لا توجد وصولات', 'يصدر وصل الحقوق تلقائياً بعد تأكيد أداء أتعاب الاستشارة.')}
    </div></div>
  </div>`)
}
