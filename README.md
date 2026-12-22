# wc-ghost

GHOST, the local assistant of codref.org, as a Vue 3 web component with no Quasar. It runs offline rules only: nothing you type leaves the tab.

- **Homepage:** `<wc-ghost mode="hero">` sits inline in the console panel. When it scrolls out of view it docks to the right edge. To escape the panel's `clip-path`, the element moves to `<body>` while docked and an anchor keeps its place in the page.
- **Every other page:** `<wc-ghost mode="tab">` shows a slim tab on the right edge (a round button on mobile). Ctrl/Cmd+K opens the side panel.
- **Site pack:** search, `ls`, `open`, `tags` and `tools` come from `/ghost-index.json`, which Hugo builds (`layouts/index.ghost.json` in the site).
- **PGP knowledge:** built in and available on every page. Keyring commands, tours and highlights need the PGP tool. On other pages GHOST takes you to `/tools/pgp/` and finishes the request there.
- **Conversation:** kept in `sessionStorage`, so it lives for this tab only. `forget` wipes it.

## Build

```
npm install
npm test
npm run build:site       # builds dist/ and installs it into codref-org/static/scripts/wc-ghost/
npm run eval:assistant   # intent routing report → docs/ghost-eval.json
npm run train:assistant  # retrain src/lib/assistant/model.json
```

`dist/wc-ghost.js` is the shell (about 42 KB gzipped). The engine and its classifier model are a separate chunk (about 270 KB gzipped), loaded when GHOST is first used, or right away in hero mode.

## Page API

`window.ghost` works whichever script loads first. Calls made before boot are queued in `window.ghost.q`.

```js
ghost.attachHost({ id: 'pgp', label, root: () => el, context: () => ({ entries, prefs, view, secrets, warnings }), run: (action) => {} })
ghost.detachHost('pgp'); ghost.refresh()
ghost.open(); ghost.close(); ghost.toggle(); ghost.say('tour encrypt')
ghost.registerTool({ name, description, inputSchema, annotations, execute })   // WebMCP-shaped, not mirrored yet
```

Knowledge packs (`src/lib/assistant/packs.js`) add commands, natural-language intercepts and a fallback search without touching the PGP intent ranking, so `eval:assistant` measures PGP routing exactly as before.

## Reading the open page (no LLM)

On an article (`article.content`), GHOST reads the page into passages and answers questions from them.
Every answer is text copied from the page, under the heading it comes from, with **Show in page**
(spotlight on the passage) and **Copy** for code. `tl;dr`, `outline`, `commands` and
`more on <section>` work too.

How it decides, all offline and in `src/lib/page/`:

| step | what | file |
| --- | --- | --- |
| passages | DOM → headings, paragraphs, list items, code, quotes, each with its heading path | `parse.js` |
| question | type (howto, command, define, why, list, where, fact, yesno) from hand rules; focus words | `question.js` |
| ranking | gradient-boosted trees over ~40 signals per (question, passage): BM25, heading match, proximity, passage type × question type… | `rank.js`, `cart.js` |
| answer or abstain | a second small boosted model: is the top passage right, or is the question for the PGP topics / site search? | `rank.js` (`answerFeatures`) |
| templates | the answer's shape per question type: steps + code, a whole list, the sentences with the question's words | `pagePack.js` |

The trees (`model.json`, about 6 KB gzipped) learn from questions **generated from the site's own
headings**, so retraining needs no labelling:

```bash
hugo --destination /tmp/site-out                      # in codref-org
npm run train:page -- --site /tmp/site-out
npm run eval:page -- --site /tmp/site-out             # writes docs/page-eval.json
```

Questions and pages use different words ("usb stick" vs "flash drive"), so `synonyms.js` holds about 90
groups of interchangeable tech terms. Any phrase of a group, in a passage or a question, adds the same
concept token to both. The original words stay, so a synonym can only add a match. To measure without
it, set `GHOST_NO_SYNONYMS=1` for both training and eval.

The eval holds out 5 articles. `corpus/eval.json` (51 hand-written questions) is the **validation** set:
`npm run tune:page -- --site …` sweeps training data and tree settings against it. `corpus/eval-fresh.json`
(22 questions, written later) is the **test** set, scored once on the chosen setting
(`npm run eval:page -- --site … --hand src/lib/page/corpus/eval-fresh.json`). `corpus/offpage.json`
has 24 off-topic questions.

Shipped setting (`PARAMS` in `scripts/train-page.mjs`):
- 300 depth-2 trees with row and feature subsampling (histogram training, about 10 s)
- synonym swaps in 40% of the generated questions
- no "style" features: heading level, section size, position and heading length let the trees learn how
  generated questions are built rather than what answers them

| right section at rank 1 | 51 (validation) | 22 fresh (test) |
| --- | --- | --- |
| BM25 only | 65% | 68% |
| BM25 + hand rules | 82% | **77%** |
| boosted trees, first version | 86% | 73% (top 3: 82%) |
| boosted trees, shipped | **88%** | 73% (top 3: **86%**) |
| boosted trees, no synonyms | 78% | 59% |

When the page pack isn't confident and nothing else answered, it **guesses, and says so**: "I'm not
sure this page answers that. The closest part:" with the passage and "Show me that part". The answer model
sorts each question into one of four outcomes:
- 0.7 or more: answers before the PGP topics.
- 0.45 or more: answers as the fallback.
- 0.2 or more: guesses, if the page knows at least half of the question's words.
- below 0.2: stays silent.

The 0.2 threshold was the lowest with no wrong guesses on the validation set.

When GHOST's PGP intents are torn between two topics, it normally asks "which one?". Before asking, it
lets the packs `contest` the question. The page answers instead if it is as sure as a fallback answer
(0.45 or more). At guess level, it adds an "On this page: <section>" button next to the two topics.

End to end, the whole engine on the page:

| | answered, right section | answered, wrong | guessed, right | guessed, wrong | page button in "which one?" | left to other layers |
| --- | --- | --- | --- | --- | --- | --- |
| 51 (validation) | 69% | 6% | 6% | 0% | 2% (right) | 18% |
| 22 fresh (test) | 45% | 5% | 5% | 5% | 0% | 41% |

Of 120 off-topic questions, the page answers 2, guesses 2 ("what time is it") and adds its button to
1 "which one?" ("import a public key" on the WhatsApp article). The two fresh questions still ending in a
plain "which one?" have a wrong best passage on the page (confidence 0.1), so staying out is right.

Caveats:
- Both sets are small: one question is 2 points (51) or 4.5 points (22). On the fresh set the hand rules
  still beat the trees at rank 1, by one question. Across all 73 questions the trees lead, 61 to 59.
- Adding body-sentence questions (`body` in `PARAMS`) and blending in the hand rules did not help on
  validation, so neither ships.
- Some synonym groups were added after seeing misses in the 51-question set.
- The answer-or-abstain model is cautious: rarely wrong, often silent.
- A question-type tree trained on the templates scored worse than the hand rules (77% vs 84%), so the rules ship.
