# 🤖 AGENTS.md — KineticDeck Engineering Guidelines

This file defines mandatory conventions and operational rules for AI agents and engineers working on the **KineticDeck** repository.

> 📤 **Always Push to GitHub — Non-Negotiable**: Every completed change (code, docs, config, skills, or schema) MUST be committed with an emoji-rich message and pushed to `origin/main` before you report done. Never leave work only in the local working tree.

---

## ✨ Communication & Style Rules

- **Always Use Emojis 🎯**: Use clear, relevant emojis in responses, git commit messages, documentation headings, and release notes wherever they add clarity and visual structure.
- **Clickable Links 🔗**: Always include clickable markdown links (`file://` for local files and `http://` for live URLs) at the end of final responses.

---

## 🏗️ Architectural Guardrails

1. **Strict Separation of Content & Motion 📜🎬**
   - Presentation copy, slide layout, visual blocks, and reveal triggers MUST live in external YAML or JSON schemas under `public/presentations/`.
   - Never hardcode slide copy inside React components or GSAP timelines.
   - All schemas MUST pass Zod validation (`src/schema/presentationSchema.ts`) and referential integrity checks (`src/engine/schemaLoader.ts`).

2. **Deterministic FSM & Non-Destructive Detours 🎛️🤖**
   - All slide navigation, blackout curtains, and dynamic LLM `Show` detours MUST flow through `src/engine/presentationMachine.ts`.
   - Dynamic `Show` segments MUST preserve `returnCheckpoint` so exiting a detour always restores the exact main-deck slide and reveal index.

3. **Isolated GSAP Choreography ⚡**
   - Keep all GSAP timeline logic inside `src/engine/gsapOrchestrator.ts`.
   - Always scope tweens with `gsap.context()` and revert on unmount to prevent React StrictMode leaks.

4. **Post-Delivery Transcript & Pacing Loop 📊**
   - Follow [docs/TRANSCRIPT_PACING_SPEC.md](docs/TRANSCRIPT_PACING_SPEC.md) for WebVTT/SRT/Whisper JSON parsing, detour time isolation, and bulk pacing patches.

5. **Slide Cognitive Budgets & Progressive Disclosure Policy 🧠🎯**
   - **Maximum Visual Blocks**: Max **2 to 3 blocks** per slide. Never stack 3 dense multi-item blocks with competing graphics on one slide.
   - **Per-Block Item Limits**:
     - `bullet-list`: Max **3 to 4 items** per block.
     - `architecture-flow`: Max **3 to 4 nodes** per pipeline.
     - `metric-grid`: Max **3 to 4 metrics** per grid.
     - `hero.badges`: Max **3 badges**.
   - **QR Code & Focal Point Budget**: Max **1 primary QR code** per visual beat (max 2 side-by-side co-host QRs). Never present competing QRs on the same slide.
   - **One-by-One Progressive Disclosure (No Simultaneous Group Dumps)**:
     - On slide enter (`auto-after-enter`), only reveal the primary orienting element (hero headline or introductory context).
     - Secondary content cards, pipelines, bullet lists, or callouts MUST be gated behind sequential `clicker-next` steps with clear `presenterCue` strings.
     - Multi-item blocks MUST use `preset: stagger-children` (stagger `0.08–0.12s`) so child items animate in reading order rather than popping as a monolithic wall of text.
   - **Audience Confusion Warning Criteria**:
     - 🚨 **High Severity**: > 2 QR codes simultaneously; > 3 blocks on 1 slide; > 5 items per list/pipeline; 0 clicker steps for a complex slide.
     - ⚠️ **Medium Severity**: Competing dense image + dense text block; missing `presenterCue` on a clicker step; 4+ items in a list without visual hierarchy.
     - ℹ️ **Low Severity**: Slide pacing budget drift (> 90s or < 15s); stagger timing > 0.15s.

---

## 🧠 Installed Skills — Superpowers & Animation

Project-scoped skills live in `.kilo/skills/<name>/SKILL.md` (Kilo auto-discovers them). Load the matching skill with the `skill` tool **before** non-trivial work instead of improvising.

| Skill 🧩 | Load it when 🎯 | What it unlocks ⚡ |
| --- | --- | --- |
| **`superpowers`** 🦸 | Starting any multi-step feature, bug fix, refactor, or delivery | Scope → plan → TDD → root-cause debugging → verification → self-review → ship loop |
| **`gsap-animation`** ⚡ | Touching transitions, reveal presets, easings, stagger, blackout, or timeline lifecycle | Orchestrator rules, `gsap.context()` StrictMode safety, interrupt-safe fast-forward, add-a-preset checklist |
| **`presentation-schema`** 📜 | Creating/editing decks, blocks, reveals, pacing, or fixing Zod/referential errors | Schema reference, block type catalog, reveal contracts, validation workflow |
| **`kineticdeck-qa`** 🧪 | Before commit/deploy or when verifying a change | Test + build gates, Chrome smoke checks, clicker/detour regression list, known failure modes |
| **`presentation-smoke-test`** 🎬🧪 | Before shipping any deck, engine or server change, or when asked to find/fix errors across presentations | `npm run test:decks` runs every deck end to end and reports front-end and back-end errors |

**Skill-first rule 🔁**: if a task matches a row above, load that skill first, then follow it. Do not bypass the declarative schema/FSM/orchestrator boundaries described there.

---

## 🚀 Dev, Build & Verification Workflow

- **Port Policy 🌐**: Always run dev/preview servers on port **30,000+** (unique project port: `http://127.0.0.1:30417/`).
- **Browser Policy 🖥️**: Always open local preview URLs in **Google Chrome**:
  ```bash
  open -a "Google Chrome" http://127.0.0.1:30417/
  ```
- **Required Checks Before Commit ✅**:
  ```bash
  npm test       # 🧪 Run Vitest unit suite
  npm run build  # 🏗️ TypeScript strict check (tsc -b) + Vite production build
  npm run test:decks  # 🎬 Every presentation end to end in headless Chromium (front + back end)
  ```
- **Version & Timestamp Display 🏷️**: Keep `__APP_VERSION__` and `__LAST_UPDATED__` injected via `vite.config.ts` and visible in the top bar of `src/App.tsx`.
- **Always Commit, Push & Ship 📤🚀**: After verifying tests and build on any completed task, always commit with an emoji-rich message, push to `origin/main`, and run `fly deploy` to Fly.io (`https://kineticdeck-gsap.fly.dev/` — GitHub Pages at `https://rifaterdemsahin.github.io/gsap/` redirects here automatically).
- **Ship Without Asking 🙅‍♂️**: Shipping is the default. Do not ask for permission to commit, push, or deploy — just do it and report the live URL. Only stop if a gate (test/build/deploy) actually fails.
