// Assistant entry point. Pure function of (input, context, state): no hidden state, no side effects.
//
// Pipeline (first layer that answers wins):
//   1. armor        pasted PGP blocks are routed, never echoed
//   2. titles       exact intent titles (what suggestion chips and clarify buttons send back)
//      /debug       ranking explanation (developer aid)
//   3. commands     exact verb grammar, after resolving references ("show it" → "show 0x…")
//   4. dialogue     ordinals ("the second"), yes/no, "more / why?"
//   5. smalltalk    greetings and thanks
//   6. navigation   tours and "where is…" highlights
//   7. NLU          intent ranking (nlu.js): pending-slot fill, run / clarify / fallback
import { ARMOR_LABELS, detectArmor } from '../armor.js'
import { audit, warnCount } from './audit.js'
import { parseCommand, runCommand } from './commands.js'
import { explain } from './classifier.js'
import { fnv1a, normalize, words } from './features.js'
import { navigationRequest } from './intents.js'
import { STARTERS, TOPIC_BY_ID } from './knowledge.js'
import { DEFAULT_PARAMS, decide, rank, scoringText } from './nlu.js'
import { INTENTS, INTENT_BY_ID } from './registry.js'
import { TOPIC_EXTRAS } from './tours.js'
import { activePacks, firstOf } from './packs.js'

const t = (text) => ({ type: 'text', text })
const warn = (text) => ({ type: 'warn', text })

/** Deterministic template variation: same input on the same turn → same wording. */
const pick = (variants, seed) => variants[seed % variants.length]

const VIEW_HINTS = {
  encrypt: 'You\'re on Encrypt: pick recipients, write, encrypt.',
  decrypt: 'You\'re on Decrypt: paste a PGP MESSAGE block and your key is found automatically.',
  sign: 'You\'re on Sign: choose your identity and clear-signed or detached.',
  verify: 'You\'re on Verify: paste the signed text or signature.',
  keyring: 'You\'re on Keyring: your identities and contacts.',
  generate: 'You\'re on New key: name or email, algorithm, expiry, passphrase.'
}

// ---------------------------------------------------------------- host gating
// GHOST runs on every page, but the keyring only exists where the PGP tool is loaded (the "pgp"
// host). ctx.host === null means "running on a page without it": commands that need the keyring
// answer with a hand-off to the tool instead. ctx.host undefined = standalone engine (tests, eval).
const HOST_FREE_VERBS = new Set(['help', 'clear'])
export const PGP_URL = '/tools/pgp/'

export function needsHost(raw, ctx = {}) {
  const url = ctx.toolUrls?.pgp || PGP_URL
  return {
    blocks: [t('That needs the PGP tool: your keys live there, in this browser. I can take you there and carry on.')],
    actions: [{ label: 'Open the PGP tool', icon: 'open_in_new', type: 'goto', args: { url, resume: raw, host: 'pgp' } }],
    primary: 0
  }
}

const topicResponse = (topic, alternatives = []) => ({
  title: topic.title,
  blocks: topic.answer,
  actions: [...(TOPIC_EXTRAS[topic.id] || []), ...(topic.actions || [])],
  suggestions: [...new Set([...(topic.related || []), ...alternatives])]
    .map((id) => TOPIC_BY_ID[id]?.title)
    .filter(Boolean)
    .slice(0, 4)
})

/** Armored text in the prompt: never echo it, offer routing instead. */
function armorResponse(input, kind) {
  const label = ARMOR_LABELS[kind]
  const noun = label.toLowerCase()
  const blocks = [t(`That looks like ${/^[aeiou]/.test(noun) ? 'an' : 'a'} ${noun}. I won't repeat it here.`)]
  let action
  if (kind === 'private-key') {
    blocks.push(warn('This is a SECRET key. Only paste it into tools you trust, and never send it to anyone.'))
    action = { label: 'Import secret key', icon: 'vpn_key', type: 'route-armor', args: { text: input } }
  } else if (kind === 'public-key') action = { label: 'Import this key', icon: 'person_add', type: 'route-armor', args: { text: input } }
  else if (kind === 'message') action = { label: 'Decrypt it', icon: 'lock_open', type: 'route-armor', args: { text: input } }
  else action = { label: 'Verify it', icon: 'verified', type: 'route-armor', args: { text: input } }
  return { blocks, actions: [action], primary: 0, redact: `[${label} redacted]` }
}

// ---------------------------------------------------------------- dialogue state helpers

const HEX = /0x([0-9a-f]{8,40})/i

const titleKey = (text) => normalize(text).replace(/[?.!\s]+$/, '')
const TITLE_INDEX = new Map(INTENTS.map((intent) => [titleKey(intent.title), intent]))

/** Key ids a response talks about, in order: what "it" / "the second one" can refer to next turn. */
function entitiesOf(response) {
  const ids = []
  const add = (id) => id && !ids.includes(String(id).toLowerCase()) && ids.push(String(id).toLowerCase())
  for (const block of response.blocks || []) for (const row of block.rows || []) if (row && row.id) add(row.id)
  for (const action of [...(response.actions || []), response.run].filter(Boolean)) {
    const args = action.args || {}
    add(args.payload?.recipientId)
    add(args.id !== 'all' ? args.id : '')
    if (action.type === 'say') add(String(args.text || '').match(HEX)?.[1])
  }
  for (const suggestion of response.suggestions || []) add(String(suggestion).match(HEX)?.[1])
  return ids.slice(0, 8)
}

/** Actions that may be re-run by "yes" / "the second": never ones carrying armored text. */
const safeActions = (response) =>
  response.redact ? [] : (response.actions || []).filter((action) => action.type !== 'route-armor' && String(action.args?.text || '').length < 200)

const ORDINALS = { first: 0, '1st': 0, 1: 0, second: 1, '2nd': 1, 2: 1, third: 2, '3rd': 2, 3: 2, fourth: 3, '4th': 3, 4: 3, fifth: 4, '5th': 4, 5: 4 }
const ordinalIndex = (word, length) => (word === 'last' ? length - 1 : ORDINALS[word])

const BARE_ORDINAL = /^(?:the |number |#)?(first|second|third|fourth|fifth|last|1st|2nd|3rd|4th|5th|[1-5])(?: one| option| key| button)?$/
const CONFIRM = /^(yes|yep|yeah|yup|sure|y|do it|go ahead|please do|yes please|ok do it|go for it)$/
const CANCEL = /^(no|nope|nah|cancel|never ?mind|forget it|no thanks|stop)$/
const MORE = /^(more|tell me more|go on|and|what else|continue|details|more details|more info|why|how come|explain|explain more|elaborate|and then)$/
const OBJECT_VERBS = /^(show|whois|info|details|inspect|delete|remove|rm|del|default|use|copy|export|trust|search|lookup|find)\b/

/** "show it", "delete the second one", "encrypt to him" → the same line with 0x<id>. */
export function resolveReferences(raw, state) {
  const ids = state.entities || []
  if (!ids.length) return raw
  let out = raw.replace(/\b(to|for) (him|her|them)\b/i, (_, prep) => `${prep} 0x${ids[0]}`)
  if (OBJECT_VERBS.test(out.toLowerCase())) {
    const ordinal = out.match(/\b(?:the )?(first|second|third|fourth|fifth|last|1st|2nd|3rd)(?: one| key)?\b/i)
    if (ordinal) {
      const id = ids[ordinalIndex(ordinal[1].toLowerCase(), ids.length)]
      if (id) out = out.replace(ordinal[0], `0x${id}`)
    } else {
      out = out.replace(/\b(it|that one|this one|that key|this key|that|this|them|him|her)\b\s*$/i, `0x${ids[0]}`)
    }
  }
  return out
}

function nextState(state, response, source) {
  const topicId = source.startsWith('topic:') ? source.slice(6) : null
  const entities = entitiesOf(response)
  return {
    turn: (state.turn || 0) + 1,
    lastIntent: source,
    lastTopic: topicId || (source.startsWith('dialogue:') ? state.lastTopic || null : null),
    shownTopics: topicId ? [...new Set([...(state.shownTopics || []), topicId])].slice(-12) : state.shownTopics || [],
    pending: response.ask ? { intent: source, slot: response.ask } : null,
    entities: entities.length ? entities : state.entities || [],
    lastActions: source.startsWith('dialogue:ordinal') || source.startsWith('dialogue:confirm') ? state.lastActions || [] : safeActions(response),
    primary: source.startsWith('dialogue:') ? state.primary ?? null : response.primary ?? null
  }
}

// ---------------------------------------------------------------- the assistant

/**
 * @param {{params?:object, model?:object}} options  alternative ranking params / classifier model (evaluation)
 */
export function createAssistant(options = {}) {
  const params = { ...DEFAULT_PARAMS, ...options.params }
  const model = options.model

  function dialogueMove(raw, text, state) {
    const actions = state.lastActions || []
    const bare = text.replace(/[?.!]+$/, '').trim()
    const ord = bare.match(BARE_ORDINAL)
    if (ord && actions.length) {
      const action = actions[ordinalIndex(ord[1], actions.length)]
      if (action) return [{ blocks: [], actions: [], run: action }, 'dialogue:ordinal']
    }
    if (CONFIRM.test(bare)) {
      const action = actions[state.primary ?? (actions.length === 1 ? 0 : -1)]
      if (action) return [{ blocks: [], actions: [], run: action }, 'dialogue:confirm']
      return [{ blocks: [t('Yes to what? Ask me something, or type "help".')], actions: [] }, 'smalltalk']
    }
    if (CANCEL.test(bare)) {
      return [{ blocks: [t(state.pending ? 'OK, dropped it.' : pick(['OK.', 'Fine by me.', 'Alright.'], fnv1a(raw)))], actions: [] }, 'dialogue:cancel']
    }
    if (MORE.test(bare) && state.lastTopic) {
      const shown = new Set(state.shownTopics || [])
      const nextId = (TOPIC_BY_ID[state.lastTopic]?.related || []).find((id) => !shown.has(id))
      if (nextId) return [{ ...topicResponse(TOPIC_BY_ID[nextId]), blocks: [t(pick(['Going a bit deeper:', 'Related:', 'Next layer:'], fnv1a(raw) + (state.turn || 0))), ...TOPIC_BY_ID[nextId].answer] }, `topic:${nextId}`]
      return [{ blocks: [t(`That's everything I have around "${TOPIC_BY_ID[state.lastTopic].title}".`)], actions: [], suggestions: STARTERS }, 'dialogue:more-exhausted']
    }
    return null
  }

  function clarify(options, raw) {
    const label = (id) => INTENT_BY_ID[id].title
    return {
      blocks: [t(pick(['Did you mean one of these?', 'Two things match. Which one?', 'Not sure which you mean:'], fnv1a(raw)))],
      actions: options.map((option) => ({ label: label(option.id), icon: 'help_outline', type: 'say', args: { text: label(option.id) } })),
      suggestions: []
    }
  }

  function debug(text, ctx, state) {
    const all = rank(normalize(text), ctx, state, params, model)
    const ranked = all.slice(0, 4)
    const seen = scoringText(normalize(text), params, ctx.entries)
    const fmt = (n) => n.toFixed(2)
    return {
      title: 'Ranking',
      blocks: [
        { type: 'kv', rows: ranked.map((item) => [item.id, `${fmt(item.score)}  P=${fmt(item.parts.P)} L=${fmt(item.parts.L ?? 0)} R=${item.parts.R ?? 0} K=${fmt(item.parts.K ?? 0)} ×${fmt(item.parts.prior ?? 1)}`]) },
        t(`Scored text: "${seen}". Decision: ${decide(all, params).kind}.`),
        t(`Top features for ${ranked[0].id}: ${explain(seen, ranked[0].id).map(([feature, value]) => `${feature} (${value.toFixed(2)})`).join(', ') || 'none'}`)
      ],
      actions: []
    }
  }

  function nlu(raw, rewritten, ctx, state) {
    const text = normalize(rewritten)
    const ranked = rank(text, ctx, state, params, model)

    // Pending slot ("Who is it for?" → "erin"): short answers fill it unless they are clearly something else.
    if (state.pending && words(text).length <= 5) {
      const top = ranked[0]
      const confident = top.id !== 'none' && top.id !== state.pending.intent && top.score >= params.run
      const intent = INTENT_BY_ID[state.pending.intent]
      if (!confident && intent?.fill) {
        const response = intent.fill(rewritten, ctx)
        if (response) return [response, intent.id]
      }
    }

    const decision = decide(ranked, params)
    if (decision.kind === 'run') {
      for (const candidate of decision.ranked.filter((item) => item.score >= params.clarify)) {
        const intent = INTENT_BY_ID[candidate.id]
        const response = intent.handle(text, { ...ctx, raw: rewritten })
        if (!response) continue // handler declined (e.g. "how do I encrypt?" is not a write-to)
        if (response.topic) {
          const alternatives = decision.ranked.filter((item) => item !== candidate && item.score >= params.clarify && INTENT_BY_ID[item.id].topic).map((item) => INTENT_BY_ID[item.id].topic.id)
          return [topicResponse(response.topic, alternatives), candidate.id]
        }
        return [{ suggestions: [], ...response }, candidate.id]
      }
    }
    if (decision.kind === 'clarify') {
      // GHOST is torn between two intents: a pack that is sure answers instead, or adds its own option
      const contest = firstOf('contest', raw, ctx)
      if (contest && !contest.option) return [{ suggestions: [], actions: [], ...contest }, contest.source || 'pack:contest']
      const question = clarify(decision.options, raw)
      if (contest?.option) question.actions.push({ label: contest.option.label, icon: 'article', type: 'say', args: { text: contest.option.text } })
      return [question, 'clarify']
    }
    const fromPack = firstOf('fallback', raw, ctx)
    if (fromPack) return [{ suggestions: [], actions: [], ...fromPack }, fromPack.source || 'pack:fallback']
    // only near-misses are worth suggesting; for real out-of-scope input offer the starters
    const alternatives = (decision.alternatives || []).filter((item) => item.score >= params.clarify / 2).map((item) => INTENT_BY_ID[item.id].title)
    return [
      {
        blocks: [
          t(pick(['Signal lost: I didn\'t catch that.', 'No match on my side.', 'That one went past me.'], fnv1a(raw) + (state.turn || 0)) + ' I\'m a set of local rules, not an AI, so short phrases work best.'),
          t('Try one of these, or type "help" for commands.')
        ],
        actions: [],
        suggestions: alternatives.length ? alternatives : STARTERS
      },
      'fallback'
    ]
  }

  /**
   * @param {string} input
   * @param {{entries:Array, prefs:object, view:string, now?:number}} ctx
   * @param {object} [state] previous response's `state` (dialogue memory); omit for a fresh conversation
   * @returns {{title?, blocks, actions, suggestions?, run?, primary?, redact?, source, state}}
   */
  function respond(input, ctx, state = {}) {
    const context = { entries: [], prefs: {}, view: '', now: Date.now(), secrets: [], ...ctx }
    const prev = { ...state }
    const finish = ([response, source]) => {
      const { ask, ...rest } = response
      return { ...rest, source, state: nextState(prev, response, source) }
    }
    const raw = String(input || '').trim()
    if (!raw) return { blocks: [t('Type a question or "help".')], actions: [], source: 'empty', state: prev }

    const kind = detectArmor(raw)
    if (kind) return finish([armorResponse(raw, kind), 'armor'])

    const titled = TITLE_INDEX.get(titleKey(raw))
    if (titled) {
      const response = titled.handle(normalize(raw), { ...context, raw })
      if (response) return finish([response.topic ? topicResponse(response.topic) : { suggestions: [], ...response }, titled.id])
    }

    const dbg = raw.match(/^\/debug\s+(.+)/i)
    if (dbg) return { ...debug(dbg[1], context, prev), source: 'debug', state: prev }

    const rewritten = resolveReferences(raw, prev)
    const packCommand = firstOf('command', rewritten, context)
    if (packCommand) return finish([{ blocks: [], actions: [], ...packCommand }, packCommand.source || 'pack:command'])
    const parsed = parseCommand(rewritten)
    if (parsed) {
      const verb = parsed.cmd.verbs[0]
      if (context.host === null && !HOST_FREE_VERBS.has(verb)) return finish([needsHost(rewritten, context), `handoff:${verb}`])
      const response = runCommand(parsed, context)
      if (verb === 'help') {
        const rows = activePacks().flatMap((pack) => pack.help?.(context) || [])
        if (rows.length) response.blocks = [...response.blocks, t('Site:'), { type: 'kv', rows }]
      }
      return finish([response, `command:${verb}`])
    }

    const move = dialogueMove(raw, normalize(raw), prev)
    if (move) return finish(move)

    if (/^(hi|hello|hey|yo|ciao|good (morning|evening|afternoon)|sup)\b[\s!.]*$/i.test(raw)) return finish([greeting(context), 'greeting'])
    if (/^(thanks|thank you|thx|ty|cheers|great|ok|okay|cool)\b[\s!.]*$/i.test(raw)) {
      return finish([{ blocks: [t(pick(['Anytime. Stay encrypted.', 'You\'re welcome.', 'Glad to help. Keys safe.'], fnv1a(raw) + (prev.turn || 0)))], actions: [] }, 'smalltalk'])
    }

    const intercepted = firstOf('intercept', rewritten, context)
    if (intercepted) return finish([{ blocks: [], actions: [], suggestions: [], ...intercepted }, intercepted.source || 'pack:intercept'])

    const nav = navigationRequest(normalize(rewritten))
    if (nav) return finish([nav.response, `situation:${nav.id}`])

    return finish(nlu(raw, rewritten, context, prev))
  }

  return { respond, params }
}

const defaultAssistant = createAssistant()
export const respond = defaultAssistant.respond

export function greeting(ctx = {}) {
  const context = { entries: [], prefs: {}, view: '', now: Date.now(), secrets: [], ...ctx }
  // no keyring on this page (ctx.host === null): nothing to audit
  const warnings = context.host === null ? 0 : warnCount(audit(context.entries, context.prefs, context.now, context.secrets))
  const blocks = [t('GHOST online. Local rules only: nothing you type leaves this tab.')]
  if (VIEW_HINTS[context.view]) blocks.push(t(VIEW_HINTS[context.view]))
  if (warnings) blocks.push(warn(`${warnings} thing(s) in your keyring need attention. Type "status".`))
  let suggestions = warnings ? ['status', ...STARTERS.filter((item) => item !== 'status')] : STARTERS
  // without the keyring, "status" means nothing: packs (site) bring their own starters
  if (context.host === null) suggestions = suggestions.filter((item) => item !== 'status')
  const extra = activePacks().map((pack) => pack.greeting?.(context)).filter(Boolean)
  for (const item of extra) blocks.push(...(item.blocks || []))
  const packStarters = extra.flatMap((item) => item.suggestions || [])
  return {
    blocks,
    actions: [],
    suggestions: [...new Set([...packStarters, ...suggestions])].slice(0, 6)
  }
}

export { audit, warnCount }
