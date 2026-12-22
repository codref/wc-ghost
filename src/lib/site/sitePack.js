// The "site" knowledge pack: articles, sections, tags and tools of codref.org, from the
// /ghost-index.json file Hugo builds (layouts/index.ghost.json). Pure: no DOM, no fetch.
import { bm25, buildIndex, expandQuery } from '../assistant/bm25.js'
import { contentTerms, normalize } from '../assistant/features.js'
import { VIEWS } from '../assistant/commands.js'

const t = (text) => ({ type: 'text', text })
const goto = (url, label, icon = 'open_in_new') => ({ label, icon, type: 'goto', args: { url } })

const PGP_VIEW_WORDS = new Set(Object.values(VIEWS).flat())
const SEARCH_MIN = 0.25 // raw BM25 a page needs to count as a hit
const FALLBACK_COVERAGE = 0.5 // share of query words the site knows, to offer pages when nothing else matched

const date = (iso) => (iso ? String(iso).slice(0, 10) : '')

/** Normalizes the Hugo index into lookup tables. */
export function loadSite(raw = {}) {
  const pages = (raw.pages || []).map((page, i) => ({
    id: `p${i}`,
    title: page.title || page.url,
    url: page.url,
    section: page.section || '',
    summary: page.summary || '',
    tags: page.tags || [],
    categories: page.categories || [],
    date: page.date || ''
  }))
  const tools = (raw.tools || []).map((tool) => ({ ...tool, slug: tool.slug || String(tool.url).split('/').filter(Boolean).pop() }))
  const sections = raw.sections || []
  const tags = raw.tags || []
  const docs = pages.map((page) => ({
    id: page.id,
    // title and tags weigh more than the summary: repeat them
    title: `${page.title} . ${page.title} . ${page.tags.join(' ')} . ${page.categories.join(' ')}`,
    examples: [page.summary, page.section]
  }))
  return { pages, tools, sections, tags, index: buildIndex(docs), byId: new Map(pages.map((page) => [page.id, page])) }
}

export function searchSite(site, query, limit = 6) {
  const scores = bm25(site.index, normalize(query))
  return [...scores]
    .filter(([, score]) => score >= SEARCH_MIN)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([id, score]) => ({ ...site.byId.get(id), score }))
}

const linkRow = (page) => ({ title: page.title, url: page.url, meta: [page.section, date(page.date)].filter(Boolean).join(' · ') })
const links = (pages) => ({ type: 'links', rows: pages.map(linkRow) })

function results(site, query, intro) {
  const hits = searchSite(site, query)
  if (!hits.length) {
    return {
      blocks: [t(`Nothing on the site matches "${query}".`)],
      actions: [goto(`/search/?q=${encodeURIComponent(query)}`, 'Full-text search', 'search')],
      suggestions: ['articles', 'tools', 'tags']
    }
  }
  return {
    blocks: [t(intro || `On the site, about "${query}":`), links(hits)],
    actions: [],
    primary: null,
    suggestions: hits[0].tags.slice(0, 3).map((tag) => `tag ${tag}`)
  }
}

const sectionOf = (site, word = '') => {
  const key = word.toLowerCase().replace(/^\/|\/$/g, '')
  return site.sections.find((section) => section.name === key || section.title.toLowerCase() === key)
}

const findPage = (site, ref) => {
  const key = ref.toLowerCase().replace(/^\/|\/$/g, '')
  return (
    site.pages.find((page) => page.url.replace(/^\/|\/$/g, '').toLowerCase() === key || page.url.toLowerCase().endsWith(`/${key}/`)) ||
    searchSite(site, ref, 1)[0] ||
    null
  )
}

const findTool = (site, ref) => {
  const key = ref.toLowerCase()
  return site.tools.find((tool) => tool.slug === key || tool.title.toLowerCase().includes(key)) || null
}

function latest(site, section, n = 8) {
  return site.pages
    .filter((page) => (section ? page.section === section : page.section !== 'tools'))
    .slice()
    .sort((a, b) => String(b.date).localeCompare(String(a.date)))
    .slice(0, n)
}

function listSections(site) {
  return {
    blocks: [t('Sections:'), { type: 'links', rows: site.sections.map((section) => ({ title: `${section.name}/`, url: section.url, meta: `${section.count} pages · ${section.title}` })) }],
    actions: [],
    suggestions: ['tools', 'tags', 'articles']
  }
}

function listTools(site) {
  return {
    blocks: [t('Tools (they run in your browser):'), { type: 'links', rows: site.tools.map((tool) => ({ title: tool.title, url: tool.url, meta: tool.summary })) }],
    actions: [],
    suggestions: ['open pgp', 'What is PGP?']
  }
}

function listTags(site) {
  const top = site.tags.slice().sort((a, b) => b.count - a.count).slice(0, 30)
  return {
    blocks: [t(`${site.tags.length} tags. Most used:`), { type: 'list', items: [top.map((tag) => `${tag.name} (${tag.count})`).join('  ')] }],
    actions: [],
    suggestions: top.slice(0, 4).map((tag) => `tag ${tag.name}`)
  }
}

function pagesWithTag(site, name) {
  const key = name.toLowerCase()
  const pages = site.pages.filter((page) => page.tags.some((tag) => tag.toLowerCase() === key))
  if (!pages.length) return results(site, name, `No "${name}" tag. Closest pages:`)
  return { blocks: [t(`Tagged "${name}":`), links(pages.slice(0, 10))], actions: [], suggestions: [] }
}

function catPage(page) {
  return {
    title: page.title,
    blocks: [{ type: 'kv', rows: [['Section', page.section], ['Date', date(page.date) || '?'], ['Tags', page.tags.join(', ') || '-']] }, ...(page.summary ? [t(page.summary)] : [])],
    actions: [goto(page.url, 'Open')],
    primary: 0
  }
}

const ABOUT = /^(?:show me |find |find me |list |any |are there |do you have |got )?(?:some |any )?(?:articles?|posts?|pages?|blog posts?|writing|notes|stuff|anything|something)\s+(?:about|on|regarding|for|with|mentioning)\s+(.+?)[?.!]*$/i
const WHAT_TOOLS = /^(?:what|which) tools\b|^(?:list|show)(?: me)? (?:the |all )?tools\b/i
const WHAT_ARTICLES = /^(?:what(?:'s| is)? new|latest|recent)(?: (?:articles?|posts?))?[?.!]*$|^(?:what|which) (?:articles?|posts?)\b/i
const WHAT_SITE = /^(?:what is this (?:site|website|page)|where am i|what can you do|who (?:are|r) you)[?.!]*$/i

/**
 * @param {object} raw   parsed /ghost-index.json
 * @returns pack for registerPack()
 */
export function createSitePack(raw) {
  const site = loadSite(raw)

  const command = (line, ctx) => {
    const words = String(line).trim().replace(/^\//, '').split(/\s+/).filter(Boolean)
    if (!words.length || line.trim().endsWith('?')) return null
    const verb = words[0].toLowerCase()
    const args = words.slice(1)
    // "articles about wayland": the preposition is not part of the query
    const rest = args.join(' ').replace(/^(about|on|regarding|for|with|mentioning)\s+/i, '')
    switch (verb) {
      case 'ls': {
        if (!args.length) return ctx.host === 'pgp' ? null : { ...listSections(site), source: 'site:ls' }
        const section = sectionOf(site, args[0])
        if (section) return { blocks: [t(`${section.name}/`), links(latest(site, section.name, 12))], actions: [], suggestions: [], source: 'site:ls' }
        if (/^tools?$/i.test(args[0])) return { ...listTools(site), source: 'site:ls' }
        return null // "ls mine" etc. belong to the keyring
      }
      case 'articles':
      case 'posts':
      case 'blog':
      case 'latest':
        if (args.length && !/^\d+$/.test(args[0])) return { ...results(site, rest), source: 'site:search' }
        return { blocks: [t('Latest on the site:'), links(latest(site, '', Number(args[0]) || 8))], actions: [], suggestions: ['tags', 'tools'], source: 'site:latest' }
      case 'grep':
        if (!args.length) return { blocks: [t('Usage: grep <words>')], actions: [], source: 'site:search' }
        return { ...results(site, rest), source: 'site:search' }
      case 'tools':
        return args.length ? null : { ...listTools(site), source: 'site:tools' }
      case 'tags':
        return args.length ? { ...pagesWithTag(site, rest), source: 'site:tag' } : { ...listTags(site), source: 'site:tags' }
      case 'tag':
        return args.length ? { ...pagesWithTag(site, rest), source: 'site:tag' } : { ...listTags(site), source: 'site:tags' }
      case 'cat':
      case 'read':
      case 'less': {
        if (!args.length) return null
        const page = findPage(site, rest)
        return page ? { ...catPage(page), source: 'site:cat' } : { blocks: [t(`No page "${rest}".`)], actions: [], source: 'site:cat' }
      }
      case 'open':
      case 'cd':
      case 'go':
      case 'goto': {
        if (!args.length || args.length > 6) return null
        if (PGP_VIEW_WORDS.has(args[0].toLowerCase())) return null // "go encrypt": a PGP screen
        if (/^(~|home|\/)$/.test(args[0])) return { blocks: [t('→ home')], actions: [], run: { type: 'goto', args: { url: '/' } }, source: 'site:open' }
        if (args[0] === '..') return { blocks: [t('→ up')], actions: [], run: { type: 'goto', args: { url: '..' } }, source: 'site:open' }
        const tool = findTool(site, rest)
        if (tool) return { blocks: [t(`→ ${tool.title}`)], actions: [], run: { type: 'goto', args: { url: tool.url } }, source: 'site:open' }
        const section = sectionOf(site, args[0])
        if (section && args.length === 1) return { blocks: [t(`→ ${section.name}/`)], actions: [], run: { type: 'goto', args: { url: section.url } }, source: 'site:open' }
        const page = findPage(site, rest)
        if (page) return { blocks: [t(`→ ${page.title}`)], actions: [], run: { type: 'goto', args: { url: page.url } }, source: 'site:open' }
        return { blocks: [t(`Nothing called "${rest}". Try "ls" or "grep ${rest}".`)], actions: [], source: 'site:open' }
      }
      case 'pwd':
      case 'whereami':
        return { blocks: [t(ctx.page?.title ? `${ctx.page.url || '/'} · ${ctx.page.title}` : ctx.page?.url || '/')], actions: [], source: 'site:pwd' }
      case 'forget':
        return { blocks: [], actions: [], run: { type: 'forget' }, source: 'site:forget' }
      default:
        return null
    }
  }

  const intercept = (raw, ctx) => {
    const text = String(raw).trim()
    const about = text.match(ABOUT)
    if (about) return { ...results(site, about[1]), source: 'site:search' }
    if (WHAT_TOOLS.test(text)) return { ...listTools(site), source: 'site:tools' }
    if (WHAT_ARTICLES.test(text)) return { blocks: [t('Latest on the site:'), links(latest(site))], actions: [], suggestions: ['tags', 'tools'], source: 'site:latest' }
    if (WHAT_SITE.test(text)) {
      return {
        blocks: [
          t('codref.org: notes, articles and browser tools by Davide Dal Farra. I\'m GHOST, a set of local rules (not an AI): I search the site, open pages and tools, and know PGP inside out.'),
          ...(ctx.page?.title ? [t(`You are on: ${ctx.page.title}`)] : [])
        ],
        actions: [],
        suggestions: ['tools', 'articles', 'What is PGP?', 'help'],
        source: 'site:about'
      }
    }
    return null
  }

  const fallback = (raw) => {
    const terms = contentTerms(normalize(raw))
    if (!terms.length || expandQuery(site.index, terms).size / terms.length < FALLBACK_COVERAGE) return null
    const hits = searchSite(site, raw, 5)
    if (!hits.length) return null
    return { blocks: [t('Not something I can answer, but the site has:'), links(hits)], actions: [], suggestions: ['help'], source: 'site:fallback' }
  }

  return {
    id: 'site',
    site,
    command,
    intercept,
    fallback,
    help: () => [
      ['ls [section]', 'sections, or the pages in one'],
      ['articles [words]', 'latest articles, or search them'],
      ['grep <words>', 'search the site'],
      ['tags · tag <name>', 'browse by tag'],
      ['tools', 'the browser tools'],
      ['open <page|tool>', 'go there'],
      ['cat <page>', 'summary of a page'],
      ['forget', 'wipe this conversation from the tab']
    ],
    greeting: (ctx) => ({
      blocks: ctx.host ? [] : [t('I search and open anything on codref.org, and walk you through the PGP tool. Try "ls", "tools", or ask a question.')],
      suggestions: ctx.host ? [] : ['tools', 'articles', 'What is PGP?']
    }),
    completions: () => [
      'ls', 'articles', 'grep', 'tags', 'tag', 'tools', 'open', 'cat', 'pwd', 'forget',
      ...site.sections.map((section) => section.name),
      ...site.tools.map((tool) => tool.slug)
    ]
  }
}
