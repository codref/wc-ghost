import { afterEach, describe, expect, it } from 'vitest'
import { createAssistant } from './engine.js'
import { registerPack, unregisterPack } from './packs.js'

// "import a public key" sits between two PGP topics: GHOST asks "which one?"
const TORN = 'import a public key'

describe('contest hook', () => {
  afterEach(() => unregisterPack('t'))
  const assistant = createAssistant()

  it('without packs, a torn question is a clarify', () => {
    expect(assistant.respond(TORN, { host: null }, {}).source).toBe('clarify')
  })

  it('a pack option becomes one more button of the question', () => {
    registerPack({ id: 't', contest: () => ({ option: { label: 'On this page: X', text: 'more on X' } }) })
    const response = assistant.respond(TORN, { host: null }, {})
    expect(response.source).toBe('clarify')
    expect(response.actions.at(-1)).toMatchObject({ label: 'On this page: X', type: 'say', args: { text: 'more on X' } })
    expect(response.actions.length).toBe(3)
  })

  it('a sure pack answers instead of asking', () => {
    registerPack({ id: 't', contest: () => ({ blocks: [{ type: 'text', text: 'from the page' }], source: 'page:contest:fact' }) })
    const response = assistant.respond(TORN, { host: null }, {})
    expect(response.source).toBe('page:contest:fact')
    expect(response.blocks[0].text).toBe('from the page')
  })
})
