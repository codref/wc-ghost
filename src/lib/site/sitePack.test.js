import { afterEach, describe, expect, it } from 'vitest'
import { createAssistant, greeting } from '../assistant/engine.js'
import { registerPack, unregisterPack } from '../assistant/packs.js'
import { createSitePack, searchSite } from './sitePack.js'

const INDEX = {
  sections: [
    { name: 'rated-d', title: 'Rated-D', url: '/rated-d/', count: 2 },
    { name: 'tools', title: 'Tools', url: '/tools/', count: 2 }
  ],
  tags: [{ name: 'linux', count: 2 }, { name: 'wayland', count: 1 }],
  tools: [
    { title: 'Online PGP encrypt, decrypt and sign tool', url: '/tools/pgp/', summary: 'PGP in the browser' },
    { title: 'What is my IP', url: '/tools/myip/', summary: 'Your public IP' }
  ],
  pages: [
    { title: 'Deploy Wayland on Arch Linux', url: '/rated-d/deploy-wayland-linux-arch/', section: 'rated-d', summary: 'Sway, wlroots and a compositor setup.', tags: ['linux', 'wayland'], date: '2024-05-01' },
    { title: 'Enable BTLE on Linux', url: '/rated-d/how-to-enable-btle-on-linux/', section: 'rated-d', summary: 'Bluetooth low energy with bluez.', tags: ['linux'], date: '2023-01-01' }
  ]
}

const ghost = createAssistant()
const ask = (text, ctx = { host: null }, state = {}) => ghost.respond(text, ctx, state)

describe('site pack', () => {
  afterEach(() => unregisterPack('site'))

  it('searches pages by title, tags and summary', () => {
    const pack = createSitePack(INDEX)
    expect(searchSite(pack.site, 'wayland')[0].url).toBe('/rated-d/deploy-wayland-linux-arch/')
    expect(searchSite(pack.site, 'bluetooth')[0].url).toBe('/rated-d/how-to-enable-btle-on-linux/')
  })

  it('answers natural-language site questions before PGP intents', () => {
    registerPack(createSitePack(INDEX))
    const response = ask('articles about wayland')
    expect(response.source).toBe('site:search')
    expect(response.blocks.find((block) => block.type === 'links').rows[0].url).toBe('/rated-d/deploy-wayland-linux-arch/')
  })

  it('lists sections with ls when no keyring is attached, keys when it is', () => {
    registerPack(createSitePack(INDEX))
    expect(ask('ls').source).toBe('site:ls')
    expect(ask('ls', { host: 'pgp', entries: [] }).source).toBe('command:keys')
  })

  it('opens tools and pages, but leaves PGP screens to the keyring commands', () => {
    registerPack(createSitePack(INDEX))
    expect(ask('open pgp').run).toEqual({ type: 'goto', args: { url: '/tools/pgp/' } })
    expect(ask('open wayland').run.args.url).toBe('/rated-d/deploy-wayland-linux-arch/')
    expect(ask('go encrypt', { host: 'pgp' }).source).toBe('command:go')
  })

  it('falls back to site search for out-of-scope input', () => {
    registerPack(createSitePack(INDEX))
    const response = ask('sway compositor wlroots')
    expect(response.source).toBe('site:fallback')
  })

  it('adds site rows to help and site starters to the greeting', () => {
    registerPack(createSitePack(INDEX))
    expect(JSON.stringify(ask('help').blocks)).toContain('grep <words>')
    const hello = greeting({ host: null })
    expect(hello.suggestions).toContain('tools')
    expect(hello.suggestions).not.toContain('status')
  })
})

describe('host gating', () => {
  it('hands keyring commands off to the PGP tool when it is not on the page', () => {
    const response = ask('keys')
    expect(response.source).toBe('handoff:keys')
    expect(response.actions[0]).toMatchObject({ type: 'goto', args: { url: '/tools/pgp/', resume: 'keys', host: 'pgp' } })
  })

  it('still answers PGP knowledge questions anywhere', () => {
    expect(ask('What is PGP?').source).toMatch(/^topic:/)
  })

  it('keeps the standalone behaviour when ctx.host is not given', () => {
    expect(ghost.respond('keys', {}, {}).source).toBe('command:keys')
  })
})
