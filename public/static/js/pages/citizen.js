/* ==========================================================
   صفحات الزبون: الرئيسية، استشارة جديدة، القائمة، التفاصيل
   ========================================================== */
import { state, layout, get, post, navigate, toast, escapeHtml, money, formatDate, timeAgo, statusBadge, modal, confirmBox } from '../core.js'
import { pageHeader, emptyState, loadingCard, errorCard, guardUser, settingValue } from '../ui.js'

/* ============================ الرئيسية ============================ */

export async function citizenHome() {
  const g = guardUser()
  if (g) return g
  const s = state.settings
  let data = null
  let unread = null
  try {
    const [c, u] = await Promise.all([get('/consultations'), get('/consultations?status=unread')])
    data = c.consultations
    unread = u.consultations
  } catch (e) {
    return errorCard(e.message)
  }

  const active = data.filter((c) => ['new', 'open', 'answered'].includes(c.status))
  const recent = data.slice(0, 3)
  const awaitingPay = data.filter((c) => c.paymentStatus === 'unpaid' || c.paymentStatus === 'pending')

  return layout(`
  <div class="page">
    <section class="hero">
      <h2>مرحباً ${escapeHtml((state.user?.name || '').split(' ')[0])} 👋</h2>
      <p>${escapeHtml(s.announcement || 'مكتبك القانوني جاهز لمساعدتك في أي وقت. اطرح سؤالك وستحصل على رد من محامٍ مختص.')}</p>
      <div class="hero-actions">
        <a class="btn btn-gold" href="#/new"><i class="fa-solid fa-plus"></i> استشارة جديدة</a>
        <a class="btn btn-ghost" href="#/messages"><i class="fa-regular fa-comments"></i> المحادثات</a>
      </div>
    </section>

    <div class="stat-grid mt-2">
      <div class="stat-card"><div class="k">استشارات جارية</div><div class="v">${active.length}</div></div>
      <div class="stat-card gold"><div class="k">رسائل غير مقروءة</div><div class="v">${unread?.length || 0}</div></div>
      <div class="stat-card blue"><div class="k">بانتظار الأداء</div><div class="v">${awaitingPay.length}</div></div>
      <div class="stat-card red"><div class="k">إجمالي الاستشارات</div><div class="v">${data.length}</div></div>
    </div>

    ${awaitingPay.length ? `<div class="alert alert-warn mt-2">
      <i class="fa-solid fa-credit-card"></i>
      <div><strong>لديك ${awaitingPay.length} استشارة بانتظار أداء الأتعاب.</strong><br>
      أدِّ الأتعاب لتأكيد الاستشارة واستخراج وصل الحقوق.
      <br><button class="btn btn-ghost btn-sm mt-1" data-pay-first>عرض التفاصيل</button></div>
    </div>` : ''}

    <div class="section-title"><i class="fa-solid fa-folder-open"></i> آخر استشاراتك</div>
    <div class="card"><div class="card-body flush">
      ${recent.length ? recent.map(consultRow).join('')
        : emptyState('fa-file-circle-plus', 'لا توجد استشارات بعد', 'ابدأ بطرح سؤالك القانوني الأول وستتلقى رداً من محامٍ مختص.', '<a class="btn btn-primary btn-sm" href="#/new">تقديم استشارة</a>')}
    </div></div>

    <div class="section-title"><i class="fa-solid fa-layer-group"></i> أقسام المكتب</div>
    <div class="cat-grid">
      ${state.categories.map((c) => `<a class="cat-card" href="#/new?cat=${c.slug}" style="text-decoration:none;color:inherit">
        <div class="ico"><i class="fa-solid ${c.icon || 'fa-scale-balanced'}"></i></div>
        <strong>${escapeHtml(c.name)}</strong><span>${money(c.fee)} درهم</span></a>`).join('')}
    </div>

    <div class="section-title"><i class="fa-solid fa-bolt"></i> خدمات سريعة</div>
    <div class="card"><div class="card-body flush">
      ${[
        ['fa-book-open', '#/laws', 'مكتبة القوانين', 'اطلع على المواد القانونية المشروحة'],
        ['fa-file-signature', '#/petitions', 'تحرير عريضة', 'قوالب جاهزة يمكنك تعديلها'],
        ['fa-receipt', '#/receipts', 'وصلات الحقوق', 'استرجع وانسخ وصولاتك'],
        ['fa-truck-fast', '#/delivery', 'توصيل الوثائق', 'اطلب توصيل أصول وثائقك'],
      ].map(([ic, href, t, d]) => `<a class="list-item" href="${href}" style="color:inherit">
        <div class="cat-card" style="padding:9px;border:none;background:var(--green-50);width:36px;height:36px;display:grid;place-items:center">
          <i class="fa-solid ${ic}" style="color:var(--green-700);font-size:13px"></i></div>
        <div class="list-item-main"><strong>${t}</strong><span>${escapeHtml(d)}</span></div>
        <i class="fa-solid fa-chevron-left tiny muted"></i></a>`).join('')}
    </div></div>

    <div class="card mt-2"><div class="card-body">
      <div class="flex items-center gap-1 mb-1"><i class="fa-solid fa-phone-volume" style="color:var(--gold-500)"></i>
        <strong style="font-size:13.5px">تواصل مع المكتب</strong></div>
      <p class="small muted">${escapeHtml(s.office_phone || '')} — ${escapeHtml(s.office_hours || '')}</p>
      <div class="flex gap-1 mt-1 wrap">
        <a class="btn btn-ghost btn-sm" href="tel:${escapeHtml(s.office_phone || '')}"><i class="fa-solid fa-phone"></i> اتصال</a>
        <a class="btn btn-ghost btn-sm" href="https://wa.me/${escapeHtml(String(s.office_whatsapp || '').replace(/[^0-9]/g, ''))}" target="_blank" rel="noopener">
          <i class="fa-brands fa-whatsapp"></i> واتساب</a>
        <a class="btn btn-ghost btn-sm" href="#/verify"><i class="fa-solid fa-shield-check"></i> تحقق من وصل</a>
      </div>
    </div></div>
  </div>`)
}

function consultRow(c) {
  return `<a class="list-item" href="#/c/${c.id}" style="color:inherit">
    <div class="avatar sm" style="background:var(--green-100);color:var(--green-700)">
      <i class="fa-solid ${c.category?.icon || 'fa-folder'}"></i></div>
    <div class="list-item-main">
      <strong>${escapeHtml(c.subject)}</strong>
      <span>${escapeHtml(c.code)} · ${escapeHtml(c.category?.name || '')} · ${timeAgo(c.lastMessageAt || c.createdAt)}</span>
    </div>
    <div class="list-item-side">${statusBadge(c.paymentStatus === 'paid' ? c.status : 'unpaid')}</div>
  </a>`
}

/* ============================ استشارة جديدة ============================ */

export async function newConsultation({ query }) {
  const g = guardUser()
  if (g) return g
  const cats = state.categories
  const preselected = cats.find((c) => c.slug === query?.cat)

  return {
    html: layout(`
    <div class="page">
      ${pageHeader('استشارة قانونية جديدة', 'املأ التفاصيل بدقة لتحصل على رد دقيق من المحامي المختص.')}
      <div class="alert alert-info">
        <i class="fa-solid fa-shield-halved"></i>
        <div><strong>سرية تامة.</strong> ما تكتبه هنا محمي بسرية المحاماة ولا يُطّلع عليه إلا فريق المكتب المكلف بملفك.</div>
      </div>
      <form id="new-cons-form" novalidate>
        <div class="card"><div class="card-body">
          <label class="label">القسم القانوني <span class="req">*</span></label>
          <div class="cat-grid" id="cat-grid">
            ${cats.map((c) => `<button type="button" class="cat-card ${preselected?.id === c.id ? 'selected' : ''}" data-cat="${c.id}">
              <div class="ico"><i class="fa-solid ${c.icon || 'fa-scale-balanced'}"></i></div>
              <strong>${escapeHtml(c.name)}</strong><span>${money(c.fee)} درهم</span></button>`).join('')}
          </div>
          <input type="hidden" name="categoryId" id="categoryId" value="${preselected?.id || ''}">

          <div class="field mt-2">
            <label class="label" for="subject">موضوع الاستشارة <span class="req">*</span></label>
            <input class="input" id="subject" name="subject" placeholder="مثال: نزاع حول حدود عقار محفظ" required maxlength="160">
          </div>

          <div class="field">
            <label class="label" for="body">تفاصيل الحالة <span class="req">*</span></label>
            <textarea class="textarea" id="body" name="body" rows="7" required maxlength="6000"
              placeholder="اشرح الوقائع بالتفصيل: التواريخ، الأطراف، الوثائق المتوفرة، وما تريد معرفته بالتحديد…"></textarea>
            <div class="help"><span id="body-count">0</span> / 6000 حرف. كلما زادت التفاصيل كان الرد أدق.</div>
          </div>

          <div class="field">
            <label class="label" for="priority">درجة الاستعجال</label>
            <select class="select" id="priority" name="priority">
              <option value="normal">عادية — رد خلال 48 ساعة</option>
              <option value="high">مرتفعة — رد خلال 24 ساعة</option>
              <option value="urgent">مستعجلة — أولوية قصوى</option>
            </select>
          </div>

          <label class="flex items-start gap-1 small" style="cursor:pointer">
            <input type="checkbox" id="agree" checked style="margin-top:4px">
            <span>أقرّ بصحة المعطيات، وأوافق على <a href="#/terms">شروط الخدمة</a> وعلى معالجة معطياتي لأغراض الاستشارة فقط.</span>
          </label>
          <div id="new-err"></div>
        </div></div>

        <div class="card"><div class="card-body flex between items-center wrap gap-1">
          <div>
            <div class="tiny muted">أتعاب الاستشارة</div>
            <div style="font-size:20px;font-weight:800" id="fee-preview">${preselected ? money(preselected.fee) + ' درهم' : '—'}</div>
          </div>
          <button class="btn btn-primary" type="submit" id="submit-cons"><i class="fa-solid fa-paper-plane"></i> إرسال الاستشارة</button>
        </div></div>
      </form>
    </div>`, {
      after() {
        const grid = document.getElementById('cat-grid')
        const hidden = document.getElementById('categoryId')
        const fee = document.getElementById('fee-preview')
        const body = document.getElementById('body')
        const counter = document.getElementById('body-count')
        body.addEventListener('input', () => { counter.textContent = body.value.length })
        grid.addEventListener('click', (e) => {
          const btn = e.target.closest('[data-cat]')
          if (!btn) return
          grid.querySelectorAll('.cat-card').forEach((b) => b.classList.remove('selected'))
          btn.classList.add('selected')
          hidden.value = btn.dataset.cat
          const cat = cats.find((c) => String(c.id) === btn.dataset.cat)
          fee.textContent = cat ? money(cat.fee) + ' درهم' : '—'
        })

        const form = document.getElementById('new-cons-form')
        form.addEventListener('submit', async (e) => {
          e.preventDefault()
          const errBox = document.getElementById('new-err')
          errBox.innerHTML = ''
          const fd = new FormData(form)
          if (!hidden.value) { errBox.innerHTML = '<div class="err-text">اختر القسم القانوني أولاً</div>'; return }
          if (!document.getElementById('agree').checked) { errBox.innerHTML = '<div class="err-text">يجب الموافقة على شروط الخدمة</div>'; return }
          const btn = document.getElementById('submit-cons')
          btn.disabled = true
          btn.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> جارٍ الإرسال…'
          try {
            const res = await post('/consultations', {
              categoryId: Number(hidden.value),
              subject: fd.get('subject'),
              body: fd.get('body'),
              priority: fd.get('priority'),
            })
            toast('تم إرسال استشارتك بنجاح', 'success')
            navigate('/c/' + res.consultation.id)
          } catch (err) {
            errBox.innerHTML = `<div class="alert alert-danger" style="font-size:12.5px"><i class="fa-solid fa-circle-exclamation"></i><div>${escapeHtml(err.message)}</div></div>`
            btn.disabled = false
            btn.innerHTML = '<i class="fa-solid fa-paper-plane"></i> إرسال الاستشارة'
          }
        })
      },
    }),
  }
}

/* ============================ قائمة الاستشارات ============================ */

export async function consultations({ query }) {
  const g = guardUser()
  if (g) return g
  const status = query?.status || 'all'
  let list = []
  try {
    const res = await get('/consultations' + (status !== 'all' ? `?status=${status}` : ''))
    list = res.consultations
  } catch (e) {
    return errorCard(e.message) + layout('')
  }
  const filters = [
    ['all', 'الكل'], ['open', 'قيد المعالجة'], ['new', 'جديدة'], ['answered', 'تم الرد'], ['closed', 'مغلقة'],
  ]
  return layout(`
  <div class="page">
    ${pageHeader('استشاراتي', `${list.length} استشارة`, '<a class="btn btn-primary btn-sm" href="#/new"><i class="fa-solid fa-plus"></i> جديدة</a>')}
    <div class="chips-scroll">
      ${filters.map(([k, l]) => `<a class="chip ${status === k ? 'active' : ''}" href="#/consultations?status=${k}">${l}</a>`).join('')}
    </div>
    <div class="card"><div class="card-body flush">
      ${list.length ? list.map((c) => `<a class="list-item" href="#/c/${c.id}" style="color:inherit">
        <div class="avatar sm" style="background:var(--green-100);color:var(--green-700)">
          <i class="fa-solid ${c.category?.icon || 'fa-folder'}"></i></div>
        <div class="list-item-main">
          <strong>${escapeHtml(c.subject)}</strong>
          <span>${escapeHtml(c.code)} · ${escapeHtml(c.category?.name || '')} · ${formatDate(c.createdAt)}</span>
        </div>
        <div class="list-item-side">
          ${statusBadge(c.status)}
          ${c.paymentStatus !== 'paid' ? '<span class="badge badge-red">غير مؤداة</span>' : (c.hasReceipt ? '<span class="badge badge-gold"><i class="fa-solid fa-receipt"></i> وصل</span>' : '')}
        </div>
      </a>`).join('')
      : emptyState('fa-inbox', 'لا توجد استشارات', 'لم تقدّم أي استشارة في هذا التصنيف بعد.',
          '<a class="btn btn-primary btn-sm" href="#/new">تقديم استشارة</a>')}
    </div></div>
  </div>`)
}

/* ============================ تفاصيل الاستشارة ============================ */

export async function consultationDetail({ params }) {
  const g = guardUser()
  if (g) return g
  const id = Number(params.id)
  let data
  try {
    data = await get(`/consultations/${id}`)
  } catch (e) {
    return layout(`<div class="page">${errorCard(e.message, false)}<a class="btn btn-ghost" href="#/consultations">رجوع</a></div>`)
  }
  const c = data.consultation
  const isStaff = state.user.role !== 'client'
  const canPay = c.client?.id === state.user.id && c.paymentStatus !== 'paid'

  const timeline = [
    ['إنشاء الاستشارة', c.createdAt],
    ...(c.lawyer ? [['إسناد المحامي', c.updatedAt]] : []),
    ...(c.answeredAt ? [['الرد على الاستشارة', c.answeredAt]] : []),
    ...(c.closedAt ? [['إغلاق الملف', c.closedAt]] : []),
  ]

  return {
    html: layout(`
    <div class="page">
      <div class="flex between items-center gap-1 mb-2">
        <a class="btn btn-ghost btn-sm" href="#/consultations"><i class="fa-solid fa-arrow-right"></i> رجوع</a>
        <div class="flex gap-1">
          ${c.status !== 'closed' ? `<a class="btn btn-primary btn-sm" href="#/chat/${c.id}"><i class="fa-regular fa-comments"></i> المحادثة</a>` : ''}
          ${c.hasReceipt ? `<a class="btn btn-gold btn-sm" href="#/receipt/cons/${c.id}"><i class="fa-solid fa-receipt"></i> الوصل</a>` : ''}
        </div>
      </div>

      <div class="card">
        <div class="card-head">
          <div class="avatar sm" style="background:var(--green-100);color:var(--green-700)"><i class="fa-solid ${c.category?.icon || 'fa-folder'}"></i></div>
          <div class="grow" style="min-width:0">
            <h3 style="font-size:15px">${escapeHtml(c.subject)}</h3>
            <div class="tiny muted">${escapeHtml(c.code)} · ${escapeHtml(c.category?.name || '')}</div>
          </div>
          ${statusBadge(c.status)}
        </div>
        <div class="card-body">
          <div class="row-2">
            <div class="receipt-row"><span class="k">الأولوية</span><span class="v">${escapeHtml(c.priorityLabel)}</span></div>
            <div class="receipt-row"><span class="k">حالة الأداء</span><span class="v">${statusBadge(c.paymentStatus)}</span></div>
            <div class="receipt-row"><span class="k">المحامي المكلف</span><span class="v">${escapeHtml(c.lawyer?.name || 'قيد التوزيع')}</span></div>
            <div class="receipt-row"><span class="k">الأتعاب</span><span class="v">${escapeHtml(c.feeLabel)}</span></div>
          </div>
          <div class="divider"></div>
          <div class="tiny muted mb-1">تفاصيل الحالة</div>
          <p style="font-size:14px;line-height:1.9;white-space:pre-wrap">${escapeHtml(c.body)}</p>
        </div>
      </div>

      ${canPay ? `<div class="card"><div class="card-head"><h3><i class="fa-solid fa-credit-card" style="color:var(--gold-500)"></i> أداء الأتعاب</h3>
        <span class="hint">${escapeHtml(c.feeLabel)}</span></div>
        <div class="card-body">
          <div class="alert alert-info" style="font-size:12.5px">
            <i class="fa-solid fa-building-columns"></i>
            <div><strong>${escapeHtml(data.payment.bank)}</strong><br>
            الحساب: <span class="mono" dir="ltr">${escapeHtml(data.payment.account)}</span><br>
            صاحب الحساب: ${escapeHtml(data.payment.holder)}<br>
            <span class="tiny">${escapeHtml(data.payment.note)}</span></div>
          </div>
          <form id="pay-form">
            <div class="row-2">
              <div class="field"><label class="label" for="method">طريقة الأداء</label>
                <select class="select" id="method" name="method">
                  <option value="bank_transfer">تحويل بنكي</option>
                  <option value="cash">نقداً بالمكتب</option>
                  <option value="card">بطاقة بنكية</option>
                  <option value="mobile">أداء عبر الهاتف</option>
                </select></div>
              <div class="field"><label class="label" for="reference">مرجع العملية</label>
                <input class="input" id="reference" name="reference" dir="ltr" placeholder="VIR-123456"></div>
            </div>
            <button class="btn btn-gold btn-block" type="submit"><i class="fa-solid fa-check-double"></i> تسجيل الأداء بانتظار التأكيد</button>
          </form>
        </div></div>` : ''}

      ${c.paymentStatus === 'paid' ? `<div class="alert alert-success">
        <i class="fa-solid fa-circle-check"></i>
        <div><strong>الأتعاب مؤداة.</strong> وصل الحقوق جاهز — يمكنك نسخه أو تحميله أو التحقق منه.
        <br><a class="btn btn-gold btn-sm mt-1" href="#/receipt/cons/${c.id}"><i class="fa-solid fa-receipt"></i> عرض الوصل</a></div>
      </div>` : ''}

      ${c.paymentStatus === 'pending' ? `<div class="alert alert-warn">
        <i class="fa-solid fa-hourglass-half"></i>
        <div><strong>الأداء مسجل وبانتظار تأكيد المكتب.</strong> سيصدر وصل الحقوق فور التأكيد.</div>
      </div>` : ''}

      <div class="card"><div class="card-head"><h3><i class="fa-solid fa-clock-rotate-left" style="color:var(--green-500)"></i> المسار الزمني</h3></div>
        <div class="card-body">
          ${timeline.map(([t, d], i) => `<div class="flex gap-1" style="margin-bottom:12px">
            <div style="flex:0 0 auto;display:flex;flex-direction:column;align-items:center">
              <div style="width:9px;height:9px;border-radius:50%;background:${i === timeline.length - 1 ? 'var(--gold-500)' : 'var(--green-500)'};margin-top:6px"></div>
              ${i < timeline.length - 1 ? '<div style="width:2px;flex:1;background:var(--line);margin:3px 0"></div>' : ''}
            </div>
            <div style="padding-bottom:4px"><strong style="font-size:13px">${escapeHtml(t)}</strong>
            <div class="tiny muted">${formatDate(d, true)}</div></div>
          </div>`).join('')}
        </div></div>

      ${c.status === 'closed' && !c.rating && c.client?.id === state.user.id ? `<div class="card"><div class="card-head">
        <h3><i class="fa-solid fa-star" style="color:var(--gold-500)"></i> قيّم الخدمة</h3></div>
        <div class="card-body">
          <div class="flex gap-1" id="rate-stars" style="font-size:26px;color:#ddd">
            ${[1, 2, 3, 4, 5].map((n) => `<i class="fa-solid fa-star" data-star="${n}" style="cursor:pointer;color:#dfe6e4"></i>`).join('')}
          </div>
          <textarea class="textarea mt-1" id="rate-feedback" rows="2" placeholder="ملاحظاتك (اختياري)"></textarea>
          <button class="btn btn-primary btn-sm mt-1" id="rate-submit">إرسال التقييم</button>
        </div></div>` : ''}

      ${c.rating ? `<div class="card"><div class="card-body">
        <div class="flex items-center gap-1"><span class="tiny muted">تقييمك:</span>
        ${[1, 2, 3, 4, 5].map((n) => `<i class="fa-solid fa-star" style="color:${n <= c.rating ? '#c9a227' : '#dfe6e4'};font-size:13px"></i>`).join('')}</div>
        ${c.feedback ? `<p class="small muted mt-1">"${escapeHtml(c.feedback)}"</p>` : ''}
      </div></div>` : ''}
    </div>`, {
      after() {
        const payForm = document.getElementById('pay-form')
        if (payForm) {
          payForm.addEventListener('submit', async (e) => {
            e.preventDefault()
            const fd = new FormData(payForm)
            try {
              await post(`/consultations/${id}/pay`, { method: fd.get('method'), reference: fd.get('reference') })
              toast('تم تسجيل الأداء. بانتظار تأكيد المكتب.', 'success')
              navigate('/c/' + id)
            } catch (err) { toast(err.message, 'error') }
          })
        }
        const stars = document.getElementById('rate-stars')
        if (stars) {
          let value = 5
          const paint = () => stars.querySelectorAll('[data-star]').forEach((s) => {
            s.style.color = Number(s.dataset.star) <= value ? '#c9a227' : '#dfe6e4'
          })
          paint()
          stars.addEventListener('click', (e) => {
            const s = e.target.closest('[data-star]')
            if (!s) return
            value = Number(s.dataset.star)
            paint()
          })
          document.getElementById('rate-submit').addEventListener('click', async () => {
            try {
              await post(`/consultations/${id}/rate`, { rating: value, feedback: document.getElementById('rate-feedback').value })
              toast('شكراً على تقييمك', 'success')
              navigate('/c/' + id)
            } catch (err) { toast(err.message, 'error') }
          })
        }
      },
    }),
  }
}
