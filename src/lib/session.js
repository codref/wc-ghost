// Conversation memory for this tab only (sessionStorage: gone when the tab closes).
// Armored PGP blocks never reach it: the engine redacts them before they are shown or kept.
const SESSION_KEY = 'ghost.session'
const RESUME_KEY = 'ghost.resume'
const RESUME_TTL = 2 * 60 * 1000

const read = (key) => {
  try {
    return JSON.parse(sessionStorage.getItem(key) || 'null')
  } catch {
    return null
  }
}
const write = (key, value) => {
  try {
    sessionStorage.setItem(key, JSON.stringify(value))
  } catch {}
}

export const readSession = () => read(SESSION_KEY) || {}
export const writeSession = (value) => write(SESSION_KEY, value)
export const clearSession = () => {
  try {
    sessionStorage.removeItem(SESSION_KEY)
    sessionStorage.removeItem(RESUME_KEY)
  } catch {}
}

/** A request to finish on another page: { text, host }. Expires quickly so it never fires late. */
export const writeResume = ({ text, host }) => write(RESUME_KEY, { text: String(text).slice(0, 200), host, at: Date.now() })
export const readResume = () => {
  const value = read(RESUME_KEY)
  return value && Date.now() - value.at < RESUME_TTL ? value : null
}
export const takeResume = () => {
  const value = readResume()
  try {
    sessionStorage.removeItem(RESUME_KEY)
  } catch {}
  return value
}
