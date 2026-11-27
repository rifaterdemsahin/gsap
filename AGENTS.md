# 🤖 AGENTS.md — KineticDeck Engineering Guidelines

This file defines mandatory conventions and operational rules for AI agents and engineers working on the **KineticDeck** repository.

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
  ```
- **Version & Timestamp Display 🏷️**: Keep `__APP_VERSION__` and `__LAST_UPDATED__` injected via `vite.config.ts` and visible in the top bar of `src/App.tsx`.
- **Always Commit & Push 📤**: After verifying tests and build on any completed task, always commit with an emoji-rich message and push to `origin/main`, and deploy to Fly.io (`https://kineticdeck-gsap.fly.dev/` — GitHub Pages at `https://rifaterdemsahin.github.io/gsap/` redirects here automatically).
