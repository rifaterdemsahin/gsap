# 🚀 KineticDeck — Interactive GSAP Presentation Engine

A production-ready template for an interactive, animation-driven presentation web application built with **React**, **TypeScript**, **GSAP**, and **Zod**.

## 🌐 Live Links

- **🚀 Live Production App (Fly.io):** [https://kineticdeck-gsap.fly.dev/](https://kineticdeck-gsap.fly.dev/)
- **↪️ GitHub Pages (Auto-Redirects to Fly.io):** [https://rifaterdemsahin.github.io/gsap/](https://rifaterdemsahin.github.io/gsap/)
- **📦 GitHub Repository:** [https://github.com/rifaterdemsahin/gsap](https://github.com/rifaterdemsahin/gsap)
- **🖥️ Local Preview Server:** `http://127.0.0.1:30417/`

---

## 🏗️ Architectural Pillars

1. **📜 Strict Content / Animation Separation**
   - Presentation narrative, visual blocks, reveal tokens, and pacing budgets live exclusively in external YAML or JSON schemas (`public/presentations/architecture-keynote.yaml`, `public/presentations/quick-demo.json`).
   - Slides render as a **centered wrapping card grid** (diagrams/callouts span the row; cards share the center row) and auto-scale to fit the stage — no step is pushed below the fold.
   - Schemas are strictly validated at load time via Zod (`src/schema/presentationSchema.ts`) including referential integrity checks between `reveals[].targetIds` and `blocks[].id`.
   - Animation choreography is completely isolated inside `src/engine/gsapOrchestrator.ts` using scoped `gsap.context()` timelines and interrupt-safe fast-forwarding.

2. **🎛️ Deterministic FSM & Clicker Hardware Loop**
   - `src/engine/presentationMachine.ts` implements a pure Finite State Machine (`PRESENTING`, `DYNAMIC_SHOW_BUFFER`, `BLACKOUT`, `COMPLETED`) with millisecond telemetry recording.
   - `src/engine/clickerAdapter.ts` binds standard HID presentation clickers (Logitech R400/R800/Spotlight, Kensington — `N`, `PageDown`, `PageUp`, `ArrowRight`, `ArrowLeft`, `Space`, `Period`/`B` blackout) with hardware switch debouncing (`180ms`).

3. **🤖 Audience Question → Gemini Answer (centered modal)**
   - `Q` opens the audience-question modal centered on the stage; the Fly.io Node server calls Gemini text (`gemini-2.5-flash`) and image (`gemini-2.5-flash-image-preview`) models via `POST /api/ask`.
   - The modal renders the text answer plus a generated infographic; without `GEMINI_API_KEY` the server returns a local synthesis + SVG infographic so the flow never breaks.
   - The same submission still generates a schema-validated Show segment (`src/services/llmShowGenerator.ts`) that can be injected as a non-destructive FSM detour, preserving `returnCheckpoint`.

4. **📊 Post-Delivery Transcript Parsing & Bulk Pacing Feedback Loop**
   - Full architectural specification in [docs/TRANSCRIPT_PACING_SPEC.md](docs/TRANSCRIPT_PACING_SPEC.md).
   - Working implementation in `src/engine/transcriptPacingEngine.ts` + live **Transcript Lab** drawer (`Press T`): ingests WebVTT, SRT, or Whisper JSON transcripts, aligns against telemetry/cue phrases, isolates Q&A detour time, diagnoses rushed/overrun slides, and generates a bulk YAML/JSON schema patch.

5. **🗳️ Slide-Linked Audience Questions**
   - Any slide can declare an `audienceQuestion` in YAML. Use the HUD **Question** button to reveal (or hide) the prompt + QR code and copyable link (`?mode=audience&deck=…&slide=…`) on demand.
   - Audience members enter their name + answer on the phone page; submissions POST to `/api/answers` and are stored in a **private** Azure Blob container (`kineticdeck-answers`).
   - The interactive-training slide shows the board as a QR plus a **clickable, copy-ready link** (`callout.link`).
   - Press `R` for the presenter answers drawer: answers cascade in with a GSAP reveal, poll every 8s, and support manual replay.

6. **☕ Five-Minute Break Slide**
   - Press `C` for blackout, then `W` for the break slide: a GSAP-animated card with a 5:00 countdown ring, finish time, and "only 5 minutes" messaging. `W` or `Escape` returns to the exact slide.

7. **🤝 Networking Prompt**
   - Press `H` for a GSAP-animated networking card that asks the room to meet someone new, share one goal, and swap LinkedIn — and reminds everyone the session ends at **21:30 BST**.

8. **⏳ Opening Start Countdown**
   - The opening callout auto-reveals with a simplified 5:00 start counter (`callout.countdown`), alongside the Wi-Fi QR — so the room knows exactly when the session begins.

---

## 🧭 UX Improvements Picker

- Open [`/ux`](https://kineticdeck-gsap.fly.dev/ux) (file: `public/ux-improvements.html`): repo-grounded UX findings you can tick, plus a generated implementation prompt with a **📋 Copy all** button. Selection is kept in `localStorage` and the URL hash (`#sel=…`) so a pick can be shared.
- Source lives in `src/uxImprovements/` (`catalog.ts` findings, `promptBuilder.ts` prompt, `page.ts` UI). Rebuild the page with `npm run build:ux`.
- `npm test` covers the catalog and prompt builder; `npm run eval` checks that every evidence path and line still exists, that every finding is still open in the code (a failing check means it shipped, so drop it from `catalog.ts`), the prompt rubric, and that the built page is fresh.

---

## ⚡ Quick Start

```bash
npm install
npm run test       # 🧪 Run Vitest unit suite (schema, FSM detours, buffer, transcript pacing)
npm run build      # 🏗️ TypeScript strict check + production Vite bundle
npm run dev        # 🚀 Starts dev server on http://127.0.0.1:30417
```

## ⌨️ Hardware Clicker & Keyboard Shortcuts

| Input | Action |
| --- | --- |
| `N` / `PageDown` / `ArrowRight` / `Space` / `Enter` | Advance progressive reveal or transition to next slide |
| `B` / `PageUp` / `ArrowLeft` / `Backspace` | Reverse progressive reveal or step back |
| `C` / `Period (.)` | Toggle animated GSAP stage blackout curtain |
| `W` | Show/close the 5-minute break slide (after `C` it lifts the blackout and starts the countdown) |
| `H` | Show the networking prompt — motivates the room to meet someone new; session ends 21:30 BST |
| `R` | Reveal/close audience answers for the current slide question |
| `Q` | Open the centered **audience question** modal (Gemini text answer + infographic) |
| `X` | Open/close the **instructor** Question Spotlight overlay |
| `T` | Open/close Post-Delivery Transcript & Pacing Lab |
| `S` | Open/close Live YAML/JSON Schema Inspector |
| `Escape` | Close drawer or exit active dynamic Show detour |
