// Everything heavy (intents, knowledge, classifier model) behind one dynamic import.
export { createAssistant, greeting, respond } from './assistant/engine.js'
export { activePacks, registerPack, unregisterPack } from './assistant/packs.js'
export { ALL_VERBS } from './assistant/commands.js'
export { TARGETS, TOURS, TOUR_BY_ID } from './assistant/tours.js'
export { createSitePack } from './site/sitePack.js'
export { parsePage } from './page/parse.js'
export { createPagePack } from './page/pagePack.js'
