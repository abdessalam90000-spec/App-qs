/* ==========================================================
   لوحة الإدارة — إحصائيات، استشارات، مدفوعات، وصولات، مستخدمون، إعدادات
   ========================================================== */
import { state, layout, get, post, put, del, navigate, toast, escapeHtml, money, formatDate, formatDate as fdate, timeAgo, statusBadge, modal, confirmBox, render } from '../core.js'
import { pageHeader, emptyState, errorCard, guardStaff } from '../ui.js'

/* ============================ لوحة القيادة ============================ */

export async function adminHome() {
  const g = guardStaff()
  if (g) return g
  let s = null
  try { s = await get('/admin/stats') } catch (e) { return layout(`<div class="page">${errorCard(e.message)}</div>`) }
  const t = s.totals
  const maxDaily = Math.max(1, ...s.daily.map((d) => d.total))

  return layout(`<div class="page">
    ${pageHeader('لوحة القيادة', 'نظرة شاملة على نشاط المكتب',
      '<a class="btn btn-ghost btn-sm" href="#/"><i class="fa-solid fa-house"></i> واجهة الزبناء</a>')}

    <div class="stat-grid">
      <div class="stat-card"><div class="k">الاستشارات</div><div class="v">${t.consultations}</div></div>
      <div class="stat-card gold"><div class="k">جارية</div><div class="v">${t.active}</div></div>
      <div class="stat-card blue"><div class="k">المداخيل المؤكدة</div><div class="v">${money(t.revenue)} <small>د</small></div></div>
      <div class="stat-card red"><div class="k">مدفوعات معلقة</div><div class="v">${t.pendingPayments}</div></div>
    </div>
    <div class="stat-grid mt-2">
      <div class="stat-card"><div class="k">الزبناء</div><div class="v">${t.clients}</div></div>
      <div class="stat-card gold"><div class="k">الفريق</div><div class="v">${t.staff}</div></div>
      <div class="stat-card blue"><div class="k">وصلات صادرة</div><div class="v">${t.receipts}</div></div>
      <div class="stat-card red"><div class="k">متوسط التقييم</div><div class="v">${t.avgRating || '—'} <small>/5</small></div></div>
    </div>

    <div class="card mt-3"><div class="card-head"><h3><i class="fa-solid fa-chart-line" style="color:var(--green-500)"></i> الاستشارات (14 يوماً)</h3></div>
      <div class="card-body">
        ${s.daily.length ? `<div style="display:flex;align-items:flex-end;gap:6px;height:120px;padding:8px 0">
          ${s.daily.map((d) => `<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:4px">
            <div style="width:100%;background:linear-gradient(180deg,var(--green-500),var(--green-700));border-radius:5px 5px 2px 2px;height:${Math.max(6, (d.total / maxDaily) * 88)}px" title="${d.day}: ${d.total}"></div>
            <span class="tiny muted" style="font-size:9px">${String(d.day || '').slice(8, 10)}</span>
          </div>`).join('')}
        </div>` : '<p class="small muted center">لا توجد بيانات بعد</p>'}
      </div></div>

    <div class="card mt-2"><div class="card-head"><h3><i class="fa-solid fa-layer-group" style="color:var(--gold-500)"></i> التوزيع حسب القسم</h3></div>
      <div class="card-body">
        ${s.byCategory.map((c) => {
          const tot = s.byCategory.reduce((a, x) => a + x.total, 0) || 1
          return `<div style="margin-bottom:10px">
            <div class="flex between tiny" style="margin-bottom:3px"><span>${escapeHtml(c.name)}</span><strong>${c.total}</strong></div>
            <div style="height:7px;background:#eef2f1;border-radius:6px;overflow:hidden">
              <div style="height:100%;width:${(c.total / tot) * 100}%;background:linear-gradient(90deg,var(--green-600),var(--green-500));border-radius:6px"></div>
            </div></div>`
        }).join('')}
      </div></div>

    <div class="card mt-2"><div class="card-head"><h3><i class="fa-solid fa-hourglass-half" style="color:var(--red)"></i> بانتظار الأداء</h3>
      <a class="hint" href="#/admin/payments">الكل</a></div>
      <div class="card-body flush">
        ${s.pending.length ? s.pending.map((p) => `<a class="list-item" href="#/c/${p.id}" style="color:inherit">
          <div class="avatar sm" style="background:var(--red-bg);color:var(--red)"><i class="fa-solid fa-coins"></i></div>
          <div class="list-item-main"><strong>${escapeHtml(p.subject)}</strong>
            <span>${escapeHtml(p.code)} · ${escapeHtml(p.client_name || '')}</span></div>
          <div class="list-item-side"><strong style="font-size:12.5px">${money(p.fee)} د</strong>${statusBadge(p.payment_status)}</div>
        </a>`).join('') : '<div class="empty" style="padding:26px"><strong>لا شيء معلق</strong></div>'}
      </div></div>

    <div class="card mt-2"><div class="card-head"><h3><i class="fa-solid fa-comments" style="color:var(--blue)"></i> آخر الرسائل</h3></div>
      <div class="card-body flush">
        ${s.recentMessages.map((m) => `<a class="list-item" href="#/chat/${m.consultation_id}" style="color:inherit">
          <div class="avatar sm" style="background:var(--blue-bg);color:var(--blue)"><i class="fa-regular fa-comment"></i></div>
          <div class="list-item-main"><strong>${escapeHtml(m.sender_name)}</strong>
            <span>${escapeHtml(String(m.body || '').slice(0, 60))}</span>
            <span class="tiny muted">${escapeHtml(m.code)} · ${timeAgo(m.created_at)}</span></div>
        </a>`).join('')}
      </div></div>
  </div>`)
}

/* ============================ الاستشارات ============================ */

export async function adminConsultations({ query }) {
  const g = guardStaff()
  if (g) return g
  const status = query?.status || 'all'
  let list = []
  try { list = (await get('/admin/consultations' + (status !== 'all' ? `?status=${status}` : ''))).consultations }
  catch (e) { return layout(`<div class="page">${errorCard(e.message)}</div>`) }

  const filters = [['all', 'الكل'], ['new', 'جديدة'], ['open', 'قيد المعالجة'], ['answered', 'تم الرد'], ['closed', 'مغلقة']]

  return layout(`<div class="page">
    ${pageHeader('إدارة الاستشارات', `${list.length} ملف`)}
    <div class="chips-scroll">
      ${filters.map(([k, l]) => `<a class="chip ${status === k ? 'active' : ''}" href="#/admin/consultations?status=${k}">${l}</a>`).join('')}
    </div>
    <div class="card"><div class="card-body flush">
      ${list.length ? list.map((c) => `<div class="consult-card" data-cid="${c.id}">
        <div class="consult-top">
          <strong>${escapeHtml(c.subject)}</strong>
          ${statusBadge(c.status)}
        </div>
        <div class="consult-meta">
          <span class="mono">${escapeHtml(c.code)}</span><span class="sep">·</span>
          <span>${escapeHtml(c.clientName || '')}</span><span class="sep">·</span>
          <span>${escapeHtml(c.categoryName || '')}</span><span class="sep">·</span>
          <span>${formatDate(c.createdAt)}</span>
          ${c.receiptSerial ? `<span class="badge badge-gold"><i class="fa-solid fa-receipt"></i> ${escapeHtml(c.receiptSerial)}</span>` : ''}
          ${c.paymentStatus !== 'paid' ? statusBadge(c.paymentStatus) : ''}
        </div>
      </div>`).join('')
      : emptyState('fa-briefcase', 'لا توجد استشارات', 'لم يتم تسجيل أي استشارة في هذا التصنيف.')}
    </div></div>
  </div>`, {
    after() {
      document.querySelectorAll('[data-cid]').forEach((el) => {
        el.addEventListener('click', () => openAdminConsultation(Number(el.dataset.cid), list.find((x) => x.id === Number(el.dataset.cid))))
      })
    },
  })
}

async function openAdminConsultation(id, row) {
  let data
  try { data = await get(`/consultations/${id}`) } catch (e) { return toast(e.message, 'error') }
  const c = data.consultation
  const { close } = modal({
    title: `ملف ${c.code}`,
    wide: true,
    body: `<div class="flex between items-center wrap gap-1 mb-2">
        <div><strong style="font-size:15px">${escapeHtml(c.subject)}</strong>
        <div class="tiny muted">${escapeHtml(c.client?.name || '')} · ${escapeHtml(c.client?.email || '')} · ${escapeHtml(c.client?.phone || '')}</div></div>
        <div class="flex gap-1">${statusBadge(c.status)} ${statusBadge(c.paymentStatus)}</div>
      </div>
      <div class="alert alert-info" style="font-size:12.5px"><i class="fa-solid fa-layer-group"></i>
        <div><strong>${escapeHtml(c.category?.name || '')}</strong> · ${escapeHtml(c.feeLabel)} · أولوية ${escapeHtml(c.priorityLabel)}</div></div>
      <div style="white-space:pre-wrap;font-size:13.5px;line-height:1.9;background:var(--green-50);padding:14px;border-radius:12px;max-height:30dvh;overflow:auto">${escapeHtml(c.body)}</div>

      <div class="section-title" style="margin-top:16px"><i class="fa-solid fa-sliders"></i> إجراءات</div>
      <div class="field"><label class="label">إسناد إلى محامٍ</label>
        <div class="flex gap-1">
          <select class="select" id="assign-select">
            ${data.participants.map((p) => `<option value="${p.id}" ${c.lawyer?.id === p.id ? 'selected' : ''}>${escapeHtml(p.name)} (${p.role === 'admin' ? 'مدير' : 'محامي'})${p.online ? ' — متصل' : ''}</option>`).join('')}
          </select>
          <button class="btn btn-primary btn-sm" id="assign-btn">إسناد</button>
        </div></div>

      <div class="field"><label class="label">تغيير الحالة</label>
        <div class="flex gap-1 wrap">
          ${['open', 'answered', 'closed'].map((s) => `<button class="btn btn-ghost btn-sm" data-status="${s}">${statusBadge(s)}</button>`).join('')}
        </div></div>

      ${c.paymentStatus !== 'paid' ? `<div class="alert alert-warn" style="font-size:12.5px">
        <i class="fa-solid fa-credit-card"></i>
        <div><strong>الأداء غير مكتمل.</strong> عند التأكيد يصدر «وصل حقوق» تلقائياً.<br>
        <button class="btn btn-gold btn-sm mt-1" id="confirm-pay"><i class="fa-solid fa-check-double"></i> تأكيد الأداء وإصدار الوصل</button></div>
      </div>` : `<div class="alert alert-success" style="font-size:12.5px"><i class="fa-solid fa-circle-check"></i>
        <div><strong>مؤداة.</strong> ${c.hasReceipt ? 'الوصل صادر — يمكن للزبون نسخه.' : ''}</div></div>`}

      <div class="section-title"><i class="fa-solid fa-comments"></i> المحادثة (${data.messages.length})</div>
      <div style="max-height:26dvh;overflow:auto;border:1px solid var(--line);border-radius:12px;padding:8px">
        ${data.messages.map((m) => `<div style="margin-bottom:8px;font-size:12.5px">
          <strong style="color:${m.senderRole === 'client' ? 'var(--ink-2)' : 'var(--green-700)'}">${escapeHtml(m.senderName)}</strong>
          <span class="tiny muted"> ${timeAgo(m.createdAt)}</span>
          ${m.mine === undefined ? '' : ''}
          <div style="white-space:pre-wrap;line-height 1.7">${escapeHtml(m.body)}</div>
        </div>`).join('') || '<p class="small muted">لا رسائل</p>'}
      </div>`,
    footer: `<a class="btn btn-ghost btn-sm" href="#/chat/${id}"><i class="fa-regular fa-comments"></i> المحادثة</a>
      <button class="btn btn-ghost btn-sm" id="export-case"><i class="fa-solid fa-file-export"></i> تصدير الملف</button>
      <button class="btn btn-ghost btn-sm" id="close-modal">إغلاق</button>`,
    onMount(root, closeFn) {
      root.querySelector('#close-modal').addEventListener('click', closeFn)
      root.querySelector('#assign-btn').addEventListener('click', async () => {
        try {
          await post(`/consultations/${id}/assign`, { lawyerId: Number(root.querySelector('#assign-select').value) })
          toast('تم الإسناد', 'success'); closeFn(); render()
        } catch (e) { toast(e.message, 'error') }
      })
      root.querySelectorAll('[data-status]').forEach((b) => {
        b.addEventListener('click', async () => {
          await post(`/consultations/${id}/status`, { status: b.dataset.status }).catch((e) => toast(e.message, 'error'))
          toast('تم تحديث الحالة', 'success'); closeFn(); render()
        })
      })
      root.querySelector('#confirm-pay')?.addEventListener('click', async () => {
        try {
          const res = await post(`/consultations/${id}/confirm-payment`, {})
          toast(`تم تأكيد الأداء — الوصل ${res.receipt.serial}`, 'success')
          closeFn(); navigate('/receipt/' + res.receipt.id)
        } catch (e) { toast(e.message, 'error') }
      })
      root.querySelector('#export-case').addEventListener('click', async () => {
        try {
          const res = await get(`/admin/consultations/${id}/export`)
          const blob = new Blob([JSON.stringify(res.file, null, 2)], { type: 'application/json' })
          const a = document.createElement('a')
          a.href = URL.createObjectURL(blob)
          a.download = `${c.code}-casefile.json`
          a.click()
          toast('تم تصدير ملف القضية', 'success')
        } catch (e) { toast(e.message, 'error') }
      })
    },
  })
  void close; void row
}

/* ============================ المدفوعات ============================ */

export async function adminPayments() {
  const g = guardStaff()
  if (g) return g
  let data
  try { data = await get('/admin/payments') } catch (e) { return layout(`<div class="page">${errorCard(e.message)}</div>`) }
  const pending = data.payments.filter((p) => p.status === 'pending')

  return layout(`<div class="page">
    ${pageHeader('المدفوعات', 'متابعة الأداءات وتأكيدها')}
    <div class="stat-grid">
      <div class="stat-card gold"><div class="k">مؤكدة</div><div class="v">${money(data.summary.confirmed)} <small>د</small></div></div>
      <div class="stat-card red"><div class="k">معلقة</div><div class="v">${money(data.summary.pending)} <small>د</small></div></div>
      <div class="stat-card blue"><div class="k">عدد العمليات</div><div class="v">${data.summary.count}</div></div>
    </div>

    ${pending.length ? `<div class="alert alert-warn mt-2">
      <i class="fa-solid fa-hourglass-half"></i>
      <div><strong>${pending.length} أداء بانتظار التأكيد.</strong> تأكيد الأداء يصدر وصل الحقوق تلقائياً.</div></div>` : ''}

    <div class="card mt-2"><div class="card-body flush table-wrap">
      <table class="table">
        <thead><tr><th>الاستشارة</th><th>الزبون</th><th>المبلغ</th><th>الطريقة</th><th>المرجع</th><th>الحالة</th><th></th></tr></thead>
        <tbody>
        ${data.payments.length ? data.payments.map((p) => `<tr>
          <td><strong>${escapeHtml(p.consultationCode || '')}</strong><br><span class="tiny muted">${escapeHtml(String(p.subject || '').slice(0, 30))}</span></td>
          <td>${escapeHtml(p.clientName || '')}</td>
          <td><strong>${money(p.amount)}</strong></td>
          <td class="tiny">${({ bank_transfer: 'تحويل', cash: 'نقداً', card: 'بطاقة', mobile: 'هاتف' })[p.method] || p.method}</td>
          <td class="tiny mono">${escapeHtml(p.reference || '—')}</td>
          <td>${statusBadge(p.status)}</td>
          <td>${p.status === 'pending' ? `<button class="btn btn-gold btn-sm" data-confirm="${p.consultationId}">تأكيد</button>` : ''}</td>
        </tr>`).join('') : '<tr><td colspan="7" class="center muted">لا مدفوعات</td></tr>'}
        </tbody>
      </table>
    </div></div>
  </div>`, {
    after() {
      document.querySelectorAll('[data-confirm]').forEach((b) => {
        b.addEventListener('click', async () => {
          if (!await confirmBox('تأكيد الأداء وإصدار وصل الحقوق؟')) return
          try {
            const res = await post(`/consultations/${b.dataset.confirm}/confirm-payment`, {})
            toast(`تم الإصدار: ${res.receipt.serial}`, 'success')
            render()
          } catch (e) { toast(e.message, 'error') }
        })
      })
    },
  })
}

/* ============================ الوصلات ============================ */

export async function adminReceipts() {
  const g = guardStaff()
  if (g) return g
  let list = []
  try { list = (await get('/receipts')).receipts } catch (e) { return layout(`<div class="page">${errorCard(e.message)}</div>`) }

  return layout(`<div class="page">
    ${pageHeader('وصلات الحقوق', `${list.length} وصل صادر`, '<a class="btn btn-ghost btn-sm" href="#/verify"><i class="fa-solid fa-shield-check"></i> بوابة التحقق</a>')}
    <div class="card"><div class="card-body flush">
      ${list.length ? list.map((r) => `<div class="list-item">
        <div class="avatar sm" style="background:var(--gold-100);color:var(--gold-600)"><i class="fa-solid fa-receipt"></i></div>
        <div class="list-item-main"><strong>${escapeHtml(r.serial)}</strong>
          <span>${escapeHtml(r.clientName || '')} · ${escapeHtml(r.consultationCode || '')}</span>
          <span class="tiny muted">كود التحقق: <span class="mono">${escapeHtml(r.verifyCode)}</span></span></div>
        <div class="list-item-side"><strong>${money(r.amount)} د</strong>${statusBadge(r.status)}</div>
        <a class="icon-btn" href="#/receipt/${r.id}" title="عرض"><i class="fa-solid fa-eye"></i></a>
      </div>`).join('') : emptyState('fa-receipt', 'لا وصولات', 'لم يصدر أي وصل بعد.')}
    </div></div>
  </div>`)
}

/* ============================ المستخدمون ============================ */

export async function adminUsers() {
  const g = guardStaff()
  if (g) return g
  let users = []
  try { users = (await get('/admin/users')).users } catch (e) { return layout(`<div class="page">${errorCard(e.message)}</div>`) }

  return layout(`<div class="page">
    ${pageHeader('المستخدمون', `${users.length} حساب`,
      state.user.role === 'admin' ? '<button class="btn btn-primary btn-sm" id="add-user"><i class="fa-solid fa-user-plus"></i> إضافة</button>' : '')}
    <div class="card"><div class="card-body flush">
      ${users.map((u) => `<div class="list-item" data-uid="${u.id}">
        <div class="avatar sm">${escapeHtml(u.name.split(' ').map((x) => x[0]).slice(0, 2).join(''))}</div>
        <div class="list-item-main"><strong>${escapeHtml(u.name)} ${u.active ? '' : '<span class="badge badge-red">معطّل</span>'}</strong>
          <span dir="ltr" style="display:block;text-align:start">${escapeHtml(u.email)}</span>
          <span class="tiny muted">${escapeHtml(u.city || '')}${u.speciality ? ' · ' + escapeHtml(u.speciality) : ''}${u.role === 'client' ? ` · ${u.consultations} استشارة` : ''}</span></div>
        <div class="list-item-side">${statusBadge(u.role)}</div>
      </div>`).join('')}
    </div></div>
  </div>`, {
    after() {
      document.getElementById('add-user')?.addEventListener('click', () => userModal(null))
      document.querySelectorAll('[data-uid]').forEach((el) => {
        el.addEventListener('click', () => {
          if (state.user.role !== 'admin') return
          userModal(users.find((u) => u.id === Number(el.dataset.uid)))
        })
      })
    },
  })
}

function userModal(user) {
  const isNew = !user
  modal({
    title: isNew ? 'إضافة مستخدم' : 'تعديل مستخدم',
    body: `<div class="field"><label class="label">الاسم</label>
        <input class="input" id="u-name" value="${escapeHtml(user?.name || '')}"></div>
      ${isNew ? `<div class="field"><label class="label">البريد</label>
        <input class="input" id="u-email" dir="ltr" value=""></div>` : `<p class="small muted mb-1" dir="ltr">${escapeHtml(user.email)}</p>`}
      <div class="row-2">
        <div class="field"><label class="label">الهاتف</label>
          <input class="input" id="u-phone" dir="ltr" value="${escapeHtml(user?.phone || '')}"></div>
        <div class="field"><label class="label">المدينة</label>
          <input class="input" id="u-city" value="${escapeHtml(user?.city || '')}"></div>
      </div>
      <div class="row-2">
        <div class="field"><label class="label">الدور</label>
          <select class="select" id="u-role">
            ${['client', 'lawyer', 'admin'].map((r) => `<option value="${r}" ${user?.role === r ? 'selected' : ''}>${({ client: 'زبون', lawyer: 'محامي', admin: 'مدير' })[r]}</option>`).join('')}
          </select></div>
        <div class="field"><label class="label">الحالة</label>
          <select class="select" id="u-active">
            <option value="1" ${user?.active ? 'selected' : ''}>نشط</option>
            <option value="0" ${user && !user.active ? 'selected' : ''}>معطّل</option>
          </select></div>
      </div>
      <div class="row-2">
        <div class="field"><label class="label">التخصص</label>
          <input class="input" id="u-spec" value="${escapeHtml(user?.speciality || '')}"></div>
        <div class="field"><label class="label">رقم التسجيل</label>
          <input class="input" id="u-bar" dir="ltr" value="${escapeHtml(user?.bar_number || '')}"></div>
      </div>
      <div class="field"><label class="label">${isNew ? 'كلمة المرور' : 'كلمة مرور جديدة (اختياري)'}</label>
        <input class="input" id="u-pass" type="password" autocomplete="new-password"></div>
      <div id="u-err"></div>`,
    footer: `<button class="btn btn-primary" id="u-save">حفظ</button>
      <button class="btn btn-ghost" onclick="this.closest('.modal-backdrop').querySelector('[data-close]').click()">إلغاء</button>`,
    onMount(root, close) {
      root.querySelector('#u-save').addEventListener('click', async () => {
        const payload = {
          name: root.querySelector('#u-name').value,
          phone: root.querySelector('#u-phone').value,
          city: root.querySelector('#u-city').value,
          role: root.querySelector('#u-role').value,
          active: root.querySelector('#u-active').value === '1',
          speciality: root.querySelector('#u-spec').value,
          barNumber: root.querySelector('#u-bar').value,
        }
        const pass = root.querySelector('#u-pass').value
        if (pass) payload.password = pass
        try {
          if (isNew) {
            payload.email = root.querySelector('#u-email').value
            await post('/admin/users', payload)
          } else {
            await put(`/admin/users/${user.id}`, payload)
          }
          toast('تم الحفظ', 'success'); close(); render()
        } catch (e) {
          root.querySelector('#u-err').innerHTML = `<div class="err-text">${escapeHtml(e.message)}</div>`
        }
      })
    },
  })
}

/* ============================ العرائض (إدارة) ============================ */

export async function adminPetitions() {
  const g = guardStaff()
  if (g) return g
  let list = []
  try { list = (await get('/petitions')).petitions } catch (e) { return layout(`<div class="page">${errorCard(e.message)}</div>`) }
  const pending = list.filter((p) => p.status === 'submitted')

  return layout(`<div class="page">
    ${pageHeader('العرائض', `${pending.length} بانتظار المراجعة`)}
    <div class="card"><div class="card-body flush">
      ${list.length ? list.map((p) => `<div class="list-item" data-pid="${p.id}">
        <div class="avatar sm" style="background:var(--gold-100);color:var(--gold-600)"><i class="fa-solid fa-file-signature"></i></div>
        <div class="list-item-main"><strong>${escapeHtml(p.title)}</strong>
          <span>${escapeHtml(p.code)} · ${escapeHtml(p.clientName || '')} · ${formatDate(p.createdAt)}</span></div>
        <div class="list-item-side">${statusBadge(p.status)}</div>
      </div>`).join('') : emptyState('fa-file', 'لا عرائض', 'لم يقدم أي زبون عريضة بعد.')}
    </div></div>
  </div>`, {
    after() {
      document.querySelectorAll('[data-pid]').forEach((el) => {
        el.addEventListener('click', async () => {
          const p = list.find((x) => x.id === Number(el.dataset.pid))
          if (!p) return
          modal({
            title: `${p.code} — ${p.title}`,
            wide: true,
            body: `<div class="tiny muted mb-1">${escapeHtml(p.clientName || '')} · ${statusBadge(p.status)}</div>
              <pre style="white-space:pre-wrap;font-family:inherit;font-size:13px;line-height:1.9;background:var(--green-50);padding:14px;border-radius:12px;max-height:48dvh;overflow:auto">${escapeHtml(p.body)}</pre>`,
            footer: `<button class="btn btn-primary btn-sm" data-approve>مصادقة</button>
              <button class="btn btn-ghost btn-sm" data-copy>نسخ</button>`,
            onMount(root, close) {
              root.querySelector('[data-approve]').addEventListener('click', async () => {
                await put(`/petitions/${p.id}`, { status: 'approved' }).catch((e) => toast(e.message, 'error'))
                toast('تمت المصادقة', 'success'); close(); render()
              })
              root.querySelector('[data-copy]').addEventListener('click', () => {
                navigator.clipboard?.writeText(p.body).then(() => toast('تم النسخ', 'success'))
              })
            },
          })
        })
      })
    },
  })
}

/* ============================ التوصيل (إدارة) ============================ */

export async function adminDelivery() {
  const g = guardStaff()
  if (g) return g
  let data = { deliveries: [] }
  try { data = await get('/deliveries') } catch (e) { return layout(`<div class="page">${errorCard(e.message)}</div>`) }

  return layout(`<div class="page">
    ${pageHeader('التوصيل', `${data.deliveries.length} طلب`)}
    <div class="card"><div class="card-body flush">
      ${data.deliveries.length ? data.deliveries.map((d) => `<div class="list-item" style="cursor:default">
        <div class="avatar sm" style="background:var(--blue-bg);color:var(--blue)"><i class="fa-solid fa-truck-fast"></i></div>
        <div class="list-item-main"><strong>${escapeHtml(d.code)} — ${escapeHtml(d.clientName || '')}</strong>
          <span>${escapeHtml(d.address)}</span>
          <span class="tiny muted" dir="ltr" style="text-align:start;display:block">${escapeHtml(d.phone)}</span></div>
        <div class="list-item-side">${statusBadge(d.status)}
          <select class="select" style="padding:5px 8px;font-size:11px;width:auto" data-did="${d.id}">
            ${['requested', 'assigned', 'done', 'cancelled'].map((s) => `<option value="${s}" ${d.status === s ? 'selected' : ''}>${({ requested: 'مطلوب', assigned: 'في الطريق', done: 'تم', cancelled: 'ملغى' })[s]}</option>`).join('')}
          </select></div>
      </div>`).join('') : emptyState('fa-truck', 'لا طلبات توصيل', '')}
    </div></div>
  </div>`, {
    after() {
      document.querySelectorAll('[data-did]').forEach((sel) => {
        sel.addEventListener('change', async () => {
          try {
            await post(`/deliveries/${sel.dataset.did}/status`, { status: sel.value })
            toast('تم التحديث', 'success')
          } catch (e) { toast(e.message, 'error') }
        })
      })
    },
  })
}

/* ============================ مكتبة القوانين (إدارة) ============================ */

export async function adminLaws() {
  const g = guardStaff()
  if (g) return g
  let laws = []
  try { laws = (await get('/laws')).laws } catch (e) { return layout(`<div class="page">${errorCard(e.message)}</div>`) }

  return layout(`<div class="page">
    ${pageHeader('مكتبة القوانين', `${laws.length} مادة`, '<button class="btn btn-primary btn-sm" id="add-law"><i class="fa-solid fa-plus"></i> مادة جديدة</button>')}
    <div class="card"><div class="card-body flush">
      ${laws.length ? laws.map((l) => `<div class="list-item" data-lid="${l.id}">
        <div class="avatar sm" style="background:var(--green-100);color:var(--green-700)"><i class="fa-solid fa-gavel"></i></div>
        <div class="list-item-main"><strong>${escapeHtml(l.title)}</strong>
          <span>${escapeHtml(l.reference || '')}</span></div>
        <i class="fa-solid fa-pen tiny muted"></i>
      </div>`).join('') : emptyState('fa-book', 'لا مواد', 'أضف أول مادة قانونية.')}
    </div></div>
  </div>`, {
    after() {
      document.getElementById('add-law').addEventListener('click', () => lawModal(null))
      document.querySelectorAll('[data-lid]').forEach((el) => {
        el.addEventListener('click', async () => {
          try {
            const res = await get(`/laws/${el.dataset.lid}`)
            lawModal(res.law)
          } catch (e) { toast(e.message, 'error') }
        })
      })
    },
  })
}

function lawModal(law) {
  const isNew = !law
  modal({
    title: isNew ? 'مادة جديدة' : 'تعديل مادة',
    wide: true,
    body: `<div class="field"><label class="label">العنوان</label>
        <input class="input" id="l-title" value="${escapeHtml(law?.title || '')}"></div>
      <div class="row-2">
        <div class="field"><label class="label">المرجع</label>
          <input class="input" id="l-ref" value="${escapeHtml(law?.reference || '')}"></div>
        <div class="field"><label class="label">القسم</label>
          <select class="select" id="l-cat">
            <option value="">عام</option>
            ${state.categories.map((c) => `<option value="${c.slug}" ${law?.category_slug === c.slug ? 'selected' : ''}>${escapeHtml(c.name)}</option>`).join('')}
          </select></div>
      </div>
      <div class="field"><label class="label">الملخص</label>
        <input class="input" id="l-sum" value="${escapeHtml(law?.summary || '')}"></div>
      <div class="field"><label class="label">المتن</label>
        <textarea class="textarea" id="l-body" rows="10">${escapeHtml(law?.body || '')}</textarea></div>
      <div class="field"><label class="label">الكلمات المفتاحية (فاصلة)</label>
        <input class="input" id="l-tags" value="${escapeHtml(law?.tags || '')}"></div>
      <div id="l-err"></div>`,
    footer: `<button class="btn btn-primary" id="l-save">حفظ</button>
      ${isNew ? '' : '<button class="btn btn-danger" id="l-del">حذف</button>'}`,
    onMount(root, close) {
      root.querySelector('#l-save').addEventListener('click', async () => {
        const payload = {
          title: root.querySelector('#l-title').value,
          reference: root.querySelector('#l-ref').value,
          categorySlug: root.querySelector('#l-cat').value,
          summary: root.querySelector('#l-sum').value,
          body: root.querySelector('#l-body').value,
          tags: root.querySelector('#l-tags').value,
        }
        try {
          if (isNew) await post('/admin/laws', payload)
          else await put(`/admin/laws/${law.id}`, payload)
          toast('تم الحفظ', 'success'); close(); render()
        } catch (e) { root.querySelector('#l-err').innerHTML = `<div class="err-text">${escapeHtml(e.message)}</div>` }
      })
      root.querySelector('#l-del')?.addEventListener('click', async () => {
        if (!await confirmBox('حذف هذه المادة؟', { danger: true, confirmText: 'حذف' })) return
        await del(`/admin/laws/${law.id}`).catch(() => {})
        toast('تم الحذف', 'success'); close(); render()
      })
    },
  })
}

/* ============================ الإعدادات ============================ */

const SETTING_GROUPS = [
  ['هوية المكتب', [
    ['office_name', 'اسم المكتب', 'text'],
    ['office_short', 'الاسم المختصر', 'text'],
    ['office_tagline', 'الشعار', 'text'],
    ['office_city', 'المدينة', 'text'],
  ]],
  ['التواصل', [
    ['office_phone', 'الهاتف', 'text'],
    ['office_whatsapp', 'واتساب', 'text'],
    ['office_email', 'البريد الإلكتروني', 'text'],
    ['office_address', 'العنوان', 'text'],
    ['office_hours', 'ساعات العمل', 'text'],
  ]],
  ['قانوني', [
    ['office_ice', 'المعرّف المقاولاتي', 'text'],
    ['office_bar', 'هيئة المحاماة', 'text'],
    ['receipt_prefix', 'بادئة رقم الوصل', 'text'],
    ['receipt_footer', 'تذييل الوصل', 'textarea'],
  ]],
  ['البنك', [
    ['office_bank_name', 'البنك', 'text'],
    ['office_bank_account', 'رقم الحساب', 'text'],
    ['office_bank_iban', 'RIB/IBAN', 'text'],
  ]],
  ['الخدمة', [
    ['announcement', 'إعلان الرئيسية', 'textarea'],
    ['default_delivery_fee', 'رسوم التوصيل', 'text'],
    ['free_delivery_from', 'توصيل مجاني بعد', 'text'],
    ['allow_registration', 'فتح التسجيل (1/0)', 'text'],
  ]],
]

export async function adminSettings() {
  const g = guardStaff()
  if (g) return g
  let data
  try { data = await get('/admin/settings') } catch (e) { return layout(`<div class="page">${errorCard(e.message)}</div>`) }
  const s = data.settings

  return {
    html: layout(`<div class="page">
      ${pageHeader('إعدادات المكتب', 'تظهر هذه المعطيات في الواجهة وعلى وصل الحقوق')}
      <form id="settings-form">
        ${SETTING_GROUPS.map(([title, fields]) => `<div class="card mt-2">
          <div class="card-head"><h3>${escapeHtml(title)}</h3></div>
          <div class="card-body">
            ${fields.map(([key, label, type]) => `<div class="field">
              <label class="label" for="s-${key}">${escapeHtml(label)}</label>
              ${type === 'textarea'
                ? `<textarea class="textarea" id="s-${key}" name="${key}" rows="3">${escapeHtml(s[key] || '')}</textarea>`
                : `<input class="input" id="s-${key}" name="${key}" value="${escapeHtml(s[key] || '')}">`}
            </div>`).join('')}
          </div></div>`).join('')}

        <div class="card mt-2"><div class="card-head"><h3>سجل التدقيق</h3></div>
          <div class="card-body"><a class="btn btn-ghost btn-sm" href="#/admin/audit"><i class="fa-solid fa-list-check"></i> عرض السجل</a></div></div>

        <button class="btn btn-primary btn-block mt-2" type="submit"><i class="fa-solid fa-floppy-disk"></i> حفظ الإعدادات</button>
      </form>
    </div>`, {
      after() {
        const form = document.getElementById('settings-form')
        form.addEventListener('submit', async (e) => {
          e.preventDefault()
          const fd = new FormData(form)
          try {
            await put('/admin/settings', Object.fromEntries(fd))
            const fresh = await get('/settings')
            state.settings = fresh.settings
            toast('تم حفظ الإعدادات', 'success')
            render()
          } catch (err) { toast(err.message, 'error') }
        })
      },
    }),
  }
}

/* ============================ سجل التدقيق ============================ */

export async function adminAudit() {
  const g = guardStaff()
  if (g) return g
  let entries = []
  try { entries = (await get('/admin/audit')).entries } catch (e) { return layout(`<div class="page">${errorCard(e.message)}</div>`) }

  return layout(`<div class="page">
    ${pageHeader('سجل التدقيق', `${entries.length} عملية`)}
    <div class="card"><div class="card-body flush table-wrap">
      <table class="table">
        <thead><tr><th>التاريخ</th><th>المستخدم</th><th>العملية</th><th>الكيان</th></tr></thead>
        <tbody>
          ${entries.length ? entries.map((e) => `<tr>
            <td class="tiny">${escapeHtml(e.createdAtLabel || '')}</td>
            <td>${escapeHtml(e.actor_name || '—')}</td>
            <td class="mono tiny">${escapeHtml(e.action)}</td>
            <td class="tiny">${escapeHtml(e.entity || '')} #${escapeHtml(e.entity_id || '')}</td>
          </tr>`).join('') : '<tr><td colspan="4" class="center muted">لا سجلات</td></tr>'}
        </tbody>
      </table>
    </div></div>
  </div>`)
}
