# GHOST: a conversational assistant with no language model

**Heuristic, deterministic, in-browser intent understanding for a client-side PGP tool**

*Technical report, wc-pgp, December 2026. All numbers come from `docs/ghost-eval.json`, produced by `npm run eval:assistant`.*

---

## Abstract

ONLINE PGP (package `wc-pgp`) is a browser-only OpenPGP tool. Its main promise is that keys and plaintext never leave the tab. We wanted a built-in assistant, GHOST, that *feels* conversational: it understands paraphrases and typos, remembers the last few turns, asks when it isn't sure, and refers to "it" and "the second one". We wanted that without a language model, without network calls, and without ever generating advice that could be wrong about cryptography.

We describe the design: a small pipeline of classic techniques, each of them old and well understood, combined so that the result behaves more like a modern assistant than the sum of its parts would suggest:

- entity masking
- domain-vocabulary spelling correction
- a fastText-style hashed n-gram classifier trained at build time
- BM25 retrieval with fuzzy query expansion
- context priors
- a utility-driven run / clarify / abstain decision
- a small explicit dialogue state

The model ships as a 203 KB (gzipped) JSON file and classifies an input in about 0.4 ms. On a held-out test set, top-1 routing accuracy goes from **54.0% to 85.6%** compared with the original rule cascade. **89.3%** of inputs are handled usefully: answered correctly, or answered with a clarifying question that contains the right answer. Confidently wrong answers on in-scope questions drop from **15.3% to 4.0%**. All answers are still written by humans; the system only chooses which one to give.

---

## 1. The problem

A PGP tool is a bad place for a chatbot:

- **Privacy is the product.** The page claims that nothing you type leaves the tab. Sending questions to a hosted model would break that claim. Shipping a local LLM means hundreds of MB of weights and a supply-chain question nobody can answer in a code review.
- **Wrong answers are dangerous.** A generative model that confidently invents how revocation works, or suggests pasting a private key somewhere, does real harm. In this domain, a fluent wrong answer is worse than "I don't know".
- **Users ask in their own words.** "Can the shortener read my message?", "my keys vanished", "ecnrypt to erin". Users don't read documentation, they type.

So the requirements were:

1. **Retrieval, not generation.** Every answer is written and reviewed by a person. The system decides *which* answer to give and *which screen* to open; it never writes prose.
2. **Local and deterministic.** Same input, same keyring, same state → same output, byte for byte. No network, no randomness at runtime.
3. **Small.** Tens or hundreds of KB, not MB.
4. **Inspectable.** For every decision, you can see why it was made.
5. **Extensible by a non-ML engineer.** Adding a capability means writing a handler and some example sentences.

"Transformer-like" here refers to the **experience** (paraphrase and typo tolerance, context, memory, clarification), not the architecture.

## 2. Where we started

The first GHOST was a cascade of hand-written rules:

```
armor? → greeting? → command grammar? → tour / "where is"? →
  SITUATIONS (ordered regexes, first match wins) →
  TOPICS (hand-weighted keyword phrases, best score ≥ 3) → fallback
```

It was safe and predictable. As features were added, four structural problems appeared:

| Problem | Symptom |
|---|---|
| **Order decides.** | A new situation regex quietly takes over phrasings meant for an older one. |
| **No generalisation.** | "Make it so only Bob can read this" fails unless somebody wrote that regex. |
| **No typo tolerance.** | "decrpt", "baxkup", "sgnature" all miss. |
| **No memory.** | "Encrypt something" → "Who for?" → "erin" fails, because every turn starts from zero. |

On the evaluation set described in §8, this cascade answers **54.0%** of unseen inputs correctly. Worse, it answers **15.3%** of in-scope inputs *confidently wrong*.

## 3. Architecture

```mermaid
flowchart TD
  IN[user input] --> ARM{PGP armor?}
  ARM -- yes --> ROUTE[route block, never echo it]
  ARM -- no --> TITLE{exact intent title?}
  TITLE -- yes --> H
  TITLE -- no --> REF[resolve references<br/>'delete it' → 'delete 0x…']
  REF --> CMD{command grammar?}
  CMD -- yes --> RUNCMD[run command]
  CMD -- no --> DLG{dialogue move?<br/>ordinal / yes / no / more}
  DLG -- yes --> MOVE[act on previous turn]
  DLG -- no --> NAV{tour / where-is?}
  NAV -- no --> NLU
  subgraph NLU[intent ranking]
    N1[normalize] --> N2[mask entities] --> N3[spell-correct]
    N3 --> C[classifier P]
    N3 --> B[BM25 L]
    N1 --> R[regex boost R]
    N1 --> K[keywords K]
    C & B & R & K --> S["s = (wP·P + wL·L + wR·R + wK·K) × prior"]
  end
  NLU --> SLOT{pending slot<br/>and short answer?}
  SLOT -- yes --> FILL[fill slot]
  SLOT -- no --> DEC{decide}
  DEC -- run --> H[best handler that accepts]
  DEC -- clarify --> ASK[Did you mean A or B?]
  DEC -- none --> FB[fallback + near-miss suggestions]
```

Exact layers come first: armor detection, intent titles, the command grammar, ordinals and confirmations, and tour/highlight requests. They have essentially perfect precision and must never be overridden by a probabilistic guess. Statistics only handle free text.

The whole thing is one pure function:

```js
respond(input, { entries, prefs, view }, state) → { blocks, actions, run?, source, state: nextState }
```

`state` is plain data that the UI keeps in memory and hands back on the next turn. Nothing is hidden in module variables, so any conversation can be replayed in a test.

### 3.1 Intents

Every free-text capability is an **intent**: an id, display title, training examples, optional high-precision regex, and a handler.

```js
{ id: 'situation:write-to', title: 'I want to send a secret message',
  examples: ['send an encrypted message to bob', 'only bob should read this', …],
  boost: /…regex…/, fill: (answer, ctx) => …, handle: (text, ctx) => response | null }
```

There are 39 *topics* (static, reviewed knowledge answers) and 9 *situations* (handlers that read the keyring: "write to Dave" finds Dave's key and preselects it). A handler may **decline** by returning `null`. For example, "how do I encrypt?" scores for `write-to` but names no recipient, so `write-to` declines and the next candidate, a how-to topic, answers. Declining is a cheap way to encode exceptions without fighting over ordering.

## 4. The text pipeline

### 4.1 Normalization

Lowercase, strip punctuation except `@ . ' - + ?`, and expand a dozen abbreviations (`msg`, `pubkey`, `pwd`, `wanna`…).

### 4.2 Entity masking

Names, emails and key IDs carry no intent. "Send it to *erin*" and "send it to *zoe*" mean the same thing. If names stay in the training data, the classifier learns that the token `erin` predicts *write-to*. In our first run a bare "erin" was routed confidently to `write-to`, with no question pending.

Both training and runtime therefore replace:

- emails → `someone`
- hex key IDs → `somekey`
- known first names → `someone`

At runtime the "known names" are the training names plus the name words of the user's keyring, **unless** a name word is also domain vocabulary. A contact called "Key Backup" must not turn "backup" into "someone".

Masking applies only to the text the scorers see. Handlers receive the original input, so they can still extract "erin" and look her up.

### 4.3 Spelling correction against the domain

A general-purpose spellchecker would "fix" `ed25519` and `gpg`. Instead we correct only against GHOST's own vocabulary: every word in the training examples, intent titles and legacy keywords. A word that is not in that vocabulary is replaced by the most frequent vocabulary word within optimal-string-alignment (Damerau–Levenshtein) distance 1, or 2 for words of 8+ letters. Words shorter than 4 letters, and anything containing digits, `@` or `.`, are left alone.

```
"what are the steps to decrpt"          → "… decrypt"
"someone snet me an encrypted email"    → "… sent …"
"is it ok to leave the passphrase emppty" → "… empty"
```

This is Norvig's 2007 corrector restricted to a closed vocabulary. The restriction is what makes it safe: the corrector can only move a word *towards* something GHOST understands.

### 4.4 Features and the hashing trick

Each (masked, corrected) text becomes a set of string features:

- `w:<stem>`: every word, through a tiny suffix stemmer (`encrypting`, `encrypted` → `encrypt`). Stopwords are **kept**, because "*my* key" and "*their* key" mean different things.
- `b:<stem>_<stem>`: adjacent word pairs.
- `c:<gram>`: character 3- and 4-grams of each word with boundary marks (`<ke`, `key>`). These carry the typo tolerance the corrector misses.

Features are hashed with 32-bit FNV-1a into 2¹⁵ buckets (Weinberger et al., 2009). There is no vocabulary to ship, and unseen words still land somewhere. Collisions are tolerated, as in fastText.

The same module (`features.js`) is imported by the build-time trainer and the browser runtime, so training and serving cannot drift apart. Its `FEATURIZER_VERSION` is part of the model hash.

## 5. Four signals

### 5.1 The classifier (Tier B)

This follows the supervised fastText architecture (Joulin et al., 2016): average the embeddings of the input's hashed features, then apply a linear softmax layer.

$$h = \frac{1}{|F|}\sum_{f\in F} E_f \in \mathbb{R}^{16},\qquad P(y\mid x) = \operatorname{softmax}(W h + b)$$

- **Labels:** 48 intents plus `none` (out of scope).
- **Training data:** 852 hand-written intent examples (about 18 per intent) plus 46 out-of-scope sentences, 898 in total.
- **Augmentation:** each example also gets one copy with a deterministic keyboard typo (adjacent swap, drop, double, or fat-finger neighbour), giving 1,772 samples.
- **Optimisation:** plain SGD on cross-entropy with linearly decaying learning rate (0.5 → 0), 40 epochs, output layer initialised to zero. Embeddings start uniform in ±1/d from a seeded mulberry32 PRNG, and samples are shuffled with the same PRNG. Training takes about 0.4 s in Node with no dependencies.
- **Determinism:** two runs produce byte-identical `model.json`. The file carries a `corpusHash` (FNV-1a over examples, featurizer version and hyperparameters), and a unit test fails if someone edits the examples without retraining.
- **Size:** only the 9,255 buckets that training actually touched are stored. Each embedding row is int8-quantised with a per-row float scale; the output layer stays float32. The result is 271 KB of JSON, **203 KB gzipped**, imported directly into the bundle.

Inputs made of unseen n-grams average zero vectors into the hidden state. That produces a flat, low-confidence distribution, which is the behaviour we want for out-of-domain text.

### 5.2 BM25 with fuzzy expansion

Each intent becomes one document (its title plus all its examples, masked and stemmed, without stopwords), scored with Okapi BM25 (k₁ = 1.2, b = 0.75; Robertson & Zaragoza, 2009). A query term missing from the index vocabulary is expanded to the most similar vocabulary term by character-trigram Jaccard similarity (≥ 0.45), weighted by that similarity. BM25 is a second opinion from a different model family. It is strong on rare, specific words (`brainpool`, `clearsign`), which the classifier only sees a few times.

### 5.3 Regex boosts and legacy keywords

The old hand-written signals are kept, but demoted. A topic's or situation's regex adds a binary **R**. Its old weighted keyword table adds **K**, squashed to [0, 1). They no longer decide on their own; they vote.

### 5.4 The blend

$$s_i = \big(w_P P_i + w_L \tfrac{L_i}{L_i + 6} + w_R R_i + w_K \tfrac{K_i}{K_i + 6}\big)\times \pi_i$$

with tuned weights w_P = 0.35, w_L = 0.35, w_R = 0.1, w_K = 0.2.

The **context prior** π multiplies three small boosts:

- ×1.1 when the intent belongs to the screen the user is on
- ×1.15 for knowledge topics when the input is phrased as a question ("what / why / explain…")
- ×1.1 for topics related to the topic just discussed

In transformer terms this is a crude, hand-written form of attention to context.

## 6. Deciding: run, clarify, or say "I don't know"

Ranking is only half the problem. The other half is **when not to answer**.

```
none wins, or top < 0.20, or domain coverage < 25%  → fallback ("didn't get it")
top ≥ 0.55                                           → run
top ≥ 0.25 and lead over runner-up ≥ 0.08            → run
runner-up ≥ 0.20 and lead < 0.08                     → "Did you mean A or B?"
```

**Domain coverage** is the share of the input's content words that appear anywhere in GHOST's vocabulary. "How deep is the ocean" has zero coverage and is rejected even if the classifier makes a weak guess.

"Run" tries the candidates in order, so a handler that declines hands over to the next one.

### 6.1 Tuning against user utility, not accuracy

Tuning thresholds for accuracy alone pushed the system to never ask clarifying questions: a clarification never counts as "correct". We tune for a simple **utility** score instead:

| Outcome (in-scope input) | Utility |
|---|---|
| right answer | 1.0 |
| clarifying question that contains the right answer (one extra click) | 0.7 |
| "didn't get it", with suggestions | 0.2 |
| clarifying question without the right answer | 0.1 |
| confidently **wrong** answer | 0.0 |

Out-of-scope inputs score 1 only if they fall back. The ordering *wrong < don't know < clarify < right* reflects the threat model in §1: in a crypto tool, a fluent wrong answer is the worst outcome.

Weights and thresholds are chosen by grid search (108 weight combinations, then 168 threshold combinations) **on the dev split only** (§8.1).

## 7. Dialogue state

The state is about ten fields of plain data:

```js
{ turn, lastIntent, lastTopic, shownTopics[], pending: { intent, slot } | null,
  entities: [keyIds…], lastActions: [buttons offered…], primary }
```

From that, five behaviours that make the assistant feel attentive:

| Behaviour | Example | Mechanism |
|---|---|---|
| **Slot filling** | "encrypt something" → *Who is it for?* → "erin" | A handler returns `ask: 'recipient'`. A short next input fills the slot, **unless** the ranker confidently recognises a different intent ("what is a fingerprint" abandons the slot). |
| **References** | "show erin@example.com" → "delete it" | Key IDs mentioned in the last answer (actions, key lists, suggestions) become `entities`. "it / that one / the second / him / her" after an action verb are rewritten to `0x<id>`, and the exact command grammar takes it from there. |
| **Ordinals and confirmation** | "the second", "yes" | Re-run a button from `lastActions`. "yes" runs the answer's primary action. |
| **Follow-ups** | "what is pgp" → "why?" → "tell me more" | Walk the current topic's `related` graph, skipping topics already shown. |
| **Cancel** | "never mind" | Clear the pending slot. |

Privacy constraint: the state **never contains armored PGP text**. Buttons that carry an armored block are not remembered, and a test asserts it. The state lives in memory next to the transcript and disappears with the tab.

## 8. Evaluation

### 8.1 Method

- **Held-out data** (`corpus/eval.jsonl`), never used for training; a leakage guard checks every sentence against the training set:
  - *paraphrase*: 180 hand-written rewordings, about 4 per intent
  - *typo*: the same 180 with one deterministic synthetic typo each, using a different seed from training augmentation
  - *oos*: 30 out-of-scope sentences, which must fall back
  - *legacy*: the 24 routing cases from the original unit tests, as a regression check
- **Split:** every sentence goes to *dev* or *test* by FNV-1a hash parity. Tuning and error analysis looked only at dev. The tables below quote **test** (205 sentences).
- **End-to-end:** each sentence goes through the full `respond()` with a fixed keyring (one identity, two contacts), so commands, titles, handlers that decline, and clarifications all count.
- **Baselines and ablations:** the original cascade; each signal on its own; the full blend with one component removed. Each configuration gets its own thresholds tuned on dev, so no ablation is penalised for using someone else's thresholds.
- **Seed variance:** the classifier is retrained with 5 different seeds and the test split re-evaluated.

### 8.2 Results (test split)

| System | Paraphrase | Typo | Out of scope | Legacy | **All: accuracy** | **All: useful** | Utility |
|---|---:|---:|---:|---:|---:|---:|---:|
| Legacy cascade | 55.4 | 40.7 | 100.0 | 100.0 | 54.0 | 54.0 | 60.3 |
| Keywords + regex only (new decision layer) | 51.5 | 51.6 | 100.0 | 100.0 | 56.7 | 57.7 | 63.3 |
| BM25 + fuzzy expansion only | 68.3 | 61.5 | 61.5 | 90.0 | 66.0 | 79.5 | 77.4 |
| Classifier only, no typo augmentation | 86.1 | 81.3 | 69.2 | 100.0 | 83.7 | 83.7 | 84.3 |
| Classifier only | 82.2 | 76.9 | 53.8 | 100.0 | 79.1 | 81.9 | 82.8 |
| Combined, no spelling correction | **88.1** | 75.8 | 46.2 | 100.0 | 80.9 | 88.4 | 86.7 |
| Combined, no entity masking | **88.1** | **84.6** | 69.2 | 100.0 | **86.0** | **90.7** | **90.0** |
| Combined, no context priors | **88.1** | **84.6** | 69.2 | 100.0 | **86.0** | **90.7** | **90.0** |
| **Combined (shipped)** | 87.1 | **84.6** | 69.2 | 100.0 | 85.6 | 89.3 | 89.1 |

*"Useful" = correct, or a clarifying question that contains the correct answer. Percentages; n = 101 / 91 / 13 / 10 / 215.*

**Error profile (test, all 215):**

| System | Correct | Clarify (hit) | Clarify (miss) | Fallback | **Wrong** | Wrong rate, in-scope |
|---|---:|---:|---:|---:|---:|---:|
| Legacy cascade | 116 | 0 | 0 | 68 | 31 | 15.3% |
| Classifier only | 170 | 6 | 1 | 19 | 19 | 6.4% |
| Combined (shipped) | 184 | 8 | 2 | 9 | **12** | **4.0%** |

**Seed variance** (5 classifier seeds, test split, mean ± std):

| System | Paraphrase | Typo | All: accuracy | Utility |
|---|---:|---:|---:|---:|
| Classifier only, no augmentation | 84.8 ± 1.2 | 78.9 ± 0.8 | 82.0 ± 0.6 | 82.8 ± 0.7 |
| Classifier only | 83.0 ± 1.0 | 78.7 ± 2.8 | 80.7 ± 1.4 | 83.9 ± 0.3 |
| Combined, no spelling correction | 87.1 ± 0.6 | 79.3 ± 2.4 | 82.7 ± 1.6 | 88.0 ± 0.7 |
| Combined (shipped) | 86.9 ± 1.3 | 86.8 ± 1.6 | 86.4 ± 0.9 | **89.7 ± 0.5** |

**Multi-turn scripts:** 11 of 11 dialogues pass (slot filling, abandoning a slot, follow-ups, ordinals, pronouns, "yes", cancel, and the no-key recipient → password-sharing flow).

**Cost:** 0.41 ms median and 0.67 ms p95 per input (Node 26, warm). The model is 203 KB gzipped, and the new NLU layer is about 850 lines of JavaScript, with no runtime dependencies.

### 8.3 What the numbers say

1. **The biggest gain is fewer confident mistakes.** Top-1 accuracy improves by about 32 points, but the change that matters most in this domain is the wrong-answer rate on in-scope questions: 15.3% → 4.0%. Most remaining failures are "Did you mean…?" or "didn't get it", which cost the user a click, not a wrong instruction.
2. **The two families complement each other.** Each alone reaches 66–79%; blended they reach 86%, with a much better error profile than either. BM25 alone is cautious: it clarifies a lot and is rarely wrong. The classifier alone is decisive: it clarifies little and is wrong often. The blend gets the decisiveness without most of the mistakes.
3. **Typo robustness comes from several cheap mechanisms that overlap.** With the current corpus, training augmentation no longer helps the classifier alone on typos (78.9 → 78.7, mean over seeds, within noise), while spelling correction now carries most of the typo gain in the blend (79.3 → 86.8, mean over seeds). Character n-grams cover the rest. Which mechanism matters most shifts as the corpus grows; together they are robust.
4. **Spelling correction is now close to free on clean text.** Without it, clean paraphrases score about the same (87.1 vs 86.9 over seeds) and typos far lower. The corrector can still "fix" a legitimate out-of-vocabulary word into a misleading in-vocabulary one. Utility, the metric we care about, is higher with it (89.7 vs 88.0). A frequency- or confidence-gated corrector is a clear next step.
5. **Some components show no measurable effect here, and we say so.**
   - Entity masking is neutral on these sets. It exists to fix a failure class the held-out sets barely contain (bare names out of context), and that failure is covered by a dialogue test.
   - Context priors are also neutral, because the evaluation uses no screen context and no history, so two of the three priors never fire.

   We keep both because each fixes a concrete, tested behaviour, not because the table proves them.
6. **Out-of-scope rejection is the weak spot** (69% on only 13 test sentences, high variance). A 46-sentence `none` class cannot describe "everything else". The coverage gate helps, and more negative data is the obvious lever.

### 8.4 Threats to validity

- **Small test set.** 215 sentences means one sentence ≈ 0.5 points. The 95% Wilson interval around 85.6% is about ±5 points, and around the legacy 54.0% about ±7. The gap between legacy and the new system is far outside the noise. Differences between ablations of 1–2 points are not.
- **Same author.** One person wrote the system, the training examples and the paraphrases. Real users will phrase things more differently than one author's "different wording", so the paraphrase numbers are probably optimistic.
- **Dev errors shaped the training data.** Training examples were added after reading *dev* errors. When the password-encryption intents were added (§13), the error list read while tuning their examples covered both splits, so the test numbers for those five intents are somewhat optimistic. The added examples are new wordings, never copies of evaluation sentences.
- **Retraining churn.** Adding intents reshuffles the classifier. In the password-encryption update, a handful of unrelated inputs flipped (for example "which hotkeys exist"), within the seed variance above. Compare releases by the seed-variance rows, not by single sentences.
- **Synthetic typos.** Real typos (phonetic misspellings, wrong word, autocorrect) are more varied than single keyboard edits.
- **Regression set overlap.** The *legacy* set partly overlaps the training data by design; treat its 100% as a regression check, not a measure of generalisation.

## 9. Security and privacy properties

- **No network.** The model is part of the bundle. Nothing is fetched at runtime, and the assistant makes no requests.
- **No generation.** Every sentence GHOST shows was written by a person and is visible in `knowledge.js` / `intents.js`. The statistical part can pick the *wrong* answer, never an *invented* one.
- **Armored input is never echoed, stored in the transcript, stored in history, or stored in dialogue state.** Tests assert this.
- **Reviewable supply chain.** The model is derived entirely from files in the repository by a dependency-free script. Anyone can retrain it and compare hashes, so `model.json` is reproducible rather than an opaque blob.
- **Explainable decisions.** `/debug <text>` shows, in the UI:
  - the four signal values and prior for the top candidates
  - the text after masking and correction
  - the decision
  - the n-grams that pushed the top intent up (per-feature contribution through the output layer)

## 10. Extending GHOST

1. Write the answer or handler: a topic in `knowledge.js`, or a situation in `intents.js`.
2. Add 15–25 varied examples to `corpus/train.js`. Use different verbs and sentence shapes; questions *and* statements.
3. `npm run train:assistant` retrains in under a second; the model file changes.
4. Add a few **new** sentences for the intent to `corpus/eval.jsonl` (never copies of training sentences; the leakage guard checks).
5. `npm run eval:assistant` re-runs the ablation table, seed variance and dialogues. `npm test` checks freshness, leakage, routing of every title, and an accuracy floor.

Use `/debug` in the UI to see why something routed where it did.

## 11. Future work

- **Better negatives.** Grow the `none` class and add hard negatives: in-domain words used out of domain, such as "my car key is lost".
- **Gated correction.** Correct a word only when the corrected text raises the top score, which would remove the clean-paraphrase penalty in §8.3(4).
- **Optional semantic retrieval.** A small sentence-embedding model (tens of MB, WASM/WebGPU) as an opt-in fifth signal for real synonym coverage, which hashed n-grams cannot provide. The cost is download size and a larger trust surface, so it should stay off by default.
- **Local feedback loop.** With no telemetry, improvement data has to come from the user. An opt-in "export my unanswered questions" button would let users contribute paraphrases deliberately.
- **Multilingual.** The featurizer is Unicode-aware. Each language needs its own examples and stopword list.

## 12. Reproducing

```bash
npm run train:assistant      # writes src/lib/assistant/model.json (deterministic)
npm run eval:assistant       # writes docs/ghost-eval.json, prints tables
node scripts/eval-assistant.mjs --tune   # re-runs the dev-split grid search
npm test                     # 79 tests incl. model freshness and leakage guard
```

Code map: `features.js` (normalize, mask, stem, n-grams, hashing) · `spell.js` · `bm25.js` · `classifier.js` · `nlu.js` (blend + decide) · `registry.js` (intents) · `engine.js` (pipeline + dialogue state) · `legacy.js` (baseline, not shipped) · `corpus/` (train, eval, dialogues, noise, fixtures) · `scripts/train-assistant.mjs` · `scripts/eval-assistant.mjs`.

## 13. Changelog: password (symmetric) encryption

Five intents were added when the app gained password-based encryption (OpenPGP symmetric encryption, for recipients who have no keys):

| Intent | Kind | Answers |
|---|---|---|
| `topic:pgp-symmetric` | knowledge | What password encryption is, its strength, when to prefer keys |
| `topic:pgp-share-password` | knowledge | How to send the password over a separate, safe channel |
| `topic:app-password-encrypt` | knowledge | The Password mode in Encrypt, step by step (with a guided tour) |
| `topic:app-shared-secrets` | knowledge | The Shared secrets vault: unsaved vs saved, stored unencrypted, backup |
| `situation:no-key-recipient` | situation | "My friend has no PGP key" → opens Encrypt in Password mode |

`write-to` now declines to `no-key-recipient` when the user says the recipient has no key, and offers "Encrypt with a password" when no key is found. `new-user` declines third-person phrasing ("they have no key"). The keyring audit gained two info findings: unsaved passwords and passwords stored unencrypted. The how-to topics for encrypt, decrypt and verify gained a `steps … <task>` pattern and keyword, so "what are the steps to decrypt" keeps routing to the task after retraining.

## 14. Changelog: hiding (steganography) and free carriers

Three intents were added with the Hide view (messages inside an image, a WAV or invisible characters in a text) and its free carrier search (Openverse, Lorem Picsum):

| Intent | Kind | Answers |
|---|---|---|
| `topic:app-hide` | knowledge | Hide and Reveal step by step: carriers, hiding password, "send it as a file" (with a guided tour) |
| `topic:pgp-stego` | knowledge | Hiding vs encryption, what the hiding password does, what is and is not detectable |
| `topic:app-stock-carriers` | knowledge | Free CC0 / public-domain images and sounds, what is sent, why stock carriers are cropped or trimmed |

`sec-network` and `sec-overview` now list the carrier search among the features that use the network. `app-overview` and `app-shortcuts` follow the new rail order (Hide is Alt+5). The `go` command accepts `hide`, `reveal`, `stego`. New tour targets: `hide.carrier`, `hide.message`, `hide.cover`, `hide.stock`, `hide.password`, `hide.output`.

The `none` class gained eight hard negatives ("recommend me a novel", "download a free game", "show me a nice photo of a dog"…) after "suggest a good book" routed to the free-carrier topic in a first training run.

Hiding was then folded into the everyday path: Encrypt's "Deliver as" (photo, sound, cover text) encrypts and hides in one step, and Decrypt accepts carriers anywhere on the page. `app-hide` now answers with that path first, `app-encrypt` and `app-decrypt` mention it, and the Hide tour opens on the new `encrypt.deliver` target. One training sentence ("do i need two passwords to hide and encrypt") was dropped after an ablation: it pulled password questions away from `pgp-passphrase` and added one confidently wrong answer.

On the test split, compared with before hiding existed: paraphrases 88 correct and 4 wrong, unchanged (the split grew from 101 to 104 sentences), with 5 instead of 3 clarifying questions that contain the right answer. Typos went from 77 to 81 correct (of 98) and from 4 to 3 wrong; out-of-scope from 9 to 10 of 13. Over 5 seeds the paraphrase mean moved from 84.0 % to 84.8 %. Dialogues: 11/11.

## References

- Joulin, A., Grave, E., Bojanowski, P., Mikolov, T. (2016). *Bag of Tricks for Efficient Text Classification.* arXiv:1607.01759.
- Weinberger, K., Dasgupta, A., Langford, J., Smola, A., Attenberg, J. (2009). *Feature Hashing for Large Scale Multitask Learning.* ICML.
- Robertson, S., Zaragoza, H. (2009). *The Probabilistic Relevance Framework: BM25 and Beyond.* Foundations and Trends in IR.
- Damerau, F. (1964). *A technique for computer detection and correction of spelling errors.* CACM 7(3).
- Norvig, P. (2007). *How to Write a Spelling Corrector.* norvig.com/spell-correct.html.
- Wilson, E. B. (1927). *Probable inference, the law of succession, and statistical inference.* JASA 22.
