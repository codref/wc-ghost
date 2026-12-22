// Page → typed passages ("units"), grouped by section. Works on any DOM (browser or jsdom).
//
//   unit = { i, type, text, section, heading, headingPath, pos, first, sentences, lang?, el }
//   type   'heading' | 'para' | 'item' | 'code' | 'quote'
//   section  index into page.sections; every heading opens one, text before the first heading is
//            section 0 under the page title
import { contentTerms, normalize } from '../assistant/features.js'
import { withConcepts } from './synonyms.js'

const termsOf = (text) => contentTerms(withConcepts(normalize(text)))

const BLOCKS = 'h1,h2,h3,h4,p,li,pre,blockquote,dt,dd,table'
const clean = (text) => String(text || '').replace(/\s+/g, ' ').trim()

/** Sentence split that keeps "e.g.", version numbers and paths together. */
export function sentences(text) {
  const out = []
  for (const piece of String(text).split(/(?<=[.!?])\s+/)) {
    const last = out[out.length - 1]
    // rejoin after an abbreviation, or when the next piece doesn't start like a sentence
    if (last && (/\b(e\.g|i\.e|etc|vs|approx|ca|cf)\.$/i.test(last) || !/^[\p{Lu}\d(“"'`]/u.test(piece))) out[out.length - 1] = `${last} ${piece}`
    else if (piece.trim()) out.push(piece.trim())
  }
  return out
}

const codeText = (pre) => {
  // Hugo highlights line by line (<span style=display:flex>): keep the newlines
  const lines = [...pre.querySelectorAll('code > span')]
  return lines.length ? lines.map((line) => line.textContent.replace(/\n$/, '')).join('\n') : pre.textContent
}

/**
 * @param {Element} root   the article element (e.g. article.content)
 * @param {{title?: string}} meta
 */
export function parsePage(root, meta = {}) {
  const title = clean(meta.title || root.querySelector('h1')?.textContent || '')
  const sections = [{ i: 0, heading: title, level: 1, path: [title], start: 0 }]
  const units = []
  const stack = [{ level: 1, text: title }]
  let section = 0
  const lists = new Map() // <ul>/<ol>/<dl> element → list id, so an item can bring its siblings

  const add = (type, text, el, extra = {}) => {
    text = type === 'code' ? String(text).replace(/\s+$/, '') : clean(text)
    if (!text) return
    const s = sections[section]
    units.push({
      i: units.length,
      type,
      text,
      section,
      heading: s.heading,
      headingPath: s.path,
      sentences: type === 'para' || type === 'item' || type === 'quote' ? sentences(text) : [text],
      el,
      ...extra
    })
  }

  for (const el of root.querySelectorAll(BLOCKS)) {
    // nested blocks are read through their outermost block only (li > p, blockquote > p, li > pre)
    const outer = el.parentElement?.closest(BLOCKS)
    if (outer && root.contains(outer) && !/^H[1-4]$/.test(el.tagName)) {
      if (!(el.tagName === 'PRE' && outer.tagName === 'LI')) continue
    }
    const tag = el.tagName
    if (/^H[1-4]$/.test(tag)) {
      const level = Number(tag[1])
      const text = clean(el.textContent)
      if (level === 1 && units.length === 0) continue // the page title
      while (stack.length > 1 && stack[stack.length - 1].level >= level) stack.pop()
      stack.push({ level, text })
      section = sections.length
      sections.push({ i: section, heading: text, level, path: stack.slice(1).map((item) => item.text), start: units.length })
      add('heading', text, el, { level })
    } else if (tag === 'PRE') {
      const lang = el.querySelector('code')?.getAttribute('data-lang') || ''
      add('code', codeText(el), el, { lang })
    } else if (tag === 'LI' || tag === 'DT' || tag === 'DD') {
      // text of the item without nested code blocks (they become their own unit)
      const copy = el.cloneNode(true)
      copy.querySelectorAll('pre, ul, ol').forEach((node) => node.remove())
      const list = el.parentElement
      if (!lists.has(list)) lists.set(list, lists.size)
      add('item', copy.textContent, el, { list: lists.get(list) })
    } else if (tag === 'BLOCKQUOTE') add('quote', el.textContent, el)
    else if (tag === 'TABLE') add('para', [...el.querySelectorAll('tr')].map((row) => row.textContent).join(' · '), el)
    else add('para', el.textContent, el)
  }

  const n = units.length || 1
  for (const unit of units) {
    unit.pos = unit.i / n
    unit.first = units.findIndex((other) => other.section === unit.section && other.type !== 'heading') === unit.i
    unit.terms = termsOf(unit.text)
    unit.headTerms = termsOf(unit.headingPath.join(' '))
    unit.leafTerms = termsOf(unit.heading)
  }
  for (const s of sections) s.units = units.filter((unit) => unit.section === s.i).map((unit) => unit.i)
  return { title, titleTerms: termsOf(title), sections, units }
}
