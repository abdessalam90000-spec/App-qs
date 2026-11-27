/* ==========================================================
   استشارة أونلاين — نقطة الدخول
   ========================================================== */
import { state, route, render, loadContext, mountNav, toast, LS, get, post, refreshNotifications } from './core.js'
import { landing, login, register } from './pages/auth.js'
import { citizenHome, newConsultation, consultations, consultationDetail } from './pages/citizen.js'
import { chatPage, messagesPage } from './pages/chat.js'
import {
  lawsPage, lawDetail, petitionsPage, deliveryPage, profilePage, notificationsPage,
  verifyPage, termsPage,
} from './pages/content.js'
import { receiptsPage, receiptView } from './pages/receipts.js'
import {
  adminHome, adminConsultations, adminPayments, adminUsers, adminPetitions,
  adminDelivery, adminLaws, adminSettings, adminReceipts, adminAudit,
} from './pages/admin.js'

/* ------------------------------ المسارات ------------------------------ */

route('/', () => {
  if (!state.user) return landing()
  return state.user.role === 'client' ? citizenHome() : adminHome()
})
route('/login', () => (state.user ? (window.location.hash = '#/') : login()))
route('/register', () => (state.user ? (window.location.hash = '#/') : register()))

route('/new', newConsultation)
route('/consultations', consultations)
route('/c/:id', consultationDetail)
route('/chat/:id', chatPage)
route('/messages', messagesPage)

route('/laws', lawsPage)
route('/law/:id', lawDetail)
route('/petitions', petitionsPage)
route('/delivery', deliveryPage)
route('/profile', profilePage)
route('/notifications', notificationsPage)
route('/receipts', receiptsPage)

/* وصل: بالمعرّف أو بالاستشارة */
route('/receipt/:key', (ctx) => receiptView({ params: { mode: 'byId', key: ctx.params.key } }))
route('/receipt/cons/:key', (ctx) => receiptView({ params: { mode: 'cons', key: ctx.params.key } }))

route('/verify', () => verifyPage({}))
route('/verify/:code', verifyPage)
route('/terms', termsPage)

/* الإدارة */
route('/admin', adminHome)
route('/admin/consultations', adminConsultations)
route('/admin/payments', adminPayments)
route('/admin/receipts', adminReceipts)
route('/admin/petitions', adminPetitions)
route('/admin/users', adminUsers)
route('/admin/laws', adminLaws)
route('/admin/delivery', adminDelivery)
route('/admin/settings', adminSettings)
route('/admin/audit', adminAudit)

/* ------------------------------ الإقلاع ------------------------------ */

async function boot() {
  mountNav()

  // استرجاع الحالة المؤقتة للعمل دون اتصال
  state.settings = LS.get('settings', {})
  state.categories = LS.get('categories', [])

  if (!navigator.onLine) {
    // وضع بدون اتصال: عرض ما هو مخزّن
    toast('أنت دون اتصال — تُعرض البيانات المخزنة محلياً', 'warn', 4200)
  }

  await loadContext()
  await render()

  document.getElementById('splash')?.classList.add('hide')
  setTimeout(() => document.getElementById('splash')?.remove(), 1200)

  // نبض الإشعارات كل 45 ثانية
  setInterval(() => {
    if (state.user && navigator.onLine) refreshNotifications()
  }, 45000)

  // مزامنة الحالة عند العودة للتطبيق
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && state.user && navigator.onLine) {
      post('/auth/me').catch(() => {})
      refreshNotifications()
    }
  })
}

boot()

/* ------------------------------ PWA ------------------------------ */

let deferredPrompt = null
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault()
  deferredPrompt = e
  window.__installReady = true
  document.querySelectorAll('[data-install]').forEach((b) => { b.style.display = 'inline-flex' })
})
window.installApp = async () => {
  if (!deferredPrompt) {
    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent)
    toast(isIOS
      ? 'على iPhone: اضغط «مشاركة» ثم «إضافة إلى الشاشة الرئيسية»'
      : 'افتح قائمة المتصفح واختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية»', 'info', 5000)
    return
  }
  deferredPrompt.prompt()
  const choice = await deferredPrompt.userChoice
  if (choice.outcome === 'accepted') toast('تم تثبيت التطبيق', 'success')
  deferredPrompt = null
  window.__installReady = false
}
window.addEventListener('appinstalled', () => {
  toast('تم تثبيت التطبيق بنجاح', 'success')
  deferredPrompt = null
})

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/static/sw.js', { scope: '/' })
      .then((reg) => {
        reg.addEventListener('updatefound', () => {
          const w = reg.installing
          if (!w) return
          w.addEventListener('statechange', () => {
            if (w.state === 'installed' && navigator.serviceWorker.controller) {
              toast('تحديث جديد متوفر — أعد فتح التطبيق', 'info', 5000)
            }
          })
        })
      })
      .catch(() => { /* ignore */ })
  })
}
