// Knowledge packs: extra capabilities plugged into GHOST at runtime (the PGP knowledge is built in).
//
// A pack is a plain object; every hook is optional and must be pure (return a response or null):
//   id                       unique name ('site', ...)
//   command(line, ctx)       exact command grammar, tried before the built-in PGP commands
//   intercept(raw, ctx)      high-precision natural-language patterns, tried before intent ranking
//   fallback(raw, ctx)       last resort when no intent matched (e.g. full-text search)
//   contest(raw, ctx)        the intents are torn between two (GHOST would ask "which one?"):
//                            return a response to answer instead, { option: { label, text } } to add a
//                            button to the question, or null
//   help(ctx)                rows [usage, summary] appended to "help"
//   greeting(ctx)            { blocks, suggestions } merged into the greeting
//   completions(ctx)         words for Tab completion
//   priority                 { [hook]: number }, higher runs first (default 0, then registration order)
//
// Packs never affect the PGP intent ranking itself, so the classifier evaluation is unchanged.

const packs = new Map()
const listeners = new Set()

export function registerPack(pack) {
  if (!pack?.id) throw new Error('registerPack: a pack needs an id')
  packs.set(pack.id, pack)
  listeners.forEach((fn) => fn())
  return () => unregisterPack(pack.id)
}

export function unregisterPack(id) {
  if (packs.delete(id)) listeners.forEach((fn) => fn())
}

export const activePacks = () => [...packs.values()]

export const onPacksChange = (fn) => {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

/** First non-null result of `hook` over the active packs. */
export function firstOf(hook, ...args) {
  const ordered = [...packs.values()].sort((a, b) => (b.priority?.[hook] || 0) - (a.priority?.[hook] || 0))
  for (const pack of ordered) {
    const result = pack[hook]?.(...args)
    if (result) return result
  }
  return null
}
