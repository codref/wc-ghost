import { describe, expect, it } from 'vitest'
import { parsePage, sentences } from './parse.js'
import { predictGBDT, predictTree, trainGBDT, trainTree } from './cart.js'
import { analyzeQuestion, rulesQtype } from './question.js'
import { createPagePack } from './pagePack.js'
import { concepts, conceptToken, GROUPS } from './synonyms.js'

const ARTICLE = `
<article class="content">
  <h1 class="title">How to deploy Wayland on a new Arch Linux</h1>
  <p>This post is a personal reminder. Arch is stable, so I always forget how to start from zero.</p>
  <h2 id="install-yay">Install yay</h2>
  <p>Yay is an AUR helper: it builds packages from the Arch User Repository.</p>
  <div class="highlight"><pre><code data-lang="bash"><span>pacman -S --needed git base-devel
</span><span>git clone https://aur.archlinux.org/yay-bin.git
</span></code></pre></div>
  <h2 id="install-gdm">Install GDM</h2>
  <p>GDM is the GNOME display manager, the login screen you see at boot.</p>
  <div class="highlight"><pre><code data-lang="bash"><span>sudo pacman -S gdm
</span><span>sudo systemctl enable gdm
</span></code></pre></div>
  <h2 id="packages">Useful packages</h2>
  <ul><li>alacritty, a fast terminal</li><li>waybar, the status bar</li><li>wofi, the launcher</li></ul>
  <h2 id="why">Why Wayfire</h2>
  <p>I picked Wayfire because it is light and the config file is a plain ini, so it is easy to keep in git.</p>
</article>`

const load = () => {
  document.body.innerHTML = ARTICLE
  return parsePage(document.querySelector('article.content'))
}

describe('parsePage', () => {
  it('splits an article into typed passages under their headings', () => {
    const page = load()
    expect(page.title).toBe('How to deploy Wayland on a new Arch Linux')
    expect(page.sections.map((s) => s.heading)).toEqual([page.title, 'Install yay', 'Install GDM', 'Useful packages', 'Why Wayfire'])
    const types = page.units.map((unit) => unit.type)
    expect(types.filter((type) => type === 'code')).toHaveLength(2)
    expect(types.filter((type) => type === 'item')).toHaveLength(3)
    const code = page.units.find((unit) => unit.type === 'code')
    expect(code.text).toBe('pacman -S --needed git base-devel\ngit clone https://aur.archlinux.org/yay-bin.git')
    expect(code.lang).toBe('bash')
    expect(code.heading).toBe('Install yay')
    expect(page.units[0].heading).toBe(page.title) // the intro sits under the title
    expect(page.units.every((unit) => unit.el)).toBe(true)
  })

  it('splits sentences without breaking abbreviations', () => {
    expect(sentences('Use a helper, e.g. yay. It builds packages. Done!')).toEqual(['Use a helper, e.g. yay.', 'It builds packages.', 'Done!'])
  })
})

describe('trees', () => {
  it('a CART tree learns a two-feature rule', () => {
    const X = []
    const y = []
    for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) for (let k = 0; k < 5; k++) {
      X.push([a, b])
      y.push(a && !b ? 1 : 0)
    }
    const tree = trainTree(X, y, { nClasses: 2, minLeaf: 1 })
    expect(predictTree(tree, [1, 0])).toBe(1)
    expect(predictTree(tree, [1, 1])).toBe(0)
    expect(predictTree(tree, [0, 0])).toBe(0)
  })

  it('boosted trees separate a threshold', () => {
    const X = Array.from({ length: 200 }, (_, i) => [i / 200, (i * 7) % 3])
    const y = X.map(([x]) => (x > 0.6 ? 1 : 0))
    const model = trainGBDT(X, y, { trees: 30, depth: 2, minLeaf: 5 })
    expect(predictGBDT(model, [0.9, 1])).toBeGreaterThan(0)
    expect(predictGBDT(model, [0.2, 1])).toBeLessThan(0)
  })
})

describe('questions', () => {
  it('rules and the shipped tree read the question type', () => {
    expect(rulesQtype('why use torrent')).toBe('why')
    expect(rulesQtype('how do I install yay')).toBe('howto')
    expect(rulesQtype('what is gdm')).toBe('define')
    const q = analyzeQuestion('How do I install yay?')
    expect(q.focus).toBe('install yay')
    expect(q.verb).toBe('install')
  })
})

describe('page pack', () => {
  it('answers a how-to with the section code and a reveal action', () => {
    const page = load()
    const pack = createPagePack(page)
    const found = pack.search('how do I enable gdm at boot')
    expect(found.best.unit.heading).toBe('Install GDM')
    const response = pack.fallback('how do I enable gdm at boot', { host: null }) || pack.intercept('how do I enable gdm at boot', { host: null })
    expect(response.source).toMatch(/^page:/)
    expect(response.blocks.some((block) => block.type === 'code' && block.text.includes('systemctl enable gdm'))).toBe(true)
    const reveal = response.actions.find((action) => action.type === 'reveal')
    expect(page.units[reveal.args.unit].heading).toBe('Install GDM')
    expect(response.actions.some((action) => action.type === 'copy-text')).toBe(true)
  })

  it('tl;dr, outline and commands', () => {
    const pack = createPagePack(load())
    const ctx = { host: null }
    expect(pack.intercept('tl;dr', ctx).source).toBe('page:summary')
    const outline = pack.intercept('outline', ctx)
    expect(outline.blocks[1].rows.map((row) => row.title)).toContain('Install GDM')
    expect(outline.blocks[1].rows[0].url).toMatch(/^#unit-\d+$/)
    const commands = pack.intercept('commands', ctx)
    expect(commands.blocks.filter((block) => block.type === 'code')).toHaveLength(2)
    expect(pack.intercept('more on Useful packages', ctx).blocks.length).toBeGreaterThan(1)
  })

  it('quotes the page and stays out of the way elsewhere', () => {
    const pack = createPagePack(load())
    const ctx = { host: null }
    const why = pack.fallback('why wayfire', ctx) || pack.intercept('why wayfire', ctx)
    expect(why.blocks.find((block) => block.type === 'quote').text).toMatch(/because it is light/)
    expect(pack.intercept('tl;dr', { host: 'pgp' })).toBeNull()
    expect(pack.fallback('how do I encrypt a message for bob', ctx)).toBeNull()
  })
})

describe('maybe answers', () => {
  it('below the answer threshold, a guess is said as one and points at the passage', () => {
    const page = load()
    // thresholds forced so that any match is a guess
    const pack = createPagePack(page, undefined, { fallback: 1.01, maybe: 0 })
    const response = pack.fallback('gdm at boot', { host: null })
    expect(response.source).toBe('page:maybe')
    expect(response.blocks[0].text).toMatch(/not sure/i)
    expect(response.title).toMatch(/guess/)
    const reveal = response.actions.find((action) => action.type === 'reveal')
    expect(page.units[reveal.args.unit].heading).toBe('Install GDM')
  })

  it('no guess when the page lacks most of the words', () => {
    const pack = createPagePack(load(), undefined, { fallback: 1.01, maybe: 0 })
    expect(pack.fallback('quarterly revenue forecast spreadsheet', { host: null })).toBeNull()
  })
})

describe('synonyms', () => {
  it('names the same concept for different phrasings, by stem', () => {
    const usb = GROUPS.findIndex((group) => group.includes('flash drive'))
    expect(concepts('write it to a USB stick').map((c) => c.token)).toContain(conceptToken(usb))
    expect(concepts('Burn the image on an USB flash drives').map((c) => c.token)).toContain(conceptToken(usb))
    expect(concepts('nothing related here')).toEqual([])
  })

  it('lets a question find a passage that uses other words', () => {
    const pack = createPagePack(load())
    expect(pack.search('which login screen does it use').best.unit.heading).toBe('Install GDM')
    expect(pack.search('greeter').known).toBe(1) // the page never says "greeter": it is known through gdm / display manager
    expect(pack.search('greeter').best.unit.heading).toBe('Install GDM')
  })
})
