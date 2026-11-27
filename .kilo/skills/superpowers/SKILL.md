---
name: superpowers
description: Use at the start of any non-trivial task in KineticDeck — planning, TDD, systematic debugging, verification before "done", self-review, and safe delivery. Load when asked to build a feature, fix a bug, refactor, or ship. Provides the high-leverage working loop for this repo.
---

# 🦸 Superpowers — High-Leverage Working Loop

Core operating discipline for this repository. Load this before multi-step work so changes are planned, tested, verified, and shipped instead of improvised.

---

## 1. 🧭 Scope Before Code

- Restate the goal in one sentence and list the observable acceptance criteria.
- Read the real files involved before proposing an approach. For this repo that usually means `src/schema/presentationSchema.ts`, `src/engine/gsapOrchestrator.ts`, `src/engine/presentationMachine.ts`, and the deck YAML under `public/presentations/`.
- Ask only questions that change the implementation. Never ask about details you can infer from the codebase.
- Apply YAGNI: the smallest change that satisfies the acceptance criteria. No speculative abstractions, no unrequested refactors.

## 2. 📋 Plan As A Todo List

Use `todowrite` for any task with 3+ distinct steps. Each item must be independently verifiable.

Typical KineticDeck feature plan:
1. Schema change (Zod enum/field) + types.
2. Orchestrator/FSM implementation.
3. Unit tests covering happy path + regression.
4. Sample deck YAML updated to exercise it.
5. `npm test` + `npm run build`.
6. Browser smoke test on `http://127.0.0.1:30417/`.
7. Commit + push (repo policy).

Keep exactly one item `in_progress` at a time and mark items complete immediately.

## 3. 🔴🟢🔵 TDD Loop

The repo uses **Vitest** (`npm test`, `npm run test:watch`). Existing coverage lives in `src/engine/engine.test.ts`.

```
RED    → write a failing test that states the new behavior
GREEN  → smallest implementation that passes
BLUE   → refactor with tests green; keep public contracts stable
```

Rules:
- Test the pure layers (`presentationMachine`, `schemaLoader`, `transcriptPacingEngine`, `dynamicBuffer`) directly — no DOM needed.
- For animation behavior, assert declarative outcomes (preset resolved, reveal index, timeline targets) rather than pixel timing.
- Never delete or weaken an existing test to make a change pass. If a test is wrong, explain why and update it deliberately.

## 4. 🐞 Systematic Debugging (Root Cause, Not Symptom)

1. **Reproduce** deterministically (test, script, or exact browser steps).
2. **Localize** — trace data through FSM → state → orchestrator → DOM. The separation of concerns means the bug is almost always at a boundary.
3. **Hypothesize** one cause and prove it with a targeted assertion or log.
4. **Fix the cause**, then add a regression test that fails without the fix.
5. **Remove** temporary logs and confirm the full suite.

Never shotgun-edit multiple files hoping something sticks. Never mask an error with a try/catch that hides state corruption.

## 5. ✅ Verification Before Claiming Done

Evidence beats assertion. Before saying a task is complete:

```bash
npm test       # 🧪 Vitest suite
npm run build  # 🏗️ strict tsc -b + Vite production build
```

Then smoke the actual behavior:
```bash
npm run dev
open -a "Google Chrome" http://127.0.0.1:30417/
```

Report exactly what passed, what was manually checked, and any residual risk. If you could not run something, say so plainly.

## 6. 🔍 Self-Review The Diff

Before commit, inspect `git diff` and check:
- No hardcoded presentation copy in components or timelines.
- No GSAP calls outside `src/engine/gsapOrchestrator.ts`.
- No navigation that bypasses `presentationMachine`.
- No `console.log`, dead code, unused imports, or `any` escape hatches.
- New schema fields have sane defaults so existing decks still validate.
- Tests cover the failure mode that motivated the change.

## 7. 🌿 Delivery Discipline

- Commit only after tests + build pass.
- Use an emoji-rich message per `AGENTS.md` (e.g., `✨ feat: add blur-in reveal preset`).
- **Always push to `origin/main` before reporting done** — including docs, config, and skill-only changes. Confirm with `git status` that the branch is clean and not ahead of the remote.
- Deploy with `fly deploy` when the change affects the running app; doc-only changes still must be pushed.
- Do not force-push or rewrite history unless explicitly asked.

## 8. 🤖 Delegation

Use subagents for breadth, not for the critical path:
- `explore` for "where is X / how does Y work" across many files.
- `general` for independent, parallelizable research.
Keep implementation, judgment calls, and final verification in the main session.

---

## 🚫 Anti-Patterns

| Anti-pattern | Do instead |
| --- | --- |
| Editing animation + schema + UI blindly | Trace the boundary first; change one layer at a time |
| "It builds, so it works" | Run tests and smoke the real interaction |
| Adding a preset only in the schema | Update enum + orchestrator + pre-hide + reverse + test |
| Fixing StrictMode double-fire with a flag | Scope and revert `gsap.context()` correctly |
| Silent catch blocks | Let errors surface; fail loudly at the boundary |
