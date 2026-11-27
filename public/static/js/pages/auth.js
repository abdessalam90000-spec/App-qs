/* ==========================================================
   صفحات الضيف: الهبوط، الدخول، التسجيل
   ========================================================== */
import { state, post, navigate, toast, escapeHtml, layout, money } from '../core.js'
import { settingValue } from '../ui.js'

export function landing() {
  const s = state.settings
  return layout(`
  <div class="page">
    <section class="hero" id="hero-section">
      <div style="display:flex;align-items:center;gap:8px;margin-bottom:12px;position:relative">
        <span class="badge badge-gold"><i class="fa-solid fa-shield-halved"></i> منصة معتمدة لدى المكتب</span>
      </div>
      <h2>استشارتك القانونية من المكتب إلى بيتك</h2>
      <p>اطرح سؤالك في القسم العقاري أو المدني أو الجزائي أو الأحوال الشخصية، وتواصل مباشرة مع محامٍ مختص،
      مع إمكانية تحرير العرائض واستخراج وصل حقوق قابل للتحقق.</p>
      <div class="hero-actions">
        <a class="btn btn-gold" href="#/register"><i class="fa-solid fa-user-plus"></i> أنشئ حسابك</a>
        <a class="btn btn-ghost" href="#/login"><i class="fa-solid fa-arrow-right-to-bracket"></i> تسجيل الدخول</a>
      </div>
    </section>

    <div class="stat-grid mt-3">
      ${[
        ['fa-gavel', 'أقسام قانونية', state.categories.length || 6, ''],
        ['fa-clock', 'متوسط الاستجابة', '24', 'ساعة'],
        ['fa-receipt', 'وصل حقوق موثّق', '100', '%'],
        ['fa-lock', 'سرية تامة', 'AES', ''],
      ].map(([ic, k, v, u]) => `<div class="stat-card gold">
        <div class="k"><i class="fa-solid ${ic}" style="color:var(--gold-500);margin-inline-end:4px"></i>${k}</div>
        <div class="v">${v} <small>${u}</small></div></div>`).join('')}
    </div>

    <h3 class="section-title mt-3"><i class="fa-solid fa-layer-group"></i> الأقسام والخدمات</h3>
    <div class="cat-grid">
      ${(state.categories.length ? state.categories : []).map((c) => `
        <a class="cat-card" href="#/new" style="text-decoration:none;color:inherit">
          <div class="ico"><i class="fa-solid ${c.icon || 'fa-scale-balanced'}"></i></div>
          <strong>${escapeHtml(c.name)}</strong>
          <span>${money(c.fee)} درهم — ${escapeHtml(String(c.description || '').slice(0, 46))}</span>
        </a>`).join('')}
    </div>

    <h3 class="section-title"><i class="fa-solid fa-list-check"></i> كيف تعمل المنصة؟</h3>
    <div class="card"><div class="card-body flush">
      ${[
        ['1', 'أنشئ حسابك', 'اسم، بريد إلكتروني، وكلمة مرور. أقل من دقيقة.'],
        ['2', 'اطرح استشارتك', 'اختر القسم، اشرح حالتك، وأرفق الوثائق إن لزم.'],
        ['3', 'تحدث مع المحامي', 'محادثة فورية مع تأكيد وصول ومقروئية كل رسالة.'],
        ['4', 'أدِّ الأتعاب واستلم الوصل', 'وصل حقوق مرقّم مع رمز QR وكود تحقق قابل للنسخ والمشاركة.'],
      ].map(([n, t, d]) => `<div class="list-item" style="cursor:default">
        <div class="avatar" style="background:var(--green-100);color:var(--green-700)">${n}</div>
        <div class="list-item-main"><strong>${t}</strong><span>${escapeHtml(d)}</span></div>
      </div>`).join('')}
    </div></div>

    <h3 class="section-title"><i class="fa-solid fa-star"></i> خدمات المكتب</h3>
    <div class="card"><div class="card-body">
      <div class="list" style="gap:12px">
        ${[
          ['fa-book-open', 'مكتبة القوانين', 'مقتطفات ومواد قانونية مشروحة بشكل مبسّط.', '#/laws'],
          ['fa-file-signature', 'تحرير العرائض', 'قوالب جاهزة للعرائض مع تعديل بياناتك.', '#/petitions'],
          ['fa-truck-fast', 'توصيل الوثائق', 'نجلب ونوصل وثائقك دون تنقل.', '#/delivery'],
          ['fa-receipt', 'وصل الحقوق', 'سند أداء مرقّم وقابل للتحقق.', '#/verify'],
        ].map(([ic, t, d, href]) => `<a href="${href}" class="flex items-center gap-1" style="color:inherit;padding:10px 0;border-bottom:1px solid var(--line)">
          <div class="cat-card" style="padding:9px;border:none;background:var(--green-50);width:38px;height:38px;display:grid;place-items:center;flex:0 0 auto">
            <i class="fa-solid ${ic}" style="color:var(--green-700)"></i></div>
          <div style="flex:1"><strong style="font-size:13.5px;display:block">${t}</strong>
          <span class="tiny muted">${escapeHtml(d)}</span></div>
          <i class="fa-solid fa-chevron-left tiny muted"></i></a>`).join('')}
      </div>
    </div></div>

    <div class="card mt-2"><div class="card-body">
      <div class="flex items-center gap-1 mb-1"><i class="fa-solid fa-building-columns" style="color:var(--gold-500)"></i>
        <strong style="font-size:13.5px">${escapeHtml(s.office_name || 'المكتب')}</strong></div>
      <p class="small muted" style="line-height:1.9">
        ${escapeHtml(s.office_address || '')}<br>
        <i class="fa-solid fa-phone tiny"></i> ${escapeHtml(s.office_phone || '')} &nbsp;
        <i class="fa-regular fa-envelope tiny"></i> ${escapeHtml(s.office_email || '')}<br>
        <i class="fa-regular fa-clock tiny"></i> ${escapeHtml(s.office_hours || '')}
      </p>
    </div></div>

    <p class="tiny muted center mt-3" style="padding-bottom:20px">
      © ${new Date().getFullYear()} ${escapeHtml(s.office_name || '')} — جميع الحقوق محفوظة.
      <br><a href="#/verify" class="tiny">بوابة التحقق من وصل الحقوق</a>
    </p>
  </div>`)
}

function authShell(inner) {
  return layout(`<div class="page" style="max-width:460px">
    <div class="center" style="padding:22px 0 10px">
      <div class="brand-seal" style="margin:0 auto 12px;width:60px;height:60px;font-size:26px">
        <i class="fa-solid fa-scale-balanced"></i></div>
      <h2 style="font-size:20px">${escapeHtml(state.settings.office_short || 'استشارة أونلاين')}</h2>
      <p class="small muted">${escapeHtml(state.settings.office_tagline || '')}</p>
    </div>
    ${inner}
    <p class="tiny muted center mt-3">بالدخول أنت توافق على شروط الاستخدام وسياسة السرية المهنية.</p>
  </div>`, { hideChrome: true })
}

export function login() {
  return {
    html: authShell(`<div class="card"><div class="card-body">
      <h3 style="font-size:16px;margin-bottom:14px">تسجيل الدخول</h3>
      <form id="login-form" novalidate>
        <div class="field">
          <label class="label" for="email">البريد الإلكتروني</label>
          <input class="input" id="email" name="email" type="email" autocomplete="username" required placeholder="name@example.com" dir="ltr">
        </div>
        <div class="field">
          <label class="label" for="password">كلمة المرور</label>
          <input class="input" id="password" name="password" type="password" autocomplete="current-password" required placeholder="••••••••">
        </div>
        <div id="login-err"></div>
        <button class="btn btn-primary btn-block" type="submit"><i class="fa-solid fa-arrow-right-to-bracket"></i> دخول</button>
      </form>
      <div class="divider"></div>
      <p class="small center muted">ليس لديك حساب؟ <a href="#/register">أنشئ حساباً جديداً</a></p>
      <div class="alert alert-info mt-2" style="font-size:11.5px">
        <i class="fa-solid fa-circle-info"></i>
        <div><strong>حسابات تجريبية:</strong><br>
        زبون: <span dir="ltr">client@istishara.ma</span> / <span dir="ltr">Client@2026</span><br>
        محامي: <span dir="ltr">lawyer@istishara.ma</span> / <span dir="ltr">Lawyer@2026</span><br>
        مدير: <span dir="ltr">admin@istishara.ma</span> / <span dir="ltr">Admin@2026</span></div>
      </div>
    </div></div>`, {
      after() {
        const form = document.getElementById('login-form')
        form.addEventListener('submit', async (e) => {
          e.preventDefault()
          const btn = form.querySelector('button[type=submit]')
          const errBox = document.getElementById('login-err')
          errBox.innerHTML = ''
          btn.disabled = true
          btn.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> جارٍ الدخول…'
          try {
            const fd = new FormData(form)
            const res = await post('/auth/login', { email: fd.get('email'), password: fd.get('password') })
            state.user = res.user
            toast(`مرحباً ${res.user.name}`, 'success')
            navigate(res.user.role === 'client' ? '/' : '/admin')
          } catch (err) {
            errBox.innerHTML = `<div class="alert alert-danger" style="font-size:12.5px"><i class="fa-solid fa-circle-exclamation"></i><div>${escapeHtml(err.message)}</div></div>`
            btn.disabled = false
            btn.innerHTML = '<i class="fa-solid fa-arrow-right-to-bracket"></i> دخول'
          }
        })
      },
    }),
  }
}

export function register() {
  if (state.settings.allow_registration === '0') {
    return layout(`<div class="page"><div class="alert alert-warn">
      <i class="fa-solid fa-triangle-exclamation"></i>
      <div>التسجيل متوقف حالياً. يرجى التواصل مع المكتب مباشرة على ${escapeHtml(state.settings.office_phone || '')}.</div>
    </div></div>`, { hideChrome: true })
  }
  return {
    html: authShell(`<div class="card"><div class="card-body">
      <h3 style="font-size:16px;margin-bottom:14px">حساب جديد</h3>
      <form id="reg-form" novalidate>
        <div class="field">
          <label class="label" for="r-name">الاسم الكامل <span class="req">*</span></label>
          <input class="input" id="r-name" name="name" required placeholder="الاسم واللقب" autocomplete="name">
        </div>
        <div class="field">
          <label class="label" for="r-email">البريد الإلكتروني <span class="req">*</span></label>
          <input class="input" id="r-email" name="email" type="email" required placeholder="name@example.com" dir="ltr" autocomplete="email">
        </div>
        <div class="row-2">
          <div class="field">
            <label class="label" for="r-phone">الهاتف</label>
            <input class="input" id="r-phone" name="phone" placeholder="+212 6 00 00 00 00" dir="ltr" autocomplete="tel">
          </div>
          <div class="field">
            <label class="label" for="r-city">المدينة</label>
            <input class="input" id="r-city" name="city" placeholder="الدار البيضاء">
          </div>
        </div>
        <div class="field">
          <label class="label" for="r-pass">كلمة المرور <span class="req">*</span></label>
          <input class="input" id="r-pass" name="password" type="password" required placeholder="6 أحرف على الأقل" autocomplete="new-password">
          <div class="help">تُخزَّن كلمة المرور مشفّرة بـ PBKDF2 ولا يمكن استرجاعها نصاً.</div>
        </div>
        <div id="reg-err"></div>
        <button class="btn btn-primary btn-block" type="submit"><i class="fa-solid fa-user-plus"></i> إنشاء الحساب</button>
      </form>
      <p class="small center muted mt-2">لديك حساب؟ <a href="#/login">تسجيل الدخول</a></p>
    </div></div>`, {
      after() {
        const form = document.getElementById('reg-form')
        form.addEventListener('submit', async (e) => {
          e.preventDefault()
          const btn = form.querySelector('button[type=submit]')
          const errBox = document.getElementById('reg-err')
          errBox.innerHTML = ''
          btn.disabled = true
          btn.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> جارٍ الإنشاء…'
          try {
            const fd = new FormData(form)
            const res = await post('/auth/register', {
              name: fd.get('name'), email: fd.get('email'),
              phone: fd.get('phone'), city: fd.get('city'), password: fd.get('password'),
            })
            state.user = res.user
            toast('تم إنشاء حسابك بنجاح', 'success')
            navigate('/new')
          } catch (err) {
            errBox.innerHTML = `<div class="alert alert-danger" style="font-size:12.5px"><i class="fa-solid fa-circle-exclamation"></i><div>${escapeHtml(err.message)}</div></div>`
            btn.disabled = false
            btn.innerHTML = '<i class="fa-solid fa-user-plus"></i> إنشاء الحساب'
          }
        })
      },
    }),
  }
}
