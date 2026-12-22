<script setup>
// <wc-ghost>: the site-wide GHOST console.
//   placement 'hero'   inline in the page (homepage console panel), conversation always visible
//   placement 'docked' fixed to the right edge: a slim tab (closed), the side panel ('full')
//                      or a compact console that leaves the page usable during tours ('dock')
// A hero scrolls into 'docked' when it leaves the viewport and back when it returns.
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import GhostMessage from './GhostMessage.ce.vue'
import GIcon from './GIcon.ce.vue'
import { currentHost, state as hub } from '../api.js'
import { clearSession, readResume, readSession, takeResume, writeResume, writeSession } from '../lib/session.js'

const props = defineProps({
  mode: { type: String, default: 'tab' }, // 'hero' | 'tab'
  indexUrl: { type: String, default: '/ghost-index.json' },
  pgpUrl: { type: String, default: '/tools/pgp/' },
  pageUrl: { type: String, default: '' },
  pageTitle: { type: String, default: '' },
  pageSection: { type: String, default: '' }
})

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
const VIEW_LABELS = { encrypt: 'Encrypt', decrypt: 'Decrypt', sign: 'Sign', verify: 'Verify', hide: 'Hide', keyring: 'Keyring', generate: 'New key', transparency: 'Transparency' }
// Actions that open a modal dialog in the host: the dialog takes focus, so GHOST must not grab it back.
const DIALOG_ACTIONS = new Set(['import', 'route-armor', 'delete'])
const t = (text) => ({ type: 'text', text })

// ---------- engine (lazy chunk) ----------
const engine = ref(null)
let engineLoading = null
let assistant = null
let pageDoc = null // the open article as passages, when the page has one
const loadEngine = () =>
  (engineLoading ||= import('../lib/engine.entry.js').then(async (mod) => {
    assistant = mod.createAssistant()
    try {
      const data = await fetchIndex(props.indexUrl)
      if (data) mod.registerPack(mod.createSitePack(data))
    } catch (error) {
      console.warn('[ghost] site index unavailable:', error.message)
    }
    // the article on this page, read into passages (after the site pack: its exact patterns go first)
    const article = props.mode !== 'hero' && document.querySelector('article.content')
    if (article) {
      try {
        const parsed = mod.parsePage(article, { title: page.title })
        if (parsed.units.length >= 3) {
          pageDoc = parsed
          mod.registerPack(mod.createPagePack(parsed))
          pageRead.value = true
        }
      } catch (error) {
        console.warn('[ghost] could not read this page:', error.message)
      }
    }
    engine.value = mod
    return mod
  }))

async function fetchIndex(url) {
  const cached = sessionStorage.getItem('ghost.index')
  if (cached) {
    try {
      const parsed = JSON.parse(cached)
      if (parsed.url === url) return parsed.data
    } catch {}
  }
  const response = await fetch(url, { credentials: 'omit' })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  const data = await response.json()
  try {
    sessionStorage.setItem('ghost.index', JSON.stringify({ url, data }))
  } catch {}
  return data
}

// ---------- host (tool on this page, e.g. the PGP keyring) ----------
const host = computed(() => {
  hub.version // eslint-disable-line no-unused-expressions
  return currentHost()
})
const hostContext = () => {
  try {
    return host.value?.context?.() || {}
  } catch {
    return {}
  }
}
const hostView = () => hostContext().view || ''
const warnings = computed(() => {
  hub.version // eslint-disable-line no-unused-expressions
  return host.value ? Number(hostContext().warnings) || 0 : 0
})
const page = { url: props.pageUrl || location.pathname, title: props.pageTitle || document.title, section: props.pageSection }
const context = () => ({
  ...hostContext(),
  host: host.value?.id || null,
  page,
  toolUrls: { pgp: props.pgpUrl }
})

// ---------- placement & panel ----------
const placement = ref(props.mode === 'hero' ? 'hero' : 'docked')
const panel = ref('closed') // docked only: 'closed' | 'full' | 'dock'
const heroBox = ref(null)
const rootEl = ref(null)
const isHero = computed(() => placement.value === 'hero')
// set when scrolling docks the hero: the tab slides in on its own instead of through a view transition
const slideIn = ref(false)

/** Runs a state change inside a view transition when available; resolves once the DOM is updated. */
const transition = async (fn) => {
  if (document.startViewTransition && !reducedMotion()) {
    await document.startViewTransition(fn).updateCallbackDone.catch(() => {})
  } else fn()
  await nextTick()
}

// A hero lives inside the page (homepage console panel). Docked UI is position: fixed, which an
// ancestor's clip-path or stacking context would clip, so while docked the <wc-ghost> element itself
// moves to <body>; an anchor keeps the hero's place (and height) in the page. The move is synchronous,
// so the custom element keeps its Vue instance and the conversation.
const hostEl = () => rootEl.value?.getRootNode?.()?.host
let anchor = null
let anchorVisible = true

function setPlacement(value) {
  if (value === placement.value) return
  const el = hostEl()
  if (anchor && el) {
    if (value === 'docked') {
      anchor.style.minHeight = `${heroBox.value?.offsetHeight || anchor.offsetHeight}px`
      anchor.setAttribute('data-docked', '')
      el.setAttribute('docked', '')
      document.body.appendChild(el)
    } else {
      anchor.style.minHeight = ''
      anchor.removeAttribute('data-docked')
      el.removeAttribute('docked')
      anchor.appendChild(el)
    }
  }
  placement.value = value
}

let observer = null
const observeHero = () => {
  const el = hostEl()
  if (!el || !('IntersectionObserver' in window)) return
  anchor = document.createElement('div')
  anchor.className = 'ghost-anchor'
  anchor.title = 'Bring GHOST back here'
  anchor.addEventListener('click', () => placement.value === 'docked' && open())
  el.before(anchor)
  anchor.appendChild(el)
  observer = new IntersectionObserver(
    // No view transition here: it freezes snapshots of the page while the user is still scrolling,
    // so the hero would linger on screen for the length of the morph. Swap at once instead.
    ([entry]) => {
      anchorVisible = entry.isIntersecting && entry.intersectionRatio >= 0.35
      if (anchorVisible && placement.value === 'docked' && panel.value === 'closed' && !tour.value) {
        slideIn.value = false
        setPlacement('hero')
      } else if (!anchorVisible && placement.value === 'hero') {
        slideIn.value = !reducedMotion()
        setPlacement('docked')
      }
    },
    { threshold: [0, 0.35, 0.6] }
  )
  observer.observe(anchor)
}

const open = async () => {
  slideIn.value = false
  if (isHero.value) return focusPrompt()
  await transition(() => (panel.value = 'full'))
  await ensureGreeting()
  scrollDown()
  focusPrompt()
}

const close = () => {
  endTour(false, true)
  spotToken++
  spotOff()
  transition(() => {
    panel.value = 'closed'
    // closing while the hero's place is on screen: go back there
    if (anchor && anchorVisible) setPlacement('hero')
  })
  if (!isHero.value) nextTick(() => tabEl.value?.focus({ preventScroll: true }))
  else focusPrompt()
}

const toggle = () => (!isHero.value && panel.value === 'full' ? close() : panel.value === 'dock' ? expand() : open())

const expand = () => {
  if (tour.value) tour.value.paused = true // reading the full chat pauses a tour, Resume brings it back
  spotToken++
  spotOff()
  if (isHero.value) setPlacement('docked')
  panel.value = 'full'
  scrollDown()
  focusPrompt()
}

/** Tours and highlights need the page visible: hero and full panel step aside into the compact dock. */
const toDock = () => {
  if (isHero.value) setPlacement('docked')
  panel.value = 'dock'
}

const tabEl = ref(null)

// ---------- transcript ----------
const saved = readSession()
const messages = ref(saved.messages || [])
let dialogue = saved.dialogue || {}
const history = saved.history || []
let historyIndex = -1
let messageId = messages.value.reduce((max, message) => Math.max(max, message.id || 0), 0)
const draft = ref('')
const scroller = ref(null)
const input = ref(null)
const lastGhost = computed(() => [...messages.value].reverse().find((message) => message.role === 'ghost') || null)

const persist = () => writeSession({ messages: messages.value.slice(-40), dialogue, history: history.slice(-50) })
watch(messages, persist)

const focusPrompt = async () => {
  await nextTick()
  input.value?.focus({ preventScroll: true })
}

const scrollDown = async () => {
  await nextTick()
  if (scroller.value) scroller.value.scrollTop = scroller.value.scrollHeight
}

const pushGhost = (response) => {
  const { state, source, run, ...shown } = response
  messages.value = [...messages.value.slice(-80), { id: ++messageId, role: 'ghost', ...shown }]
  scrollDown()
}

const pushUser = (text) => {
  messages.value = [...messages.value, { id: ++messageId, role: 'user', text }]
}

async function ensureGreeting() {
  const mod = await loadEngine()
  if (!messages.value.length) pushGhost(mod.greeting(context()))
}

const thinking = ref(false)
const ask = async (raw) => {
  const text = String(raw || '').trim()
  if (!text) return
  if (!assistant) {
    thinking.value = true
    await loadEngine()
    thinking.value = false
  }
  const response = assistant.respond(text, context(), dialogue)
  dialogue = response.state || dialogue
  if (tour.value) {
    // A question pauses the tour (the highlight stays: it's probably what the question is about).
    // An answer that moves the page somewhere else ends it.
    if (response.run && response.run.type !== 'clear') endTour(false, true)
    else tour.value.paused = true
  }
  // Armored input is never stored in the transcript, history or session.
  pushUser(response.redact || (text.length > 300 ? `${text.slice(0, 300)}…` : text))
  if (!response.redact) {
    history.push(text)
    if (history.length > 50) history.shift()
  }
  historyIndex = -1
  if (response.blocks.length || response.actions.length || response.suggestions?.length) pushGhost(response)
  else persist()
  if (response.run) handle(response.run)
  else focusPrompt()
}

const submit = () => {
  const text = draft.value
  draft.value = ''
  if (tour.value && (panel.value === 'dock' || tour.value.paused)) {
    const word = text.trim().toLowerCase()
    if (tour.value.paused && (!word || /^(resume|continue|tour|ok|go)$/.test(word))) return resumeTour()
    if (!word || /^(n|next|ok|go|continue)$/.test(word)) return nextStep()
    if (/^(b|back|prev|previous)$/.test(word)) return prevStep()
    if (/^(q|end|stop|exit|quit|done)$/.test(word)) return endTour(false)
  }
  ask(text)
}

// ---------- actions ----------
const goto = (url, resume = null) => {
  if (resume?.text) writeResume(resume)
  location.assign(url)
}

/** On a page without the tool: carry the request over to the tool's page and finish it there. */
const handoffText = (action) => {
  const args = action.args || {}
  switch (action.type) {
    case 'tour': return `tour ${args.id}`
    case 'highlight': return `where ${args.target}`
    case 'navigate': return args.view ? `go ${args.view}` : ''
    case 'import': return args.keyserver && args.text ? `search ${args.text}` : 'import'
    default: return ''
  }
}

const handoff = (action) => {
  if (action.type === 'route-armor') {
    pushGhost({ blocks: [t('Open the PGP tool and paste it there: I never carry armored text between pages.')], actions: [{ label: 'Open the PGP tool', icon: 'open_in_new', type: 'goto', args: { url: props.pgpUrl } }], primary: 0 })
    return
  }
  const text = handoffText(action)
  pushGhost({ blocks: [t('→ PGP tool' + (text ? `, then "${text}"` : ''))], actions: [] })
  goto(props.pgpUrl, text ? { text, host: 'pgp' } : null)
}

/** Runs an action descriptor: local ones here, the rest in the host tool. */
const handle = (action) => {
  const args = action.args || {}
  // buttons in an answer given during a (paused) tour take over from it
  if (tour.value && action.type !== 'say') endTour(false, true)
  switch (action.type) {
    case 'say':
      return ask(args.text)
    case 'goto':
      return goto(args.url, args.resume ? { text: args.resume, host: args.host || 'pgp' } : null)
    case 'clear':
      endTour(false, true)
      messages.value = []
      dialogue = {}
      pushGhost(engine.value.greeting(context()))
      return focusPrompt()
    case 'forget':
      endTour(false, true)
      messages.value = []
      dialogue = {}
      history.length = 0
      clearSession()
      pushGhost({ blocks: [t('Forgotten. Nothing of this conversation is left in the tab.')], actions: [] })
      return focusPrompt()
    case 'reveal':
      return revealUnit(args.unit)
    case 'copy-text':
      return copyText(args.text)
  }
  if (!host.value) return handoff(action)
  switch (action.type) {
    case 'tour':
      return startTour(args.id)
    case 'highlight':
      return highlight(args.target)
    case 'navigate':
      host.value.run(action)
      toDock()
      pushGhost({ blocks: [t(`→ ${VIEW_LABELS[args.view] || args.view}`)], actions: [], suggestions: [`show me around ${args.view === 'generate' ? 'basics' : args.view}`] })
      spotlightSelector({ sel: '.cp-view-title', label: VIEW_LABELS[args.view] || args.view }, { duration: 1800 })
      return focusPrompt()
    default:
      host.value.run(action)
      if (DIALOG_ACTIONS.has(action.type)) {
        if (action.type !== 'delete') toDock()
        return
      }
      return focusPrompt()
  }
}

const go = (url) => {
  const unit = /^#unit-(\d+)$/.exec(url)
  if (unit) return revealUnit(Number(unit[1]))
  goto(url)
}

/** Spotlights a passage of the article this answer came from. */
const revealUnit = (i) => {
  const el = pageDoc?.units[i]?.el
  if (!el?.isConnected) return pushGhost({ blocks: [t('That passage is not on this page any more.')], actions: [] })
  spotToken++
  toDock()
  spotOn(el, { label: 'from this page' }, 3200)
  focusPrompt()
}

const copyText = async (text) => {
  try {
    await navigator.clipboard.writeText(String(text || ''))
    pushGhost({ blocks: [t('Copied.')], actions: [] })
  } catch {
    pushGhost({ blocks: [t('The browser refused the clipboard: select the text and copy it by hand.')], actions: [] })
  }
  focusPrompt()
}

// ---------- spotlight (blinking ring around a part of the host tool) ----------
const spot = reactive({ active: false, label: '', top: 0, left: 0, width: 0, height: 0 })
let spotEl = null
let spotSpec = null
let spotFrame = 0
let spotTimer = 0
let spotToken = 0

const visible = (el) => {
  const rect = el.getBoundingClientRect()
  return rect.width > 0 && rect.height > 0
}

function locate(spec) {
  const root = host.value?.root?.()
  if (!root) return null
  const scope = spec.scope === 'root' ? root : root.querySelector('.cp-main') || root
  for (const node of scope.querySelectorAll(spec.sel)) {
    const text = (node.textContent || '').trim().toLowerCase()
    if (spec.text && text !== spec.text.toLowerCase()) continue
    if (spec.textIncludes && !text.includes(spec.textIncludes.toLowerCase())) continue
    if (spec.textStarts && !text.startsWith(spec.textStarts.toLowerCase())) continue
    const el = spec.closest ? node.closest(spec.closest) : node
    if (el && visible(el)) return el
  }
  return null
}

// Host views switch through KeepAlive, so the element may show up a few frames after navigating.
const waitFor = (spec, timeout = 1200) =>
  new Promise((resolve) => {
    const start = performance.now()
    const tick = () => {
      const el = spec.view && hostView() !== spec.view ? null : locate(spec)
      if (el || performance.now() - start > timeout) resolve(el)
      else requestAnimationFrame(tick)
    }
    tick()
  })

const trackSpot = () => {
  if (spotEl && !spotEl.isConnected && spotSpec?.sel) spotEl = locate(spotSpec)
  if (!spotEl || !spotEl.isConnected) return spotOff()
  const rect = spotEl.getBoundingClientRect()
  const pad = 6
  spot.top = rect.top - pad
  spot.left = rect.left - pad
  spot.width = rect.width + pad * 2
  spot.height = rect.height + pad * 2
  spotFrame = requestAnimationFrame(trackSpot)
}

function spotOn(el, spec, duration = 0) {
  spotOff()
  spotEl = el
  spotSpec = spec
  spot.label = spec.label
  spot.active = true
  el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' })
  // A page that is still settling (late focus, re-rendered views) can cancel that scroll: look again.
  // Follow spotEl, not el: trackSpot() swaps in the new node when the view re-renders.
  const token = spotToken
  for (const delay of [700, 1500]) {
    setTimeout(() => {
      if (token !== spotToken || !spotEl) return
      const rect = spotEl.getBoundingClientRect()
      if (rect.bottom < 0 || rect.top > window.innerHeight) spotEl.scrollIntoView({ block: 'center', inline: 'nearest' })
    }, delay)
  }
  trackSpot()
  if (duration) spotTimer = setTimeout(spotOff, duration)
}

function spotOff() {
  cancelAnimationFrame(spotFrame)
  clearTimeout(spotTimer)
  spotEl = null
  spotSpec = null
  spot.active = false
}

async function spotlightSelector(spec, { duration = 0 } = {}) {
  const token = ++spotToken
  const el = await waitFor(spec)
  if (token !== spotToken) return null
  if (el) spotOn(el, spec, duration)
  return el
}

/** Navigate if needed, then blink the target. Returns the note to show when it's not on screen. */
async function showTarget(id, { duration = 0 } = {}) {
  const target = engine.value.TARGETS[id]
  if (!target) return 'Unknown place.'
  if (target.view && hostView() !== target.view) host.value.run({ type: 'navigate', args: { view: target.view } })
  toDock()
  const el = await spotlightSelector(target, { duration })
  if (el) return ''
  if (target.view) spotlightSelector({ sel: '.cp-view-title', label: VIEW_LABELS[target.view] }, { duration: duration || 0 })
  return target.optional || `${target.label} is not visible right now.`
}

async function highlight(id) {
  const target = engine.value.TARGETS[id]
  const note = await showTarget(id, { duration: 6000 })
  pushGhost({
    blocks: [t(note ? `${target?.label || id}: ${note}` : `Here: ${target.label}${target.view ? ` (${VIEW_LABELS[target.view]})` : ''}.`)],
    actions: [],
    suggestions: []
  })
  focusPrompt()
}

// ---------- tours ----------
const tour = ref(null) // { id, index, note, paused }
const tourInfo = computed(() => (tour.value && engine.value ? engine.value.TOUR_BY_ID[tour.value.id] : null))
const tourStep = computed(() => (tourInfo.value ? tourInfo.value.steps[tour.value.index] : null))

async function showStep() {
  const current = tour.value
  if (!current) return
  current.note = ''
  current.paused = false
  const note = await showTarget(tourStep.value.target)
  if (tour.value === current) current.note = note
  focusPrompt()
}

function startTour(id) {
  if (!engine.value?.TOUR_BY_ID[id]) return
  tour.value = reactive({ id, index: 0, note: '', paused: false })
  toDock()
  showStep()
}

function resumeTour() {
  if (!tour.value) return
  toDock()
  showStep()
}

function nextStep() {
  if (!tour.value) return
  if (tour.value.index + 1 >= tourInfo.value.steps.length) return endTour(true)
  tour.value.index++
  showStep()
}

function prevStep() {
  if (!tour.value || tour.value.index === 0) return focusPrompt()
  tour.value.index--
  showStep()
}

function endTour(done, silent = false) {
  if (!tour.value) return
  const finished = tour.value.id
  tour.value = null
  spotToken++
  spotOff()
  if (silent) return
  pushGhost({
    blocks: [t(done ? 'Tour complete. Ask me anything, or pick another tour.' : 'Tour stopped.')],
    actions: engine.value.TOURS.filter((item) => item.id !== finished).slice(0, 4).map((item) => ({ label: item.title, icon: 'tour', type: 'tour', args: { id: item.id } })),
    suggestions: []
  })
  focusPrompt()
}

// ---------- dock placement: never cover the highlighted element ----------
const DOCK_CORNERS = ['br', 'bl', 'tr', 'tl']
const dockCorner = computed(() => {
  if (!spot.active) return 'br'
  const vw = window.innerWidth
  const vh = window.innerHeight
  const w = Math.min(380, vw - 24) + 16
  const h = Math.min(340, vh * 0.6) + 16
  const overlap = (corner) => {
    const left = corner[1] === 'l' ? 0 : vw - w
    const top = corner[0] === 't' ? 0 : vh - h
    const x = Math.max(0, Math.min(left + w, spot.left + spot.width) - Math.max(left, spot.left))
    const y = Math.max(0, Math.min(top + h, spot.top + spot.height) - Math.max(top, spot.top))
    return x * y
  }
  return DOCK_CORNERS.reduce((best, corner) => (overlap(corner) < overlap(best) ? corner : best), 'br')
})

const spotStyle = computed(() => ({ top: `${spot.top}px`, left: `${spot.left}px`, width: `${spot.width}px`, height: `${spot.height}px` }))

// ---------- prompt keys: history and completion ----------
const completionPool = () => {
  const mod = engine.value
  if (!mod) return []
  const entries = hostContext().entries || []
  return [
    ...mod.ALL_VERBS,
    ...mod.activePacks().flatMap((pack) => pack.completions?.() || []),
    ...entries.flatMap((entry) => [entry.email, `0x${entry.id}`].filter(Boolean)),
    ...mod.TOURS.map((item) => item.id),
    'encrypt', 'decrypt', 'sign', 'verify', 'keyring', 'new', 'mine', 'contacts', 'all'
  ]
}

const complete = () => {
  const value = draft.value
  const match = /(\S*)$/.exec(value)
  const partial = match[1].toLowerCase()
  if (!partial || !engine.value) return
  const isFirst = value.trim() === match[1]
  const pool = isFirst ? [...engine.value.ALL_VERBS, ...engine.value.activePacks().flatMap((pack) => pack.completions?.() || [])] : completionPool()
  const hits = [...new Set(pool.filter((word) => word.toLowerCase().startsWith(partial)))]
  if (hits.length === 1) draft.value = value.slice(0, value.length - partial.length) + hits[0] + ' '
  else if (hits.length > 1) {
    let prefix = hits[0]
    for (const hit of hits) while (!hit.toLowerCase().startsWith(prefix.toLowerCase())) prefix = prefix.slice(0, -1)
    if (prefix.length > partial.length) draft.value = value.slice(0, value.length - partial.length) + prefix
    else pushGhost({ blocks: [t(hits.slice(0, 12).join('  '))], actions: [] })
  }
}

const onKeydown = (event) => {
  if (event.key === 'Enter' && !event.isComposing) {
    event.preventDefault()
    return submit()
  }
  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    if (tour.value) return endTour(false)
    if (!isHero.value) return close()
    return input.value?.blur()
  }
  if (tour.value && !draft.value && (event.key === 'ArrowRight' || event.key === 'ArrowLeft')) {
    event.preventDefault()
    return event.key === 'ArrowRight' ? nextStep() : prevStep()
  }
  if (event.key === 'Tab' && draft.value) {
    event.preventDefault()
    complete()
  } else if (event.key === 'ArrowUp' && history.length) {
    event.preventDefault()
    historyIndex = historyIndex < 0 ? history.length - 1 : Math.max(0, historyIndex - 1)
    draft.value = history[historyIndex]
  } else if (event.key === 'ArrowDown' && historyIndex >= 0) {
    event.preventDefault()
    historyIndex = historyIndex + 1 >= history.length ? -1 : historyIndex + 1
    draft.value = historyIndex < 0 ? '' : history[historyIndex]
  }
}

// Ctrl/Cmd+K anywhere on the page
const onGlobalKey = (event) => {
  if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'k') {
    event.preventDefault()
    if (isHero.value) {
      rootEl.value?.getRootNode?.()?.host?.scrollIntoView({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' })
      focusPrompt()
    } else toggle()
  }
}

// ---------- requests from window.ghost ----------
watch(
  () => hub.requests.length,
  () => {
    const items = hub.requests.splice(0)
    for (const item of items) {
      if (item.type === 'open') open()
      else if (item.type === 'close') close()
      else if (item.type === 'toggle') toggle()
      else if (item.type === 'say') {
        if (!isHero.value && panel.value === 'closed') open()
        ask(item.text)
      }
    }
  }
)

// A request handed over from another page ("keys" asked on an article): run it once the tool is here.
watch(
  host,
  async (value) => {
    const pending = readResume()
    if (!value || !pending || pending.host !== value.id) return
    takeResume()
    // let the page finish loading first: scroll restoration would undo any highlight's scroll
    if (document.readyState !== 'complete') await new Promise((resolve) => window.addEventListener('load', resolve, { once: true }))
    await loadEngine()
    if (!isHero.value && panel.value === 'closed') {
      panel.value = 'full'
      await ensureGreeting()
    }
    ask(pending.text)
  },
  { immediate: true }
)

onMounted(() => {
  window.addEventListener('keydown', onGlobalKey)
  if (isHero.value) {
    loadEngine().then(() => ensureGreeting())
    observeHero()
  } else if ('requestIdleCallback' in window) {
    // warm the engine when the browser is idle, so the first question is instant
    requestIdleCallback(() => loadEngine(), { timeout: 4000 })
  }
  if (messages.value.length) scrollDown()
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onGlobalKey)
  observer?.disconnect()
  spotOff()
})

const placeholder = computed(() =>
  tour.value ? (tour.value.paused ? 'Enter = resume tour · or ask more' : 'Enter = next · back · end · or ask') : isHero.value ? 'ask anything, or type help · ls · tools' : 'ask anything, or type help'
)
const pageRead = ref(false)
const subtitle = computed(() =>
  host.value
    ? `local rules · ${host.value.label || host.value.id} attached · this tab only`
    : pageRead.value
      ? 'local rules · reading this page · this tab only'
      : 'local rules · offline · this tab only'
)
</script>

<template>
  <div ref="rootEl" :class="['ghost-root', `ghost-root--${placement}`]">
    <div v-if="spot.active" class="ghost-spot" :style="spotStyle" aria-hidden="true">
      <span :class="['ghost-spot__tag', { 'ghost-spot__tag--below': spot.top < 28 }]">{{ spot.label }}</span>
    </div>

    <!-- hero: inline console -->
    <section v-if="isHero" ref="heroBox" class="ghost-hero cp-scanlines" aria-label="GHOST assistant">
      <header class="ghost__head ghost__head--hero">
        <div>
          <div class="ghost__title"><GIcon name="terminal" /> GHOST</div>
          <div class="ghost__sub">{{ subtitle }}</div>
        </div>
        <kbd class="ghost__kbd">Ctrl K</kbd>
      </header>
      <div ref="scroller" class="ghost__scroll ghost__scroll--hero" aria-live="polite">
        <div v-for="message in messages" :key="message.id" :class="['ghost__msg', `ghost__msg--${message.role}`]">
          <template v-if="message.role === 'user'"><span class="ghost__prompt">&gt;</span> {{ message.text }}</template>
          <GhostMessage v-else :message="message" @ask="ask" @action="handle" @go="go" />
        </div>
        <div v-if="!messages.length" class="ghost__boot">booting GHOST<span class="cp-caret"></span></div>
      </div>
      <form class="ghost__input" @submit.prevent="submit">
        <span class="ghost__prompt cp-caret">&gt;</span>
        <input ref="input" v-model="draft" type="text" autocomplete="off" spellcheck="false" aria-label="Ask GHOST or type a command" :placeholder="placeholder" @keydown="onKeydown" />
        <button type="submit" class="g-btn g-btn--icon" aria-label="Send" :disabled="!draft.trim()"><GIcon name="send" /></button>
      </form>
    </section>


    <template v-if="!isHero">
      <!-- slim tab -->
      <button
        v-show="panel === 'closed'"
        ref="tabEl"
        type="button"
        :class="['ghost-tab', { 'ghost-tab--alert': warnings, 'ghost-tab--slide-in': slideIn }]"
        :aria-label="warnings ? `Ask GHOST: ${warnings} keyring issue(s) (Ctrl+K)` : 'Ask GHOST, the local assistant (Ctrl+K)'"
        aria-haspopup="dialog"
        :aria-expanded="panel !== 'closed'"
        @click="open"
      >
        <span class="ghost-tab__icon" aria-hidden="true"><GIcon name="terminal" size="15" /></span>
        <span class="ghost-tab__label" aria-hidden="true">GHOST</span>
        <span class="ghost-tab__dot" aria-hidden="true"></span>
        <span v-if="warnings" class="ghost-tab__count" aria-hidden="true">{{ warnings }}</span>
      </button>

      <!-- side panel -->
      <div v-if="panel === 'full'" class="ghost-panel-wrap" role="dialog" aria-label="GHOST assistant" @keydown.esc.stop="close">
        <div class="ghost-panel__backdrop" @click="close"></div>
        <aside class="ghost-panel cp-scanlines">
          <header class="ghost__head">
            <div>
              <div class="ghost__title"><GIcon name="terminal" /> GHOST</div>
              <div class="ghost__sub">{{ subtitle }}</div>
            </div>
            <button type="button" class="g-btn g-btn--icon" aria-label="Close assistant" @click="close"><GIcon name="close" /></button>
          </header>

          <div ref="scroller" class="ghost__scroll" aria-live="polite">
            <div v-for="message in messages" :key="message.id" :class="['ghost__msg', `ghost__msg--${message.role}`]">
              <template v-if="message.role === 'user'"><span class="ghost__prompt">&gt;</span> {{ message.text }}</template>
              <GhostMessage v-else :message="message" @ask="ask" @action="handle" @go="go" />
            </div>
            <div v-if="!messages.length || thinking" class="ghost__boot">booting GHOST<span class="cp-caret"></span></div>
          </div>

          <div v-if="tour?.paused && tourInfo" class="ghost-dock__resume">
            <span>{{ tourInfo.title }} · paused at step {{ tour.index + 1 }}/{{ tourInfo.steps.length }}</span>
            <button type="button" class="g-btn g-btn--primary" @click="resumeTour"><GIcon name="play_arrow" size="14" />Resume tour</button>
            <button type="button" class="g-btn g-btn--flat" @click="endTour(false)">End</button>
          </div>
          <form class="ghost__input" @submit.prevent="submit">
            <span class="ghost__prompt cp-caret">&gt;</span>
            <input ref="input" v-model="draft" type="text" autocomplete="off" spellcheck="false" aria-label="Ask GHOST or type a command" :placeholder="placeholder" @keydown="onKeydown" />
            <button type="submit" class="g-btn g-btn--icon" aria-label="Send" :disabled="!draft.trim()"><GIcon name="send" /></button>
          </form>
        </aside>
      </div>

      <!-- compact dock: leaves the page usable during tours -->
      <div v-else-if="panel === 'dock'" :class="['ghost-dock', 'cp-scanlines', `ghost-dock--${dockCorner}`]" role="dialog" aria-label="GHOST assistant" @keydown.esc.stop="tour ? endTour(false) : close()">
        <header class="ghost-dock__head">
          <span class="ghost__title"><GIcon name="terminal" /> GHOST</span>
          <span v-if="tourInfo" class="ghost-dock__meta">{{ tourInfo.title }} · {{ tour.index + 1 }}/{{ tourInfo.steps.length }}{{ tour.paused ? ' · paused' : '' }}</span>
          <span v-else class="ghost-dock__meta">docked</span>
          <button type="button" class="g-btn g-btn--icon" aria-label="Expand conversation" @click="expand"><GIcon name="open_in_full" size="14" /></button>
          <button type="button" class="g-btn g-btn--icon" aria-label="Close assistant" @click="close"><GIcon name="close" size="14" /></button>
        </header>

        <div class="ghost-dock__body" aria-live="polite">
          <template v-if="tourStep && !tour.paused">
            <div class="ghost-dock__step">{{ tourStep.title }}</div>
            <p class="ghost-dock__text">{{ tourStep.text }}</p>
            <p v-if="tour.note" class="ghost-dock__note"><GIcon name="info" size="14" /> {{ tour.note }}</p>
            <div class="ghost-dock__progress" aria-hidden="true">
              <span v-for="(item, i) in tourInfo.steps" :key="i" :class="{ 'is-done': i <= tour.index }"></span>
            </div>
            <div class="ghost-dock__nav">
              <button type="button" class="g-btn g-btn--flat" :disabled="tour.index === 0" @click="prevStep"><GIcon name="chevron_left" size="14" />Back</button>
              <button type="button" class="g-btn g-btn--primary" @click="nextStep">
                {{ tour.index + 1 < tourInfo.steps.length ? 'Next' : 'Done' }}<GIcon :name="tour.index + 1 < tourInfo.steps.length ? 'chevron_right' : 'check'" size="14" />
              </button>
              <button type="button" class="g-btn g-btn--flat" @click="endTour(false)">End tour</button>
            </div>
          </template>
          <GhostMessage v-else-if="lastGhost" compact :message="lastGhost" @ask="ask" @action="handle" @go="go" />
        </div>

        <div v-if="tour?.paused" class="ghost-dock__resume">
          <span>Tour paused at step {{ tour.index + 1 }}/{{ tourInfo?.steps.length }}</span>
          <button type="button" class="g-btn g-btn--primary" @click="resumeTour"><GIcon name="play_arrow" size="14" />Resume</button>
          <button type="button" class="g-btn g-btn--flat" @click="endTour(false)">End</button>
        </div>

        <form class="ghost__input ghost__input--dock" @submit.prevent="submit">
          <span class="ghost__prompt cp-caret">&gt;</span>
          <input ref="input" v-model="draft" type="text" autocomplete="off" spellcheck="false" aria-label="Ask GHOST or type a command" :placeholder="placeholder" @keydown="onKeydown" />
        </form>
      </div>
    </template>
  </div>
</template>

<style>
/* Colors and fonts come from the page's --pawn-* tokens (they inherit into the shadow root).
   z-index 45-48: above the site header (40). */
:host {
  display: block;
  --g-neon: var(--pawn-neon, #19f7d6);
  --g-glow: var(--cp-glow, 0 0 10px color-mix(in srgb, var(--g-neon) 45%, transparent));
  --g-glow-hot: var(--cp-glow-hot, 0 0 10px color-mix(in srgb, var(--pawn-hot, #ff2e88) 45%, transparent));
  font-family: var(--pawn-mono, var(--pawn-font-mono, ui-monospace, monospace));
  color: var(--pawn-ink, #d7e7f0);
}
* { box-sizing: border-box; }

/* ---------- shared bits (from the HUD theme) ---------- */
.cp-scanlines { position: relative; }
.cp-scanlines::after {
  content: "";
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: linear-gradient(to bottom, transparent 0%, color-mix(in srgb, var(--g-neon) 7%, transparent) 50%, transparent 100%);
  background-size: 100% 220px;
  background-repeat: no-repeat;
  animation: cp-sweep 9s linear infinite;
  mix-blend-mode: screen;
}
@keyframes cp-sweep {
  from { background-position: 0 -220px; }
  to { background-position: 0 calc(100% + 220px); }
}
.cp-caret::after {
  content: "_";
  margin-left: 2px;
  color: var(--pawn-hot);
  animation: cp-blink 1s steps(1) infinite;
}
@keyframes cp-blink { 50% { opacity: 0; } }
.cp-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: 20px;
  padding: 0 7px;
  border: 1px solid var(--pawn-border);
  background: var(--pawn-code-bg);
  color: var(--g-neon);
  font-family: inherit;
  font-size: 0.66rem;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  white-space: nowrap;
}
.g-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 9px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--pawn-ink);
  font: inherit;
  font-size: 0.74rem;
  cursor: pointer;
}
.g-btn:disabled { opacity: 0.4; cursor: default; }
.g-btn:focus-visible { outline: 2px solid var(--g-neon); outline-offset: 1px; }
.g-btn--outline { border-color: var(--pawn-border); color: var(--g-neon); }
.g-btn--outline:hover:not(:disabled) { border-color: var(--g-neon); }
.g-btn--primary { background: var(--g-neon); color: var(--pawn-bg); font-weight: 700; }
.g-btn--primary:hover:not(:disabled) { filter: brightness(1.1); }
.g-btn--flat:hover:not(:disabled), .g-btn--icon:hover:not(:disabled) { color: var(--g-neon); }
.g-btn--icon { padding: 4px; }
.ghost__kbd {
  padding: 1px 6px;
  border: 1px solid var(--pawn-border);
  color: var(--pawn-muted);
  font-family: inherit;
  font-size: 0.66rem;
}

/* ---------- conversation ---------- */
.ghost__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 16px 10px;
  border-bottom: 1px dashed var(--pawn-border);
}
.ghost__head--hero { padding: 4px 2px 10px; }
.ghost__title {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--g-neon);
  font-weight: 700;
  letter-spacing: 0.2em;
  text-shadow: var(--g-glow);
}
.ghost__sub { color: var(--pawn-muted); font-size: 0.68rem; letter-spacing: 0.06em; }
.ghost__scroll { flex: 1; overflow-y: auto; padding: 12px 16px; }
.ghost__scroll--hero { padding: 12px 2px; }
.ghost__msg { margin-bottom: 14px; }
.ghost__msg--user { color: var(--pawn-hot); word-break: break-word; }
.ghost__prompt { color: var(--g-neon); font-weight: 700; }
.ghost__boot { color: var(--pawn-muted); }
.ghost__input {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 16px 14px;
  border-top: 1px dashed var(--pawn-border);
}
.ghost-hero .ghost__input { padding: 10px 2px 0; }
.ghost__input input {
  flex: 1;
  min-width: 0;
  border: 0;
  border-bottom: 1px solid var(--pawn-border);
  background: transparent;
  color: var(--pawn-ink);
  font: inherit;
  padding: 6px 2px;
  outline: none;
}
.ghost__input input:focus { border-bottom-color: var(--g-neon); }

/* ---------- hero ---------- */
.ghost-hero {
  display: flex;
  flex-direction: column;
  /* same height the page reserves for <wc-ghost mode="hero"> before the module boots */
  height: clamp(340px, 52vh, 500px);
  font-size: 0.82rem;
  text-align: left;
  view-transition-name: ghost;
}

/* ---------- slim tab ---------- */
.ghost-tab {
  --ghost-c: var(--g-neon);
  --ghost-glow: var(--g-glow);
  position: fixed;
  right: 0;
  top: 50%;
  z-index: 45;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 8px 6px 10px 7px;
  cursor: pointer;
  font-family: inherit;
  color: var(--ghost-c);
  background: linear-gradient(180deg, color-mix(in srgb, var(--ghost-c) 18%, transparent), color-mix(in srgb, var(--ghost-c) 5%, transparent)), var(--pawn-card);
  border: 1px solid var(--ghost-c);
  border-right: 0;
  clip-path: polygon(10px 0, 100% 0, 100% 100%, 0 100%, 0 10px);
  box-shadow: var(--ghost-glow);
  transform: translate(0, -50%);
  transition: padding 0.15s ease, filter 0.15s ease;
  view-transition-name: ghost;
}
.ghost-tab:hover, .ghost-tab:focus-visible { padding-right: 10px; filter: brightness(1.15); }
.ghost-tab--slide-in { animation: ghost-tab-in 0.18s ease-out; }
.ghost-tab:focus-visible { outline: 2px solid var(--ghost-c); outline-offset: 2px; }
.ghost-tab--alert { --ghost-c: var(--pawn-hot); --ghost-glow: var(--g-glow-hot); }
.ghost-tab__icon {
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  color: var(--pawn-bg);
  background: var(--ghost-c);
  clip-path: polygon(0 0, calc(100% - 5px) 0, 100% 5px, 100% 100%, 5px 100%, 0 calc(100% - 5px));
}
.ghost-tab__label {
  writing-mode: vertical-rl;
  font-size: 0.74rem;
  font-weight: 700;
  letter-spacing: 0.28em;
  text-shadow: 0 0 6px color-mix(in srgb, var(--ghost-c) 70%, transparent);
}
.ghost-tab__dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--pawn-ok);
  box-shadow: 0 0 6px var(--pawn-ok);
  animation: ghost-pulse 1.8s ease-in-out infinite;
}
.ghost-tab--alert .ghost-tab__dot { background: var(--pawn-hot); box-shadow: 0 0 6px var(--pawn-hot); animation-duration: 0.9s; }
.ghost-tab__count {
  min-width: 16px;
  padding: 0 3px;
  font-size: 0.62rem;
  font-weight: 700;
  line-height: 16px;
  text-align: center;
  color: var(--pawn-bg);
  background: var(--ghost-c);
}
@keyframes ghost-pulse { 50% { opacity: 0.35; } }

/* ---------- side panel ---------- */
.ghost-panel-wrap {
  position: fixed;
  inset: 0 0 0 auto;
  z-index: 47;
  display: flex;
  justify-content: flex-end;
  pointer-events: none;
}
.ghost-panel__backdrop { display: none; }
.ghost-panel {
  pointer-events: auto;
  display: flex;
  flex-direction: column;
  width: min(440px, 100vw);
  height: 100%;
  background: var(--pawn-card);
  border-left: 1px solid var(--g-neon);
  box-shadow: var(--pawn-shadow), var(--g-glow);
  font-size: 0.8rem;
  view-transition-name: ghost;
}

/* ---------- compact dock ---------- */
.ghost-dock {
  position: fixed;
  z-index: 48;
  right: 16px;
  bottom: 16px;
  width: min(380px, calc(100vw - 24px));
  max-height: min(340px, 60vh);
  display: flex;
  flex-direction: column;
  background: var(--pawn-card);
  border: 1px solid var(--g-neon);
  box-shadow: var(--pawn-shadow), var(--g-glow);
  font-size: 0.78rem;
  animation: ghost-dock-in 0.2s ease-out;
}
.ghost-dock--bl, .ghost-dock--tl { right: auto; left: 16px; }
.ghost-dock--tr, .ghost-dock--tl { bottom: auto; top: 16px; }
.ghost-dock__head { display: flex; align-items: center; gap: 8px; padding: 6px 8px 6px 12px; border-bottom: 1px dashed var(--pawn-border); }
.ghost-dock__meta { flex: 1; color: var(--pawn-muted); font-size: 0.66rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ghost-dock__body { flex: 1; overflow-y: auto; padding: 10px 12px; }
.ghost-dock__step { color: var(--g-neon); font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; margin-bottom: 4px; }
.ghost-dock__text { margin: 0 0 6px; line-height: 1.45; }
.ghost-dock__note { margin: 0 0 6px; color: var(--pawn-warn); }
.ghost-dock__progress { display: flex; gap: 4px; margin: 8px 0; }
.ghost-dock__progress span { flex: 1; height: 3px; background: var(--pawn-border); }
.ghost-dock__progress span.is-done { background: var(--g-neon); box-shadow: var(--g-glow); }
.ghost-dock__nav { display: flex; gap: 6px; align-items: center; }
.ghost-dock__nav > :last-child { margin-left: auto; }
.ghost-dock__resume { display: flex; align-items: center; gap: 6px; padding: 6px 12px; border-top: 1px dashed var(--pawn-border); color: var(--pawn-muted); font-size: 0.7rem; }
.ghost-dock__resume > span { flex: 1; }
.ghost__input--dock { padding: 6px 12px 10px; }

/* ---------- spotlight ---------- */
.ghost-spot {
  position: fixed;
  z-index: 46;
  pointer-events: none;
  border: 2px solid var(--pawn-hot);
  box-shadow: 0 0 0 4px color-mix(in srgb, var(--pawn-hot) 25%, transparent), var(--g-glow-hot);
  animation: ghost-blink 1.1s ease-in-out infinite;
}
.ghost-spot__tag {
  position: absolute;
  left: -2px;
  bottom: calc(100% + 4px);
  padding: 1px 6px;
  background: var(--pawn-hot);
  color: var(--pawn-bg);
  font-size: 0.66rem;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  white-space: nowrap;
}
.ghost-spot__tag--below { bottom: auto; top: calc(100% + 4px); }
@keyframes ghost-blink { 0%, 100% { opacity: 1; } 50% { opacity: 0.25; } }
@keyframes ghost-tab-in { from { translate: 100% 0; opacity: 0; } to { translate: none; opacity: 1; } }
@keyframes ghost-dock-in { from { transform: translateY(12px); opacity: 0; } to { transform: none; opacity: 1; } }

/* ---------- mobile ---------- */
@media (max-width: 767px) {
  .ghost-tab {
    top: auto;
    right: 12px;
    bottom: 76px; /* above the site's back-to-top button */
    width: 48px;
    height: 48px;
    padding: 0;
    justify-content: center;
    border: 1px solid var(--ghost-c);
    border-radius: 50%;
    clip-path: none;
    transform: none;
  }
  .ghost-tab:hover, .ghost-tab:focus-visible { padding: 0; }
  .ghost-tab__label { display: none; }
  .ghost-tab__icon { background: transparent; color: var(--ghost-c); clip-path: none; }
  .ghost-tab__dot { position: absolute; top: 8px; right: 8px; }
  .ghost-tab__count { position: absolute; bottom: -4px; right: -4px; }
  .ghost-panel-wrap { inset: 0; pointer-events: auto; }
  .ghost-panel__backdrop { display: block; position: absolute; inset: 0; background: color-mix(in srgb, var(--pawn-bg) 60%, transparent); }
  .ghost-panel { position: relative; }
  .ghost-dock--br, .ghost-dock--bl { bottom: 132px; }
}
@media (prefers-reduced-motion: reduce) {
  .cp-scanlines::after, .cp-caret::after, .ghost-spot, .ghost-dock, .ghost-tab__dot, .ghost-tab--slide-in { animation: none; }
}
</style>
