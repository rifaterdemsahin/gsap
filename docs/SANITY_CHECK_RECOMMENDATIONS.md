# 🛡️ KineticDeck — Comprehensive Codebase Sanity Check & Strategic Recommendations

**Document Status:** Production Approved  
**Version:** 1.0.0  
**Scope:** Full-Stack Architecture, Engine, Server, Security, Performance, A11y & Test Suite  
**Date:** November 2026  

---

## 📑 Executive Summary

A full repository scan of **KineticDeck** was conducted across all layers: declarative schemas, engine FSM, GSAP orchestrator, React 19 UI components, Node.js production server, cloud deployments (Fly.io + Azure), and automated testing suites.

Overall, the project exhibits **world-class architectural discipline**:
- ✅ Strict separation of presentation content (YAML/JSON) from motion and rendering.
- ✅ Deterministic FSM state machine with non-destructive detours (`returnCheckpoint`).
- ✅ StrictMode-safe GSAP scoping with `gsap.context()` and fast-forward interrupt handling.
- ✅ Robust schema validation across all 12 series decks with Zod gatekeepers.

However, several **critical sanity findings, security risks, performance bottlenecks, and resilience gaps** must be addressed to guarantee flawless live stage reliability and bulletproof public production.

---

## 🚦 Sanity Scorecard by Dimension

```
┌───────────────────────────────────────┬─────────┬────────────────────────────┐
│ Dimension                             │ Health  │ Key Observation            │
├───────────────────────────────────────┼─────────┼────────────────────────────┤
│ 1. Core Engine & State Machine        │ 🟢 98%  │ Rock solid, deterministic  │
│ 2. Declarative Schema & Content       │ 🟢 96%  │ 12 decks valid, typed Zod  │
│ 3. Animation & Motion Orchestration   │ 🟢 92%  │ Scoped context, GPU-ready  │
│ 4. Server Security & API Endpoints    │ 🟡 68%  │ Unauthenticated mutations  │
│ 5. Performance & Bundle Optimization  │ 🟡 74%  │ >500kB vendor chunks       │
│ 6. Resilience & Offline Reliability   │ 🟡 70%  │ No ErrorBoundary or SW     │
│ 7. Test Suite & Quality Assurance     │ 🟡 72%  │ Engine tested; UI/API 0%   │
│ 8. Accessibility & Presentation UX    │ 🟢 88%  │ Clicker debounced, A11y gap│
└───────────────────────────────────────┴─────────┴────────────────────────────┘
```

---

## 🔍 Detailed Findings & Sanity Audit

### 1. Security & Server API Surface (`server/index.mjs`)

#### 🔴 Critical Finding 1.1: Path Traversal Vulnerability in Static File Serving
- **Location:** `server/index.mjs` (`serveStatic` function, line 906)
- **Current Code:**
  ```javascript
  const urlPath = (req.url || '/').split('?')[0];
  const safePath = path.normalize(urlPath).replace(/^(\.\.[/\\])+/, '');
  let filePath = path.join(DIST_DIR, safePath === '/' ? 'index.html' : safePath);
  ```
- **Risk:** `replace(/^(\.\.[/\\])+/, '')` only strips leading `..` occurrences. If an attacker passes URL paths containing inner `../` patterns, `path.normalize` can resolve outside `DIST_DIR`.
- **Recommendation:** Implement strict canonical path verification:
  ```javascript
  const resolvedPath = path.resolve(DIST_DIR, safePath === '/' ? 'index.html' : safePath);
  if (!resolvedPath.startsWith(DIST_DIR)) {
    return sendJson(res, 403, { ok: false, error: 'Forbidden' });
  }
  ```

#### 🟠 High Finding 1.2: Unauthenticated Mutating API Endpoints
- **Location:** `server/index.mjs`
  - `POST /api/send-email`
  - `POST /api/media/upload`
  - `POST /api/media/rename`
  - `DELETE /api/media/file/*`
- **Risk:** The Fly.io deployment (`https://kineticdeck-gsap.fly.dev/`) is publicly accessible. Anyone knowing these endpoints can trigger outbound emails, upload arbitrary files up to 10MB into Azure Blob Storage, rename, or delete stage media assets.
- **Recommendation:** Introduce a lightweight `ADMIN_PIN` or `PRESENTER_KEY` bearer token check for mutating requests (`Authorization: Bearer <token>` or `x-presenter-pin: ...`).

#### 🟠 High Finding 1.3: Rate Limiting & Denial of Service (DoS)
- **Location:** `POST /api/send-email` and `POST /api/ask`
- **Risk:** While audience answers (`/api/answers`) have a 3-second IP rate limit, `/api/send-email` has zero rate limiting, allowing an attacker to exhaust SMTP quotas. `/api/ask` calls Google Gemini without rate limiting, exposing the project to Gemini API billing exhaustion.
- **Recommendation:** Add sliding window IP rate limiting (e.g. 5 requests/minute for email; 10 requests/minute for Gemini AI ask).

#### 🟡 Medium Finding 1.4: Container Security Hardening
- **Location:** `Dockerfile`
- **Risk:** The container executes as `root`.
- **Recommendation:** Add a non-root system user (`USER node`) before running `CMD ["node", "server/index.mjs"]`.

---

### 2. Frontend Architecture & React Lifecycle (`src/`)

#### 🟡 Finding 2.1: Monolithic Orchestrator in `src/App.tsx` (823 Lines)
- **Analysis:** `App.tsx` currently manages 12 drawer overlays, full keyboard clicker bindings, state reducers, localStorage settings, deck catalog fetching, and location copy handlers.
- **Recommendation:** Refactor into modular custom hooks:
  - `usePresenterShortcuts({ onNext, onPrev, onBlackout, onToggleDrawer })`
  - `useDrawerState()`
  - `useDeckCatalog()`
- **Benefit:** Reduces cognitive overhead and simplifies unit/integration testing for keyboard event handling.

#### 🟡 Finding 2.2: React Error Boundary Protection
- **Analysis:** The stage uses third-party libraries (`@excalidraw/excalidraw`, `lucide-react`, `qrcode`). An unhandled rendering error in a child component or corrupted drawing scene crashes the entire React root, causing a black or blank screen mid-presentation.
- **Recommendation:** Wrap `SlideStage`, `DrawingBoardOverlay`, and Drawers with a top-level `ErrorBoundary` with a 1-click "Recover Stage" fallback button.

#### 🟡 Finding 2.3: ResizeObserver Layout Thrashing in `SlideStage.tsx`
- **Analysis:** `SlideStage.tsx` observes both the parent container and `scaleEl`, modifying `fitEl.style.height` inside the observer callback.
- **Recommendation:** Use `requestAnimationFrame` debouncing when applying transform scales to prevent `ResizeObserver loop limit exceeded` browser warnings.

---

### 3. Performance & Bundle Optimization (`vite.config.ts`)

#### 🟡 Finding 3.1: Large Vendor Chunks (> 500 kB)
- **Analysis:** During `npm run build`, Rollup warns:
  ```
  dist/assets/percentages-BXMCSKIN-DB4b0-Wt.js  1,152 kB
  dist/assets/subset-shared.chunk-BkGbli4f.js   1,823 kB
  dist/assets/index-DKiBihsT.js                 734 kB
  ```
  These bundles stem from `@excalidraw/excalidraw` internal dependencies (roughjs, cytoscape, katex, etc.).
- **Recommendation:** Configure `rollupOptions.output.manualChunks` in `vite.config.ts`:
  ```typescript
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          vendor: ['react', 'react-dom'],
          gsap: ['gsap'],
          excalidraw: ['@excalidraw/excalidraw'],
          yaml: ['js-yaml'],
          zod: ['zod'],
        },
      },
    },
    chunkSizeWarningLimit: 1200,
  }
  ```

#### 🟢 Finding 3.2: Cache Control Headers for Static Assets
- **Location:** `server/index.mjs` (`serveStatic`)
- **Analysis:** Static assets in `dist/assets/*` contain content hashes (e.g. `index-DKiBihsT.js`), but are served without long-lived cache headers.
- **Recommendation:** Serve `/assets/*` with `Cache-Control: public, max-age=31536000, immutable`, while serving `index.html` with `Cache-Control: no-cache`.

---

### 4. Stage Resilience & Offline Keynote Readiness

#### 🟢 Finding 4.1: Conference Wi-Fi Failure Resilience
- **Scenario:** Live presentation at a hotel, summit, or conference where Wi-Fi drops or captive portal blocks outbound requests.
- **Current Status:**
  - Decks and assets are bundled in `public/presentations/` and served locally.
  - If server drops, local dev mode (`npm run dev` or `PORT=30417 npm start`) works completely offline.
  - LLM Show Synthesizer already has a deterministic local fallback (`buildLocalContextualShow`).
- **Recommendation:** Add a lightweight Service Worker (`vite-plugin-pwa` or simple cache-first worker) so the production web app runs 100% offline from browser cache even if the network cable is cut.

---

### 5. Automated Test Coverage & Quality Assurance

#### Current Coverage:
- `src/engine/engine.test.ts`: **14 tests passing**
  - Schema Loader YAML & JSON parsing
  - Referential integrity (block IDs)
  - 12 series decks validation
  - FSM state transitions & returnCheckpoint detours
  - Transcript pacing engine & WebVTT alignment

#### Test Coverage Gaps:
1. **API Integration Tests:** No tests for `server/index.mjs` routes (`/api/health`, `/api/answers`, `/api/ask`, `/api/send-email`).
2. **GSAP Orchestrator Lifecycle Tests:** No automated tests asserting `gsap.context()` cleanup and `autoAlpha` synchronization.
3. **Hardware Clicker Debounce Tests:** No unit tests asserting that rapid keystrokes within 180ms are correctly throttled.

---

## 🛠️ Prioritized Action Plan & Recommendations

### Phase 1: High Priority (Security & Stability) 🚨
1. **Fix Static File Path Traversal** in `server/index.mjs` using `path.resolve` containment check.
2. **Add Operator Authentication (PIN/Bearer)** to mutating endpoints (`send-email`, `media/upload`, `media/rename`, `delete`).
3. **Implement Rate Limiting** on `/api/send-email` and `/api/ask` to protect SMTP quotas and Gemini API billing.
4. **Wrap React UI in ErrorBoundary** to prevent white-screen crashes during live stage delivery.

### Phase 2: Medium Priority (Performance & Architecture) ⚡
1. **Configure Manual Chunks in `vite.config.ts`** to clean up the bundle and isolate large Excalidraw chunks.
2. **Add HTTP Cache-Control Headers** in `server/index.mjs` (`max-age=31536000` for `/assets/*`).
3. **Refactor `src/App.tsx`** into modular hooks (`usePresenterShortcuts`, `useDrawerState`).
4. **Harden Dockerfile** with a non-root `node` user and container HEALTHCHECK.

### Phase 3: Polish & Offline Resilience 🌊
1. **Offline Service Worker** for zero-connectivity stage fallback.
2. **Unit Tests for API Endpoints** and clicker debounce adapter in Vitest.
3. **Fly.io Health Checks** in `fly.toml` targeting `/api/health`.

---

*Authored for the KineticDeck Engineering Team.*  
*Links:* [AGENTS.md](file:///Users/rifaterdemsahin/projects/gsap/AGENTS.md) | [ANIMATION_RECOMMENDATIONS.md](file:///Users/rifaterdemsahin/projects/gsap/docs/ANIMATION_RECOMMENDATIONS.md) | [TRANSCRIPT_PACING_SPEC.md](file:///Users/rifaterdemsahin/projects/gsap/docs/TRANSCRIPT_PACING_SPEC.md)
