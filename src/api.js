// window.ghost: the page-level API other components (wc-pgp, future tools) talk to.
// Works whichever script loads first: before wc-ghost boots, `window.ghost = { q: [] }` is a
// queue of [method, args]; boot() replaces it with the real API and replays the queue.
//
//   ghost.attachHost({ id, root, context, run })   a tool with its own UI and data (PGP keyring)
//     root()     element (inside the tool's shadow root) where tour targets are searched
//     context()  { entries, prefs, view, secrets, warnings } at the time of asking
//     run(a)     executes a host action descriptor ({ type: 'navigate' | 'import' | ... })
//   ghost.detachHost(id) · ghost.refresh()   (host state changed: re-read context)
//   ghost.open() · ghost.close() · ghost.toggle() · ghost.say(text)
//   ghost.registerTool({ name, description, inputSchema, annotations, execute })  WebMCP-shaped
import { markRaw, reactive } from 'vue'

export const state = reactive({
  hosts: {}, // id → host
  tools: {}, // name → tool
  version: 0, // bumped by refresh(): computed values that read host context depend on it
  requests: [] // [{ type: 'open'|'close'|'toggle'|'say', text? }] consumed by the shell
})

const request = (item) => state.requests.push(item)

export const api = {
  ready: true,
  attachHost(host) {
    if (!host?.id) throw new Error('ghost.attachHost: a host needs an id')
    state.hosts[host.id] = markRaw(host)
    state.version++
  },
  detachHost(id) {
    delete state.hosts[id]
    state.version++
  },
  refresh() {
    state.version++
  },
  open: () => request({ type: 'open' }),
  close: () => request({ type: 'close' }),
  toggle: () => request({ type: 'toggle' }),
  say: (text) => request({ type: 'say', text: String(text || '') }),
  registerTool(tool) {
    if (!tool?.name || typeof tool.execute !== 'function') throw new Error('ghost.registerTool: name and execute are required')
    state.tools[tool.name] = markRaw(tool)
  },
  unregisterTool(name) {
    delete state.tools[name]
  },
  listTools: () => Object.values(state.tools).map(({ name, description, inputSchema, annotations }) => ({ name, description, inputSchema, annotations }))
}

/** The one host GHOST talks to (the PGP tool today). */
export const currentHost = () => Object.values(state.hosts)[0] || null

export function boot() {
  const pending = Array.isArray(window.ghost?.q) ? window.ghost.q : []
  window.ghost = api
  for (const [method, args] of pending) api[method]?.(...(args || []))
  window.dispatchEvent(new CustomEvent('ghost:ready'))
}
