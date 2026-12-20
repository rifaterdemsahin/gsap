---
name: presentation-smoke-test
description: Use to run every presentation end to end in a headless browser and find front-end and back-end errors (console errors, page crashes, failed API calls, blank or hidden slides, stuck navigation), then fix them. Run before shipping any deck, engine or server change.
---

# 🧪🎬 Presentation Smoke Test — run every deck, fix every error

One command opens every deck in `public/presentations/decks.json` (plus `quick-demo.json`),
clicks through every reveal of every slide, goes back to the start, and checks the backend.

```bash
npm run test:decks                       # build, start server on :30418, run everything
npm run test:decks -- --no-build         # reuse dist/
npm run test:decks -- --deck session-02  # one deck by id
BASE_URL=http://127.0.0.1:30417 npm run test:decks -- --no-server   # against a running server
PARALLEL_DECKS=1 npm run test:decks      # one deck at a time (default: 4 at once)
```

Script: `scripts/run-all-presentations.mjs`. Report: `test-results/decks-report.json` (gitignored).
Exit code 1 means errors were found.

## 🔍 What it checks

| Layer | Check |
| --- | --- |
| 🔌 Backend | Every `/api/*` route answers JSON, never 5xx (503 "not configured" is allowed), bad POST bodies get 4xx; `/`, `/feedback`, `/gallery` serve HTML; every deck file is served. Server log scanned for errors. |
| 🖥️ Frontend | Deck loads without the load-error callout; HUD `SLIDE x/y · STEP a/b` reaches the last slide; ArrowRight never gets stuck; ArrowLeft returns to slide 1. |
| 👁️ Visibility | At every step, the blocks the active reveal targets are visible (mirrors `gsapOrchestrator`: center-stage / `focus-dim-others` / `slide-in-right` / `fade-in-out` slides show only the active step, other slides keep earlier reveals). A slide with nothing visible is "blank". |
| 🧯 Runtime | `pageerror`, `console.error`, `console.warning`, failed requests, HTTP ≥ 400 on our own origin. |

With a real `.env.local`, the API checks read live Azure data. The POST checks send empty bodies that are rejected before anything is saved or emailed; keep it that way. `/api/ask` calls Gemini if `GEMINI_API_KEY` is set.

External hosts (Azure blob images, `kineticdeck-gsap.fly.dev`, Gemini) are reported as warnings only, since a sandbox or offline laptop may not reach them.

## 🛠️ Fix loop

1. `npm run test:decks` and read the ❌ lines (each says deck, slide, step).
2. Reproduce one: `npm run test:decks -- --no-build --deck <id>`; to look at it, seed
   `localStorage['kineticdeck_last_position_v1'] = {"deckUrl":"./presentations/<file>","slideIndex":<n-1>}` and open `http://127.0.0.1:30418/`.
3. Fix the root cause (schema → `presentation-schema` skill, timelines → `gsap-animation` skill, API → `server/index.mjs`).
4. Re-run only the failing deck, then the full run, then `npm test` and `npm run build`.

## 🧯 Known causes

| Symptom | Cause | Fix |
| --- | --- | --- |
| "revealed blocks are not visible" on entering a slide | Same block id in two reveals; a pending reveal hid it | Fixed in `syncInitialRevealVisibility` (hide pass before show pass) — keep it that way |
| Port 30418 already in use | A previous server is still running | Stop it, or `TEST_PORT=30419` |
| Playwright cannot find a browser | Pinned Chromium missing and Google Chrome not installed (the runner falls back to Chrome) | `npx playwright install chromium` |
| 404 for `/favicon.ico` on load | A page has no icon link | Link `/favicon.svg` in the page's `<head>` |
| An API check passes in the cloud but fails locally | Without Azure keys the route answers 503 before validating parameters | Check the parameter names in `server/index.mjs` (`/api/answers` needs `deckId`) |
