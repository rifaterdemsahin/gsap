---
name: presentation-schema
description: Use when creating or editing a slide deck, adding blocks or reveals, fixing Zod validation/referential-integrity errors, or registering a deck. Covers the KineticDeck YAML/JSON schema in public/presentations/, block types, pacing budgets, and the validation workflow.
---

# 📜 Presentation Schema — Authoring Decks

Every slide in KineticDeck is data. Copy and layout live in YAML/JSON under `public/presentations/`, are validated by Zod at load time, and are rendered by generic React components. Never hardcode slide copy in components.

---

## 📁 Files

- `public/presentations/<name>.yaml` or `.json` — deck content.
- `public/presentations/decks.json` — the deck registry shown in the UI.
- `src/schema/presentationSchema.ts` — single source of truth for shape and defaults.
- `src/engine/schemaLoader.ts` — parse + Zod validation + referential integrity.

When adding a new deck, register it in `decks.json` with `id`, `code`, `category`, `title`, `subtitle`, `url`, and `accent`.

**Layout contract:** blocks render in a centered wrapping card grid. `hero`, `callout`, `architecture-flow`, and `code-snippet` span the full row; `bullet-list`, `metric-grid`, and `image` share a centered row (2-up on wide screens, stacked under 900px). The slide auto-scales to fit the stage so no block is pushed below the fold.

---

## 🏗️ Top-Level Shape

```yaml
schemaVersion: "1.0"        # literal, required
meta:
  id: session-11-topic
  version: "1.0.0"
  title: "🎯 11 · Deck Title"
  subtitle: "Optional subtitle"
  author: "Rifat Erdem Sahin · Cambridge AI Academy"
  totalTargetDurationSec: 1800
  defaultWpm: 130
  clickerDebounceMs: 180
slides: [ ... ]              # min 1
```

---

## 🎞️ Slide Node

| Field | Type | Default | Notes |
| --- | --- | --- | --- |
| `id` | string | required | Unique across the deck |
| `slug` | string | required | Human-readable slug |
| `section` | string | `Main` | Grouping label |
| `layout` | `center-stage` \| `split-columns` \| `top-down` \| `showcase` | `top-down` | |
| `accent` | `cyan` \| `violet` \| `emerald` \| `amber` \| `rose` | `cyan` | Theme color |
| `transition.preset` | `fade` \| `slide-left` \| `slide-up` \| `zoom-depth` \| `morph-cut` | `slide-left` | |
| `transition.duration` | number ≤ 4 | `0.65` | Seconds |
| `transition.ease` | ease token | `power3.out` | |
| `narrative.title` | string | required | |
| `narrative.summary` | string | required | |
| `narrative.speakerNotes` | string | required | Presenter guidance |
| `blocks` | array | required, min 1 | Visual content |
| `reveals` | array | `[]` | Ordered progressive reveals |
| `pacing` | object | sensible defaults | Duration budget |
| `dynamicOrigin` | object | — | Only for runtime LLM `Show` segments |

Ease tokens: `power2.out`, `power3.out`, `power4.out`, `expo.out`, `back.out(1.4)`, `elastic.out(1, 0.75)`, `none`.

---

## 🧩 Block Types

Every block requires a unique `id`. Reveals reference these IDs.

| `type` | Required fields | Optional |
| --- | --- | --- |
| `hero` | `headline` | `eyebrow`, `subheadline`, `badges[]` |
| `bullet-list` | `items[]` with `title`, `detail` | `heading`, item `tag`, `qrCode`, `actionButton` |
| `metric-grid` | `metrics[]` with `label`, `value` | `heading`, `delta`, `accent` |
| `architecture-flow` | `nodes[]` (min 2) with `id`, `label`, `role` | `heading`, `emphasis`, `icon: github`, `qrCode` |
| `code-snippet` | `filename`, `code` | `language`, `caption` |
| `callout` | `title`, `body` | `tone` (`info`/`insight`/`warning`/`dynamic`), `qrCode`, `countdown` (`label`, `seconds`, `startedLabel`), `link` (`url`, `label`, `copyLabel`) |
| `image` | `src` | `alt`, `caption`, `maxHeightPx` (≤ 900), `align` (`left` / `center` / `right`) |

QR config: `{ payload, label?, caption? }`. `actionButton.action` currently supports `open-send-email`.

---

## 🎯 Reveals

```yaml
reveals:
  - id: s11-r1
    targetIds: ["hero-block"]      # must exist in this slide's blocks
    preset: fade-up                # fade-up | stagger-children | scale-pop |
                                   # slide-in-right | highlight-pulse |
                                   # focus-dim-others | counter-roll |
                                   # ken-burns (best for image blocks) |
                                   # fade-in-out (fade in + gentle pulse)
    trigger: auto-after-enter      # clicker-next | auto-after-enter |
                                   # auto-after-previous | voice-cue
    duration: 0.65
    stagger: 0.09
    delay: 0
    ease: power3.out
    presenterCue: "Optional HUD cue"
    beatBudgetSec: 20              # optional per-beat budget
```

Rules:
- `targetIds` must be a non-empty subset of this slide's `blocks[].id`. The loader throws `SchemaValidationError` otherwise.
- Order matters. `clicker-next` advances one reveal at a time.
- Auto triggers only chain from the top: first reveal `auto-after-enter`, subsequent ones `auto-after-previous` while the chain is unbroken.
- `stagger-children` looks for `[data-stagger-item]` inside the target; if absent it staggers the target itself.
- Use `presenterCue` to tell the speaker what to say/do for that beat.

### Audience question

```yaml
audienceQuestion:
  id: q-opening-intent
  prompt: "🤖 What's one task you'd love AI to take off your plate this week?"
  placeholder: "e.g. Summarising emails…"
  maxLength: 400
```

- Optional per slide. Use the HUD **Question** button to reveal the QR + copy-link panel on demand (it is hidden by default, and resets on slide change).
- Answers POST to `/api/answers` and are stored in Azure Blob Storage under `answers/<deckId>/<slideId>/`.
- Press `R` in the presenter to open the answers drawer; cards cascade in with GSAP and poll every 8s.

### Start countdown

Callout blocks can declare a simplified countdown:

```yaml
countdown:
  label: "⏳ Session starts in"
  seconds: 300
  startedLabel: "🚀 We are starting now — welcome!"
```

Pair it with `trigger: auto-after-enter` on the opening slide's callout reveal so the counter is visible the moment the deck loads.

### Pacing budget

```yaml
pacing:
  minDurationSec: 120
  targetDurationSec: 240
  maxDurationSec: 360
  targetWpm: 130
  cuePhrases: ["tell show do apply"]
```

`cuePhrases` anchor transcript alignment in the post-delivery pacing lab. Aim for `targetWpm ≈ 130` for calm delivery; use `145` for denser technical content.

---

## ✅ Validation Workflow

1. Edit the YAML/JSON.
2. Load it in the app and open the **Schema Inspector** with `S` — it surfaces Zod issues and referential-integrity failures with paths.
3. Run the engine suite: `npm test`.
4. Build: `npm run build`.
5. Smoke test navigation in Chrome on `http://127.0.0.1:30417/`.

Common errors:
| Error | Cause |
| --- | --- |
| `references unknown block "x"` | `targetIds` typo or block was renamed |
| `schemaVersion: Invalid literal value` | Must be exactly `"1.0"` (string) |
| `blocks: Array must contain at least 1 element` | Empty slide |
| `Invalid enum value` | Preset/accent/layout outside the allowed list |
| `metric-grid.metrics: Array must contain at least 1 element` | Empty metrics |

---

## ✍️ Authoring Conventions

- One narrative idea per slide; 1–3 blocks typical, hero + callout for openers.
- Match `transition.preset` to meaning: `zoom-depth` for openers, `slide-left` for flow, `morph-cut` for section breaks.
- Give every reveal a `presenterCue`; they double as rehearsal notes in the HUD.
- Keep emoji usage consistent with the rest of the deck (project style uses emojis heavily).
- Never duplicate a block `id` within a slide or a slide `id` within a deck.
- Keep `speakerNotes` conversational — they are read live, not published.
