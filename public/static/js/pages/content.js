/* ==========================================================
   صفحات المحتوى: مكتبة القوانين، العرائض، التوصيل، الملف، الإشعارات، التحقق
   ========================================================== */
import {
  state, layout, get, post, put, del, navigate, toast, escapeHtml, money, formatDate, timeAgo,
  statusBadge, modal, confirmBox, render,
} from '../core.js'
import { pageHeader, emptyState, loadingCard, errorCard, guardUser, settingValue, copyText: _unused } from '../ui.js'

/* ============================ مكتبة القوانين ============================ */

export async function lawsPage({ query }) {
  const q = query?.q || ''
  const cat = query?.category || ''
  let laws = []
  try {
    const res = await get(`/laws?q=${encodeURIComponent(q)}&category=${encodeURIComponent(cat)}`)
    laws = res.laws
  } catch (e) { return layout(`<div class="page">${errorCard(e.message)}</div>`) }

  return {
    html: layout(`<div class="page">
      ${pageHeader('مكتبة القوانين', 'مقتطفات ومواد قانونية مشروحة بطريقة مبسّطة')}
      <form id="law-search" class="flex gap-1 mb-1">
        <input class="input" name="q" value="${escapeHtml(q)}" placeholder="ابحث في المواد القانونية…">
        <button class="btn btn-primary btn-icon" type="submit"><i class="fa-solid fa-magnifying-glass"></i></button>
      </form>
      <div class="chips-scroll">
        <a class="chip ${!cat ? 'active' : ''}" href="#/laws">الكل</a>
        ${state.categories.map((c) => `<a class="chip ${cat === c.slug ? 'active' : ''}" href="#/laws?category=${c.slug}">${escapeHtml(c.name)}</a>`).join('')}
      </div>
      <div class="card"><div class="card-body flush">
        ${laws.length ? laws.map((l) => `<a class="law-item" href="#/law/${l.id}" style="display:block;color:inherit">
          <h4>${escapeHtml(l.title)}</h4>
          <p>${escapeHtml(l.summary || '')}</p>
          ${l.reference ? `<span class="law-ref">${escapeHtml(l.reference)}</span>` : ''}
        </a>`).join('')
        : emptyState('fa-book', 'لا توجد نتائج', 'جرّب كلمة بحث أخرى أو اختر قسماً مختلفاً.')}
      </div></div>
    </div>`),
    after() {
      const f = document.getElementById('law-search')
      f.addEventListener('submit', (e) => {
        e.preventDefault()
        const v = new FormData(f).get('q')
        navigate(`/laws?q=${encodeURIComponent(v)}${cat ? '&category=' + cat : ''}`)
      })
    },
  }
}

export async function lawDetail({ params }) {
  let law = null
  try {
    const res = await get(`/laws/${params.id}`)
    law = res.law
  } catch (e) {
    return layout(`<div class="page">${errorCard(e.message, false)}<a class="btn btn-ghost" href="#/laws">رجوع</a></div>`)
  }
  const cat = state.categories.find((c) => c.slug === law.category_slug)
  return layout(`<div class="page">
    <a class="btn btn-ghost btn-sm mb-2" href="#/laws"><i class="fa-solid fa-arrow-right"></i> المكتبة</a>
    <div class="card"><div class="card-head">
      <div class="avatar sm" style="background:var(--green-100);color:var(--green-700)"><i class="fa-solid fa-gavel"></i></div>
      <div class="grow"><h3 style="font-size:15px">${escapeHtml(law.title)}</h3>
      <div class="tiny muted">${escapeHtml(cat?.name || 'عام')}${law.reference ? ' · ' + escapeHtml(law.reference) : ''}</div></div>
    </div>
    <div class="card-body"><div class="law-body">${escapeHtml(law.body || law.summary || '')}</div>
    ${law.tags ? `<div class="flex gap-1 wrap mt-2">${String(law.tags).split(',').map((t) => `<span class="badge badge-gray">#${escapeHtml(t.trim())}</span>`).join('')}</div>` : ''}
    </div></div>
    <div class="alert alert-warn mt-2">
      <i class="fa-solid fa-circle-info"></i>
      <div class="small">هذه مقتطفات تعليمية وليست استشارة قانونية. لكل حالة خصوصياتها — اطلب استشارة من محامٍ مختص.</div>
    </div>
    <a class="btn btn-primary btn-block" href="#/new"><i class="fa-solid fa-comments"></i> استشر محامياً في هذه المسألة</a>
  </div>`)
}

/* ============================ العرائض ============================ */

export async function petitionsPage() {
  const g = guardUser()
  if (g) return g
  let templates = []
  let mine = []
  try {
    const [t, p] = await Promise.all([get('/petition-templates'), get('/petitions')])
    templates = t.templates
    mine = p.petitions
  } catch (e) { return layout(`<div class="page">${errorCard(e.message)}</div>`) }

  return {
    html: layout(`<div class="page">
      ${pageHeader('العرائض', 'قوالب جاهزة — عدّلها وأرسلها للمراجعة')}
      <div class="section-title"><i class="fa-solid fa-file-circle-plus"></i> قوالب جديدة</div>
      <div class="card"><div class="card-body flush">
        ${templates.map((t) => `<div class="list-item" data-tpl="${t.slug}">
          <div class="avatar sm" style="background:var(--gold-100);color:var(--gold-600)"><i class="fa-solid fa-file-signature"></i></div>
          <div class="list-item-main"><strong>${escapeHtml(t.title)}</strong><span>${escapeHtml(t.description || '')}</span></div>
          <i class="fa-solid fa-chevron-left tiny muted"></i>
        </div>`).join('')}
      </div></div>

      <div class="section-title"><i class="fa-solid fa-folder-open"></i> عرائضي (${mine.length})</div>
      <div class="card"><div class="card-body flush">
        ${mine.length ? mine.map((p) => `<div class="list-item" data-open="${p.id}">
          <div class="avatar sm" style="background:var(--green-100);color:var(--green-700)"><i class="fa-solid fa-file-lines"></i></div>
          <div class="list-item-main"><strong>${escapeHtml(p.title)}</strong>
          <span>${escapeHtml(p.code)} · ${formatDate(p.createdAt)}${p.clientName && state.user.role !== 'client' ? ' · ' + escapeHtml(p.clientName) : ''}</span></div>
          <div class="list-item-side">${statusBadge(p.status)}</div>
        </div>`).join('')
        : emptyState('fa-file', 'لا توجد عرائض', 'اختر قالباً من الأعلى لتبدأ تحرير عريضتك.')}
      </div></div>
    </div>`, {
      after() {
        document.querySelectorAll('[data-tpl]').forEach((el) => {
          el.addEventListener('click', () => openTemplate(templates.find((t) => t.slug === el.dataset.tpl)))
        })
        document.querySelectorAll('[data-open]').forEach((el) => {
          el.addEventListener('click', () => openPetition(Number(el.dataset.open)))
        })
      },
    }),
  }
}

function fillTemplate(body, extra = {}) {
  const u = state.user || {}
  const map = {
    name: u.name || '', phone: u.phone || '', address: u.city ? `مدينة ${u.city}` : '',
    city: u.city || '', email: u.email || '',
    ...extra,
  }
  return String(body).replace(/\{\{(\w+)\}\}/g, (_, k) => map[k] ?? `«${k}»`)
}

function openTemplate(tpl, existing = null) {
  if (!tpl) return
  const body = existing?.body || fillTemplate(tpl.body)
  const { close } = modal({
    title: existing ? 'تحرير العريضة' : tpl.title,
    wide: true,
    body: `<div class="field"><label class="label">عنوان العريضة</label>
        <input class="input" id="p-title" value="${escapeHtml(existing?.title || tpl.title)}" maxlength="160"></div>
      <div class="field"><label class="label">المتن</label>
        <textarea class="textarea" id="p-body" rows="14" style="font-size:13.5px;line-height:1.9">${escapeHtml(body)}</textarea>
        <div class="help">عدّل الحقول بين «...» بمعطياتك. يمكنك النسخ والطباعة بعد الحفظ.</div></div>
      <div id="p-err"></div>`,
    footer: `<button class="btn btn-primary" id="p-save"><i class="fa-solid fa-floppy-disk"></i> حفظ</button>
      <button class="btn btn-gold" id="p-submit"><i class="fa-solid fa-paper-plane"></i> حفظ وإرسال للمراجعة</button>
      <button class="btn btn-ghost" onclick="this.closest('.modal-backdrop').querySelector('[data-close]').click()">إلغاء</button>`,
    onMount(root, closeFn) {
      const save = async (submit) => {
        const title = root.querySelector('#p-title').value.trim()
        const text = root.querySelector('#p-body').value.trim()
        const err = root.querySelector('#p-err')
        if (title.length < 5 || text.length < 40) {
          err.innerHTML = '<div class="err-text">العنوان أو المتن قصير جداً</div>'
          return
        }
        try {
          if (existing) {
            await put(`/petitions/${existing.id}`, { title, body: text, status: submit ? 'submitted' : existing.status })
            toast('تم تحديث العريضة', 'success')
          } else {
            await post('/petitions', { title, body: text, templateSlug: tpl.slug, submit })
            toast(submit ? 'تم إرسال العريضة للمراجعة' : 'تم حفظ العريضة', 'success')
          }
          closeFn()
          render()
        } catch (e) { err.innerHTML = `<div class="err-text">${escapeHtml(e.message)}</div>` }
      }
      root.querySelector('#p-save').addEventListener('click', () => save(false))
      root.querySelector('#p-submit').addEventListener('click', () => save(true))
    },
  })
  return close
}

async function openPetition(id) {
  let p = null
  try {
    const res = await get('/petitions')
    p = res.petitions.find((x) => x.id === id)
  } catch { /* ignore */ }
  if (!p) return toast('تعذر تحميل العريضة', 'error')
  const isStaff = state.user.role !== 'client'
  const tpl = { slug: p.templateSlug, title: p.title, body: p.body }

  if (isStaff) {
    modal({
      title: `مراجعة: ${p.code}`,
      wide: true,
      body: `<div class="mb-1"><strong>${escapeHtml(p.title)}</strong>
        <div class="tiny muted">${escapeHtml(p.clientName || '')} · ${statusBadge(p.status)}</div></div>
        <pre style="white-space:pre-wrap;font-family:inherit;font-size:13.5px;line-height:1.9;background:var(--green-50);padding:14px;border-radius:12px;max-height:44dvh;overflow:auto">${escapeHtml(p.body)}</pre>`,
      footer: `<button class="btn btn-primary btn-sm" data-approve><i class="fa-solid fa-check"></i> مصادقة</button>
        <button class="btn btn-ghost btn-sm" data-copy><i class="fa-solid fa-copy"></i> نسخ</button>`,
      onMount(root, close) {
        root.querySelector('[data-approve]').addEventListener('click', async () => {
          await put(`/petitions/${p.id}`, { status: 'approved' }).catch(() => {})
          toast('تمت المصادقة', 'success'); close(); render()
        })
        root.querySelector('[data-copy]').addEventListener('click', () => {
          navigator.clipboard?.writeText(p.body).then(() => toast('تم النسخ', 'success'))
        })
      },
    })
    return
  }

  // الزبون: تحرير + نسخ
  modal({
    title: 'عريضتي',
    wide: true,
    body: `<div class="field"><label class="label">العنوان</label>
        <input class="input" id="p-title" value="${escapeHtml(p.title)}"></div>
      <div class="field"><label class="label">المتن</label>
        <textarea class="textarea" id="p-body" rows="13" style="font-size:13.5px;line-height:1.9">${escapeHtml(p.body)}</textarea></div>`,
    footer: `<button class="btn btn-primary btn-sm" id="p-save">حفظ</button>
      <button class="btn btn-ghost btn-sm" id="p-copy"><i class="fa-solid fa-copy"></i> نسخ</button>
      <button class="btn btn-ghost btn-sm" id="p-print"><i class="fa-solid fa-print"></i> طباعة</button>
      <button class="btn btn-danger btn-sm" id="p-del"><i class="fa-solid fa-trash"></i></button>`,
    onMount(root, close) {
      root.querySelector('#p-save').addEventListener('click', async () => {
        await put(`/petitions/${p.id}`, { title: root.querySelector('#p-title').value, body: root.querySelector('#p-body').value })
          .then(() => { toast('تم الحفظ', 'success'); close(); render() })
          .catch((e) => toast(e.message, 'error'))
      })
      root.querySelector('#p-copy').addEventListener('click', () => {
        const t = root.querySelector('#p-body')
        t.select(); document.execCommand('copy'); toast('تم النسخ', 'success')
      })
      root.querySelector('#p-print').addEventListener('click', () => {
        const w = window.open('', '_blank')
        w.document.write(`<html dir="rtl"><head><meta charset="utf-8"><title>${escapeHtml(p.title)}</title>
          <style>body{font-family:'Cairo',serif;padding:48px;line-height:2;font-size:15px;white-space:pre-wrap}</style></head>
          <body>${escapeHtml(root.querySelector('#p-body').value)}</body></html>`)
        w.document.close(); w.print()
      })
      root.querySelector('#p-del').addEventListener('click', async () => {
        if (!await confirmBox('سيتم حذف هذه العريضة نهائياً.', { danger: true, confirmText: 'حذف' })) return
        await del(`/petitions/${p.id}`).catch(() => {})
        toast('تم الحذف', 'success'); close(); render()
      })
    },
  })
  void tpl
}

/* ============================ التوصيل ============================ */

export async function deliveryPage() {
  const g = guardUser()
  if (g) return g
  let data = { deliveries: [], fee: 50, freeFrom: 500 }
  try { data = await get('/deliveries') } catch (e) { return layout(`<div class="page">${errorCard(e.message)}</div>`) }

  return {
    html: layout(`<div class="page">
      ${pageHeader('توصيل الوثائق', 'اطلب توصيل أصول وثائقك من/إلى المكتب')}
      <div class="alert alert-info">
        <i class="fa-solid fa-truck-fast"></i>
        <div class="small">رسوم التوصيل داخل المدينة ${money(data.fee)} درهم — <strong>مجاني</strong> للطلبات التي تتجاوز ${money(data.freeFrom)} درهم.
        مواعيد العمل: ${escapeHtml(settingValue('office_hours', ''))}</div>
      </div>
      <div class="card"><div class="card-head"><h3><i class="fa-solid fa-plus" style="color:var(--gold-500)"></i> طلب توصيل جديد</h3></div>
        <div class="card-body">
          <form id="deliv-form">
            <div class="row-2">
              <div class="field"><label class="label">المدينة</label>
                <input class="input" name="city" value="${escapeHtml(state.user.city || '')}" placeholder="الدار البيضاء"></div>
              <div class="field"><label class="label">الهاتف <span class="req">*</span></label>
                <input class="input" name="phone" dir="ltr" value="${escapeHtml(state.user.phone || '')}" placeholder="+212 6 00 00 00 00"></div>
            </div>
            <div class="field"><label class="label">العنوان الكامل <span class="req">*</span></label>
              <input class="input" name="address" placeholder="الشارع، رقم العمارة، الطابق، الشقة"></div>
            <div class="field"><label class="label">الفترة المفضلة</label>
              <input class="input" name="windowAt" placeholder="مثال: غداً بين 10:00 و12:00"></div>
            <div class="field"><label class="label">ملاحظات</label>
              <textarea class="textarea" name="note" rows="2" placeholder="نوع الوثائق، التعليمات…"></textarea></div>
            <div id="deliv-err"></div>
            <button class="btn btn-primary btn-block" type="submit"><i class="fa-solid fa-paper-plane"></i> طلب التوصيل</button>
          </form>
        </div></div>

      <div class="section-title"><i class="fa-solid fa-clock-rotate-left"></i> طلباتي (${data.deliveries.length})</div>
      <div class="card"><div class="card-body flush">
        ${data.deliveries.length ? data.deliveries.map((d) => `<div class="list-item" style="cursor:default">
          <div class="avatar sm" style="background:var(--blue-bg);color:var(--blue)"><i class="fa-solid fa-box"></i></div>
          <div class="list-item-main"><strong>${escapeHtml(d.code)}</strong>
            <span>${escapeHtml(d.address)}</span>
            <span class="tiny muted">${formatDate(d.createdAt, true)}${d.windowAt ? ' · ' + escapeHtml(d.windowAt) : ''}</span></div>
          <div class="list-item-side">${statusBadge(d.status)}</div>
        </div>`).join('')
        : emptyState('fa-box-open', 'لا توجد طلبات توصيل', 'اطلب توصيل وثائقك وستصلك في الموعد المتفق عليه.')}
      </div></div>
    </div>`, {
      after() {
        const form = document.getElementById('deliv-form')
        form.addEventListener('submit', async (e) => {
          e.preventDefault()
          const fd = new FormData(form)
          const err = document.getElementById('deliv-err')
          err.innerHTML = ''
          try {
            await post('/deliveries', Object.fromEntries(fd))
            toast('تم إرسال طلب التوصيل', 'success')
            render()
          } catch (e2) { err.innerHTML = `<div class="err-text">${escapeHtml(e2.message)}</div>` }
        })
      },
    }),
  }
}

/* ============================ الملف الشخصي ============================ */

export async function profilePage() {
  const g = guardUser()
  if (g) return g
  const u = state.user
  const isStaff = u.role !== 'client'
  let stats = { total: 0, active: 0, receipts: 0 }
  try {
    const [c, r] = await Promise.all([get('/consultations'), get('/receipts')])
    stats.total = c.consultations.length
    stats.active = c.consultations.filter((x) => ['new', 'open', 'answered'].includes(x.status)).length
    stats.receipts = r.receipts.length
  } catch { /* ignore */ }

  return {
    html: layout(`<div class="page">
      <div class="card"><div class="card-body center" style="padding:26px 20px">
        <div class="avatar" style="width:72px;height:72px;font-size:26px;margin:0 auto 12px">${escapeHtml(u.name.split(' ').map((x) => x[0]).slice(0, 2).join(''))}</div>
        <h3 style="font-size:18px">${escapeHtml(u.name)}</h3>
        <p class="small muted">${escapeHtml(u.email)}</p>
        <div class="flex gap-1 mt-1" style="justify-content:center">
          ${statusBadge(u.role)}
          ${u.speciality ? `<span class="badge badge-gray">${escapeHtml(u.speciality)}</span>` : ''}
        </div>
      </div></div>

      <div class="stat-grid mt-2">
        <div class="stat-card"><div class="k">${isStaff ? 'ملفات مكلّف بها' : 'استشاراتي'}</div><div class="v">${stats.total}</div></div>
        <div class="stat-card gold"><div class="k">جارية</div><div class="v">${stats.active}</div></div>
        <div class="stat-card blue"><div class="k">وصلات الحقوق</div><div class="v">${stats.receipts}</div></div>
        <div class="stat-card red"><div class="k">العضوية</div><div class="v" style="font-size:14px">${escapeHtml(u.barNumber || 'زبون')}</div></div>
      </div>

      ${isStaff ? `<div class="card mt-2"><div class="card-head"><h3><i class="fa-solid fa-shield-halved" style="color:var(--gold-500)"></i> لوحة الإدارة</h3></div>
        <div class="card-body"><a class="btn btn-gold btn-block" href="#/admin"><i class="fa-solid fa-chart-pie"></i> دخول لوحة الإدارة</a></div></div>` : ''}

      <div class="card mt-2"><div class="card-head"><h3><i class="fa-solid fa-user-pen" style="color:var(--green-500)"></i> تعديل المعطيات</h3></div>
        <div class="card-body">
          <form id="profile-form">
            <div class="field"><label class="label">الاسم الكامل</label>
              <input class="input" name="name" value="${escapeHtml(u.name)}"></div>
            <div class="row-2">
              <div class="field"><label class="label">الهاتف</label>
                <input class="input" name="phone" dir="ltr" value="${escapeHtml(u.phone || '')}"></div>
              <div class="field"><label class="label">المدينة</label>
                <input class="input" name="city" value="${escapeHtml(u.city || '')}"></div>
            </div>
            <div class="divider"></div>
            <div class="tiny muted mb-1">تغيير كلمة المرور (اختياري)</div>
            <div class="row-2">
              <div class="field"><label class="label">كلمة المرور الحالية</label>
                <input class="input" name="currentPassword" type="password" autocomplete="current-password"></div>
              <div class="field"><label class="label">كلمة المرور الجديدة</label>
                <input class="input" name="password" type="password" autocomplete="new-password"></div>
            </div>
            <div id="prof-msg"></div>
            <button class="btn btn-primary btn-block" type="submit"><i class="fa-solid fa-floppy-disk"></i> حفظ التعديلات</button>
          </form>
        </div></div>

      <div class="card mt-2"><div class="card-body flush">
        ${[
          ['fa-receipt', '#/receipts', 'وصلات الحقوق', 'عرض ونسخ وتحميل'],
          ['fa-file-signature', '#/petitions', 'عرائضي', ''],
          ['fa-bell', '#/notifications', 'الإشعارات', ''],
          ['fa-shield-check', '#/verify', 'التحقق من وصل', ''],
        ].map(([ic, href, t, d]) => `<a class="list-item" href="${href}" style="color:inherit">
          <div class="cat-card" style="padding:9px;border:none;background:var(--green-50);width:36px;height:36px;display:grid;place-items:center">
            <i class="fa-solid ${ic}" style="color:var(--green-700);font-size:13px"></i></div>
          <div class="list-item-main"><strong>${t}</strong>${d ? `<span>${d}</span>` : ''}</div>
          <i class="fa-solid fa-chevron-left tiny muted"></i></a>`).join('')}
        <button class="list-item" data-logout style="width:100%;border:none;text-align:start;background:none">
          <div class="cat-card" style="padding:9px;border:none;background:var(--red-bg);width:36px;height:36px;display:grid;place-items:center">
            <i class="fa-solid fa-arrow-right-from-bracket" style="color:var(--red);font-size:13px"></i></div>
          <div class="list-item-main"><strong style="color:var(--red)">تسجيل الخروج</strong></div>
        </button>
      </div></div>

      <div class="card mt-2"><div class="card-body center tiny muted">
        <div>${escapeHtml(settingValue('office_name', ''))}</div>
        <div>${escapeHtml(settingValue('office_address', ''))}</div>
        <div>${escapeHtml(settingValue('office_ice', ''))} · ${escapeHtml(settingValue('office_bar', ''))}</div>
        <div class="mt-1"><a href="#/terms" class="tiny">شروط الخدمة</a> · <a href="#/verify" class="tiny">التحقق</a></div>
      </div></div>
    </div>`, {
      after() {
        const form = document.getElementById('profile-form')
        form.addEventListener('submit', async (e) => {
          e.preventDefault()
          const fd = new FormData(form)
          const payload = Object.fromEntries(fd)
          if (!payload.password) { delete payload.password; delete payload.currentPassword }
          try {
            await put('/auth/me', payload)
            const me = await get('/auth/me')
            state.user = me.user
            toast('تم حفظ التعديلات', 'success')
            render()
          } catch (err) {
            document.getElementById('prof-msg').innerHTML = `<div class="err-text">${escapeHtml(err.message)}</div>`
          }
        })
      },
    }),
  }
}

/* ============================ الإشعارات ============================ */

export async function notificationsPage() {
  const g = guardUser()
  if (g) return g
  let data = { notifications: [], unread: 0 }
  try { data = await get('/notifications') } catch (e) { return layout(`<div class="page">${errorCard(e.message)}</div>`) }

  const icons = {
    consultation: 'fa-briefcase', message: 'fa-comment', payment: 'fa-credit-card',
    success: 'fa-circle-check', delivery: 'fa-truck-fast', petition: 'fa-file-signature', info: 'fa-circle-info',
  }
  return {
    html: layout(`<div class="page">
      ${pageHeader('الإشعارات', data.unread ? `${data.unread} غير مقروء` : 'كل الإشعارات مقروءة',
        data.notifications.length ? '<button class="btn btn-ghost btn-sm" id="read-all"><i class="fa-solid fa-check-double"></i> تعليم الكل كمقروء</button>' : '')}
      <div class="card"><div class="card-body flush">
        ${data.notifications.length ? data.notifications.map((n) => `<a class="list-item" href="${escapeHtml(n.link || '#/')}"
            style="color:inherit;${n.read ? '' : 'background:var(--green-50)'}" data-nid="${n.id}">
          <div class="avatar sm" style="background:${n.read ? '#eef2f1' : 'var(--green-100)'};color:${n.read ? 'var(--muted)' : 'var(--green-700)'}">
            <i class="fa-solid ${icons[n.kind] || 'fa-bell'}"></i></div>
          <div class="list-item-main"><strong>${escapeHtml(n.title)}</strong>
            <span>${escapeHtml(n.body || '')}</span>
            <span class="tiny muted">${timeAgo(n.createdAt)}</span></div>
          ${n.read ? '' : '<span class="badge badge-green" style="width:8px;height:8px;padding:0;border-radius:50%"></span>'}
        </a>`).join('')
        : emptyState('fa-bell-slash', 'لا توجد إشعارات', 'ستجد هنا تحديثات استشاراتك ومدفوعاتك.')}
      </div></div>
    </div>`, {
      after() {
        const readAll = document.getElementById('read-all')
        if (readAll) readAll.addEventListener('click', async () => {
          await post('/notifications/read', {})
          state.notifications.unread = 0
          toast('تم تعليم الكل كمقروء', 'success')
          render()
        })
        document.querySelectorAll('[data-nid]').forEach((el) => {
          el.addEventListener('click', () => post('/notifications/read', { id: Number(el.dataset.nid) }).catch(() => {}))
        })
      },
    }),
  }
}

/* ============================ التحقق من وصل ============================ */

export async function verifyPage({ params }) {
  const code = params?.code || ''
  let result = null
  let error = null
  if (code) {
    try { result = await get(`/verify/${encodeURIComponent(code)}`) } catch (e) { error = e.message }
  }

  const form = `<form id="verify-form" class="flex gap-1">
      <input class="input" name="code" dir="ltr" placeholder="XXXX-XXXX" value="${escapeHtml(code)}"
        style="font-family:'Courier New',monospace;letter-spacing:.12em;text-align:center;text-transform:uppercase;font-weight:700">
      <button class="btn btn-primary btn-icon" type="submit"><i class="fa-solid fa-shield-check"></i></button>
    </form>`

  const outcome = () => {
    if (!code) return ''
    if (error) return `<div class="alert alert-danger mt-2"><i class="fa-solid fa-triangle-exclamation"></i><div>${escapeHtml(error)}</div></div>`
    if (!result) return ''
    if (!result.found) {
      return `<div class="alert alert-danger mt-2"><i class="fa-solid fa-circle-xmark"></i>
        <div><strong>وصل غير موجود</strong><br>${escapeHtml(result.message)}</div></div>`
    }
    if (!result.valid) {
      return `<div class="alert alert-warn mt-2"><i class="fa-solid fa-ban"></i>
        <div><strong>وصل ملغى أو غير صالح</strong><br>الوصل موجود في سجلات المكتب لكنه ملغى أو غير ساري. تواصل مع المكتب للتحقق.</div></div>`
    }
    const r = result.receipt
    return `<div class="alert alert-success mt-2"><i class="fa-solid fa-circle-check"></i>
      <div><strong>وصل صحيح وصادر من المكتب</strong><br>تم التحقق من التوقيع الرقمي ومطابقة السجل.</div></div>
      <div class="receipt mt-2">
        <div class="receipt-head"><h3>وصل حقوق مُتحقَّق منه</h3>
          <p>${escapeHtml(r.office.name)}</p>
          <div class="receipt-serial"><i class="fa-solid fa-hashtag"></i> ${escapeHtml(r.serial)}</div>
        </div>
        <div class="receipt-body">
          <div class="receipt-amount"><div class="lbl">المبلغ المؤدى</div>
            <div class="val">${money(r.amount)} <span style="font-size:14px">درهم</span></div>
            <div class="words">${escapeHtml(r.amountWords)}</div></div>
          <div class="receipt-section">
            <div class="receipt-row"><span class="k">الزبون</span><span class="v">${escapeHtml(r.client.name)}</span></div>
            <div class="receipt-row"><span class="k">مرجع الاستشارة</span><span class="v mono">${escapeHtml(r.consultation.code)}</span></div>
            <div class="receipt-row"><span class="k">القسم</span><span class="v">${escapeHtml(r.consultation.categoryName)}</span></div>
            <div class="receipt-row"><span class="k">تاريخ الإصدار</span><span class="v">${escapeHtml(r.issuedAtLabel)}</span></div>
          </div>
          <div class="receipt-qr">
            <div>${result.qrSvg || ''}</div>
            <div class="qr-text">امسح الرمز للوصول إلى صفحة التحقق الرسمية.
              <br><code>${escapeHtml(r.verifyCode)}</code></div>
          </div>
        </div>
        <div class="receipt-foot">${escapeHtml(r.office.footer || '')}</div>
      </div>`
  }

  return {
    html: layout(`<div class="page" style="max-width:680px">
      <div class="center mb-2">
        <div class="brand-seal" style="margin:0 auto 12px;width:56px;height:56px;font-size:24px"><i class="fa-solid fa-shield-halved"></i></div>
        <h2 style="font-size:20px">بوابة التحقق من وصل الحقوق</h2>
        <p class="small muted">أدخل كود التحقق المطبوع على الوصل للتأكد من صحته ومصدره.</p>
      </div>
      ${form}
      <div id="verify-out">${outcome()}</div>
      <div class="alert alert-info mt-3">
        <i class="fa-solid fa-circle-info"></i>
        <div class="small">لماذا التحقق؟ كل وصل يُوقّع رقمياً بـ HMAC‑SHA256 عند إصداره. أي تعديل على المبلغ أو الرقم يجعل التوقيع غير صالح، فلا يمكن تزوير وصل.</div>
      </div>
    </div>`, {
      after() {
        const f = document.getElementById('verify-form')
        f.addEventListener('submit', (e) => {
          e.preventDefault()
          const v = String(new FormData(f).get('code') || '').trim().toUpperCase()
          if (v) navigate('/verify/' + encodeURIComponent(v))
        })
      },
    }),
  }
}

/* ============================ شروط الخدمة ============================ */

export async function termsPage() {
  return layout(`<div class="page" style="max-width:720px">
    ${pageHeader('شروط الخدمة وسياسة الخصوصية')}
    <div class="card"><div class="card-body" style="line-height:2;font-size:13.5px">
      <h4>1. طبيعة الخدمة</h4>
      <p>المنصة تتيح التواصل مع محامين تابعين للمكتب لتقديم استشارات قانونية. الاستشارة رأي قانوني مبني على المعطيات المقدمة، ولا تُغني عن التمثيل أمام المحاكم إلا باتفاق منفصل.</p>
      <h4>2. الأتعاب والأداء</h4>
      <p>تُحدَّد أتعاب كل استشارة حسب القسم القانوني وتُعرض قبل الإرسال. يُصدر <strong>وصل حقوق</strong> مرقّم بعد تأكيد الأداء، وهو سند أداء قابل للتحقق عبر بوابة التحقق.</p>
      <h4>3. السرية المهنية</h4>
      <p>كل ما يُشارك في المحادثات يخضع لسرية المحاماة. الوصول مقصور على فريق المكتب المكلف بالملف.</p>
      <h4>4. حماية المعطيات</h4>
      <p>تُخزَّن كلمات المرور مشفّرة (PBKDF2‑SHA256) ولا يمكن استرجاعها نصاً. يُحفظ سجل تدقيق للعمليات الحساسة.</p>
      <h4>5. مسؤولية المستخدم</h4>
      <p>يلتزم المستخدم بصحة المعطيات وعدم إرفاق وثائق لا يحق له نشرها. تقديم معطيات كاذبة قد يبطل الاستشارة.</p>
      <h4>6. الإلغاء والاسترجاع</h4>
      <p>قبل الشروع في الاستشارة يمكن طلب الاسترجاع. بعد تقديم الرأي القانوني يصبح الأداء نهائياً، ما لم يقرر المكتب خلاف ذلك.</p>
      <div class="divider"></div>
      <p class="tiny muted">آخر تحديث: ${formatDate(new Date().toISOString())} — ${escapeHtml(settingValue('office_name', ''))}</p>
    </div></div>
    <a class="btn btn-ghost btn-block mt-2" href="#/">رجوع للرئيسية</a>
  </div>`)
}
