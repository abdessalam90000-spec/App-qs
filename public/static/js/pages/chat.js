/* ==========================================================
   المحادثة — تجربة Messenger: بث لحظي، تأكيد وصول، مؤشر كتابة
   ========================================================== */
import { state, get, post, navigate, toast, escapeHtml, timeAgo, statusBadge, modal, formatDate } from '../core.js'
import { emptyState, errorCard, guardUser, fmtSize } from '../ui.js'

/* ------------------------------ حالة المحادثة ------------------------------ */

const chat = {
  consId: null,
  messages: [],
  lastId: 0,
  typing: [],
  partnerOnline: false,
  source: null,
  pollTimer: null,
  typingSentAt: 0,
  pending: [],      // رسائل في انتظار الإرسال
  destroyed: false,
}

const MAX_FILE = 700 * 1024

/* ------------------------------ الصفحة ------------------------------ */

export async function chatPage({ params }) {
  const g = guardUser()
  if (g) return g
  const id = Number(params.id)
  chat.consId = id
  chat.messages = []
  chat.lastId = 0
  chat.pending = []

  let data
  try {
    data = await get(`/consultations/${id}`)
  } catch (e) {
    return `<div class="page">${errorCard(e.message, false)}<a class="btn btn-ghost" href="#/messages">رجوع</a></div>`
  }
  const c = data.consultation
  const partner = data.participants.find((p) => p.id !== state.user.id) || data.participants[0]

  return {
    html: `<div class="chat-shell">
      <header class="chat-head">
        <a class="icon-btn" href="#/messages" aria-label="رجوع"><i class="fa-solid fa-arrow-right"></i></a>
        <div class="avatar" id="partner-avatar">${escapeHtml(
          (partner?.name || 'م').split(' ').map((x) => x[0]).slice(0, 2).join('')
        )}</div>
        <div class="chat-head-main">
          <strong>${escapeHtml(partner?.name || 'فريق المكتب')}</strong>
          <span id="presence-line">${partner?.online ? '<span class="online-dot"></span> متصل الآن' : '<span class="offline-dot"></span> غير متصل'}</span>
        </div>
        <a class="icon-btn" href="#/c/${id}" aria-label="ملف الاستشارة"><i class="fa-solid fa-circle-info"></i></a>
      </header>

      <div class="chat-body" id="chat-body">
        <div class="chat-date"><span>${escapeHtml(c.subject)} · ${escapeHtml(c.code)}</span></div>
        <div id="msg-list"></div>
        <div id="typing-zone"></div>
      </div>

      <form class="chat-compose" id="compose">
        <label class="attach-btn" for="file-input" title="إرفاق ملف">
          <i class="fa-solid fa-paperclip"></i>
          <input type="file" id="file-input" hidden accept="image/*,.pdf,.doc,.docx,.txt">
        </label>
        <textarea class="input" id="compose-input" rows="1" placeholder="اكتب رسالتك…" autocomplete="off"></textarea>
        <button class="send-btn" type="submit" id="send-btn" aria-label="إرسال"><i class="fa-solid fa-paper-plane"></i></button>
      </form>
      <div id="attach-preview"></div>
    </div>`,
    after() {
      mountChat(data, partner)
    },
  }
}

/* ------------------------------ التركيب ------------------------------ */

function mountChat(data, partner) {
  const list = document.getElementById('msg-list')
  const body = document.getElementById('chat-body')
  const input = document.getElementById('compose-input')
  const form = document.getElementById('compose')
  const fileInput = document.getElementById('file-input')

  // استرجاع الرسائل السابقة
  if (data.messages?.length) {
    chat.messages = data.messages.map((m) => ({ ...m, status: m.readAt ? 'read' : m.deliveredAt ? 'delivered' : 'sent' }))
    chat.lastId = chat.messages[chat.messages.length - 1].id
    renderMessages(list, true)
  }

  const scrollBottom = (smooth = true) => {
    requestAnimationFrame(() => {
      body.scrollTo({ top: body.scrollHeight, behavior: smooth ? 'smooth' : 'instant' })
    })
  }
  scrollBottom(false)

  /* ---------- الإرسال ---------- */
  let attachment = null

  fileInput.addEventListener('change', async () => {
    const f = fileInput.files?.[0]
    if (!f) return
    if (f.size > MAX_FILE) {
      toast(`الحد الأقصى للمرفق ${fmtSize(MAX_FILE)}. للملفات الكبيرة استعمل رابطاً خارجياً.`, 'error')
      fileInput.value = ''
      return
    }
    attachment = f
    const preview = document.getElementById('attach-preview')
    preview.innerHTML = `<div class="alert alert-info" style="margin:8px 12px;border-radius:12px">
      <i class="fa-solid fa-paperclip"></i>
      <div style="flex:1;min-width:0"><strong style="font-size:12.5px">${escapeHtml(f.name)}</strong>
        <div class="tiny">${fmtSize(f.size)}</div></div>
      <button type="button" class="icon-btn" style="width:30px;height:30px" id="clear-attach"><i class="fa-solid fa-xmark"></i></button>
    </div>`
    preview.querySelector('#clear-attach').addEventListener('click', () => {
      attachment = null
      fileInput.value = ''
      preview.innerHTML = ''
    })
  })

  const doSend = async (text) => {
    const clientMsgId = 'c' + Date.now() + Math.random().toString(36).slice(2, 7)
    const optimistic = {
      id: clientMsgId,
      body: text || (attachment ? `📎 ${attachment.name}` : ''),
      mine: true,
      kind: attachment ? 'file' : 'text',
      status: 'sending',
      createdAt: new Date().toISOString(),
      timeLabel: 'الآن',
      senderName: state.user.name,
      attachment: attachment ? { name: attachment.name, size: attachment.size, mime: attachment.type } : null,
    }
    chat.messages.push(optimistic)
    renderMessages(list)
    scrollBottom()

    const payload = { body: text, clientMsgId }
    if (attachment) {
      payload.attachmentName = attachment.name
      payload.attachmentMime = attachment.type || 'application/octet-stream'
      payload.attachmentData = await fileToBase64(attachment)
      attachment = null
      document.getElementById('attach-preview').innerHTML = ''
      fileInput.value = ''
    }

    try {
      const res = await post(`/messages/${chat.consId}`, payload)
      const idx = chat.messages.findIndex((m) => m.id === clientMsgId)
      if (idx >= 0) {
        chat.messages[idx] = { ...res.message, status: res.message.deliveredAt ? 'delivered' : 'sent' }
        chat.lastId = Math.max(chat.lastId, res.message.id)
      }
      renderMessages(list)
      scrollBottom()
      await post(`/messages/${chat.consId}/read`).catch(() => {})
    } catch (err) {
      const idx = chat.messages.findIndex((m) => m.id === clientMsgId)
      if (idx >= 0) chat.messages[idx].status = 'failed'
      chat.pending.push(payload)
      renderMessages(list)
      toast('لم تُرسَل الرسالة. اضغط على الرسالة لإعادة المحاولة.', 'error')
    }
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault()
    const text = input.value.trim()
    if (!text && !attachment) return
    input.value = ''
    input.style.height = 'auto'
    await doSend(text)
  })

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      form.requestSubmit()
    }
  })

  let typingTimer = null
  input.addEventListener('input', () => {
    input.style.height = 'auto'
    input.style.height = Math.min(input.scrollHeight, 120) + 'px'
    const now = Date.now()
    if (now - chat.typingSentAt > 3500) {
      chat.typingSentAt = now
      post(`/messages/${chat.consId}/typing`).catch(() => {})
    }
    clearTimeout(typingTimer)
  })

  // إعادة محاولة الرسائل الفاشلة
  list.addEventListener('click', (e) => {
    const bubble = e.target.closest('[data-retry]')
    if (!bubble) return
    const id = bubble.dataset.retry
    const msg = chat.messages.find((m) => String(m.id) === id)
    if (!msg) return
    chat.messages = chat.messages.filter((m) => String(m.id) !== id)
    renderMessages(list)
    doSend(msg.body)
  })

  // المرفقات (عرض)
  list.addEventListener('click', (e) => {
    const link = e.target.closest('[data-attach]')
    if (!link) return
    e.preventDefault()
    window.open(`/api/messages/${chat.consId}/attachment/${link.dataset.attach}`, '_blank', 'noopener')
  })

  /* ---------- البث اللحظي ---------- */
  startStream(list, scrollBottom)

  window.__cleanupView = () => {
    chat.destroyed = true
    if (chat.source) { try { chat.source.close() } catch { /* ignore */ } chat.source = null }
    if (chat.pollTimer) { clearInterval(chat.pollTimer); chat.pollTimer = null }
  }
}

/* ------------------------------ البث ------------------------------ */

function startStream(list, scrollBottom) {
  const connect = () => {
    if (chat.destroyed) return
    if (!window.EventSource) { startPolling(list, scrollBottom); return }
    let es
    try {
      es = new EventSource(`/api/messages/${chat.consId}/stream?since=${chat.lastId}`)
    } catch {
      startPolling(list, scrollBottom)
      return
    }
    chat.source = es
    let opened = false

    es.addEventListener('hello', () => { opened = true })

    es.addEventListener('messages', (ev) => {
      let data
      try { data = JSON.parse(ev.data) } catch { return }
      let added = false
      for (const m of data.messages || []) {
        if (chat.messages.some((x) => x.id === m.id)) continue
        chat.messages.push({ ...m, status: m.readAt ? 'read' : m.deliveredAt ? 'delivered' : 'sent' })
        chat.lastId = Math.max(chat.lastId, m.id)
        added = true
      }
      if (added) {
        renderMessages(list)
        scrollBottom()
        post(`/messages/${chat.consId}/read`).catch(() => {})
      }
    })

    es.addEventListener('typing', (ev) => {
      let data
      try { data = JSON.parse(ev.data) } catch { return }
      chat.typing = data.typing || []
      renderTyping()
    })

    es.onerror = () => {
      try { es.close() } catch { /* ignore */ }
      chat.source = null
      if (!opened) startPolling(list, scrollBottom)
      else setTimeout(connect, 2500)
    }
  }
  connect()
}

function startPolling(list, scrollBottom) {
  if (chat.pollTimer || chat.destroyed) return
  const tick = async () => {
    if (chat.destroyed) return
    try {
      const res = await get(`/messages/${chat.consId}?after=${chat.lastId}&markRead=1`)
      let added = false
      for (const m of res.messages || []) {
        if (chat.messages.some((x) => x.id === m.id)) continue
        chat.messages.push(m)
        chat.lastId = Math.max(chat.lastId, m.id)
        added = true
      }
      chat.typing = res.typing || []
      if (added) { renderMessages(list); scrollBottom() }
      renderTyping()
    } catch { /* ignore */ }
  }
  tick()
  chat.pollTimer = setInterval(tick, 4000)
}

/* ------------------------------ التصيير ------------------------------ */

function renderMessages(list, initial = false) {
  const html = chat.messages.map((m) => bubble(m)).join('')
  list.innerHTML = html
  if (initial) {
    const body = document.getElementById('chat-body')
    if (body) body.scrollTop = body.scrollHeight
  }
}

function bubble(m) {
  const isMine = m.mine
  const ticks = () => {
    if (m.status === 'sending') return '<span class="tick"><i class="fa-regular fa-clock"></i></span>'
    if (m.status === 'failed') return '<span class="tick" style="color:#ffb4ae"><i class="fa-solid fa-triangle-exclamation"></i></span>'
    if (m.status === 'read') return '<span class="tick read"><i class="fa-solid fa-check-double"></i></span>'
    if (m.status === 'delivered') return '<span class="tick"><i class="fa-solid fa-check-double"></i></span>'
    return '<span class="tick"><i class="fa-solid fa-check"></i></span>'
  }
  const attachHtml = m.attachment
    ? `<a class="attach" href="#" data-attach="${m.id}" style="text-decoration:none;color:inherit">
        <i class="fa-solid ${String(m.attachment.mime || '').startsWith('image/') ? 'fa-image' : 'fa-file-lines'}"></i>
        <span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(m.attachment.name)}</span>
        <span class="tiny">${fmtSize(m.attachment.size)}</span></a>`
    : ''
  const isImage = m.attachment && String(m.attachment.mime || '').startsWith('image/')
  const imgHtml = isImage
    ? `<img class="thumb" src="/api/messages/${chat.consId}/attachment/${m.id}" alt="${escapeHtml(m.attachment.name)}" loading="lazy">`
    : ''
  return `<div class="msg-row ${isMine ? 'mine' : ''}">
    <div class="bubble ${m.status === 'sending' ? 'pending' : ''}" ${m.status === 'failed' ? `data-retry="${m.id}" style="cursor:pointer"` : ''}>
      ${!isMine && m.senderName ? `<div class="sender">${escapeHtml(m.senderName)}</div>` : ''}
      ${m.body ? `<div class="text">${escapeHtml(m.body)}</div>` : ''}
      ${imgHtml}${attachHtml}
      <div class="meta">
        <span>${escapeHtml(m.timeLabel || timeAgo(m.createdAt))}</span>
        ${isMine ? ticks() : ''}
      </div>
    </div>
  </div>`
}

function renderTyping() {
  const zone = document.getElementById('typing-zone')
  if (!zone) return
  if (!chat.typing.length) { zone.innerHTML = ''; return }
  const name = chat.typing[0].name
  zone.innerHTML = `<div class="msg-row"><div class="bubble" style="padding:8px 14px">
    <div class="typing-indicator"><span></span><span></span><span></span></div>
    <div class="tiny muted" style="margin-top:2px">${escapeHtml(name)} يكتب…</div>
  </div></div>`
  const body = document.getElementById('chat-body')
  if (body) body.scrollTop = body.scrollHeight
}

/* ------------------------------ أدوات ------------------------------ */

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = reject
    reader.readAsDataURL(file)
  })
}

/* ============================ قائمة المحادثات ============================ */

export async function messagesPage() {
  const g = guardUser()
  if (g) return g
  let list = []
  try {
    const res = await get('/consultations')
    list = res.consultations.filter((c) => c.status !== 'cancelled')
  } catch (e) {
    return `<div class="page">${errorCard(e.message)}</div>`
  }
  const { layout } = await import('../core.js')
  return layout(`<div class="page">
    <div class="flex between items-center mb-2">
      <h2 style="font-size:19px">المحادثات</h2>
      <a class="btn btn-primary btn-sm" href="#/new"><i class="fa-solid fa-plus"></i> جديدة</a>
    </div>
    <div class="card"><div class="card-body flush">
      ${list.length ? list.map((c) => `<a class="list-item" href="#/chat/${c.id}" style="color:inherit">
        <div class="avatar" style="background:var(--green-100);color:var(--green-700)">
          <i class="fa-solid ${c.category?.icon || 'fa-comments'}"></i></div>
        <div class="list-item-main">
          <strong>${escapeHtml(c.lawyer?.name || c.subject)}</strong>
          <span>${escapeHtml(c.subject)}</span>
        </div>
        <div class="list-item-side">
          <span class="time">${timeAgo(c.lastMessageAt || c.createdAt)}</span>
          ${c.unread ? `<span class="badge badge-red">${c.unread}</span>` : statusBadge(c.status)}
        </div>
      </a>`).join('')
      : emptyState('fa-comments', 'لا توجد محادثات', 'ابدأ استشارة لتفتح محادثة مع محامٍ مختص.',
          '<a class="btn btn-primary btn-sm" href="#/new">استشارة جديدة</a>')}
    </div></div>
  </div>`)
}
