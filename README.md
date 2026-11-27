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
   - Schemas are strictly validated at load time via Zod (`src/schema/presentationSchema.ts`) including referential integrity checks between `reveals[].targetIds` and `blocks[].id`.
   - Animation choreography is completely isolated inside `src/engine/gsapOrchestrator.ts` using scoped `gsap.context()` timelines and interrupt-safe fast-forwarding.

2. **🎛️ Deterministic FSM & Clicker Hardware Loop**
   - `src/engine/presentationMachine.ts` implements a pure Finite State Machine (`PRESENTING`, `DYNAMIC_SHOW_BUFFER`, `BLACKOUT`, `COMPLETED`) with millisecond telemetry recording.
   - `src/engine/clickerAdapter.ts` binds standard HID presentation clickers (Logitech R400/R800/Spotlight, Kensington — `N`, `PageDown`, `PageUp`, `ArrowRight`, `ArrowLeft`, `Space`, `Period`/`B` blackout) with hardware switch debouncing (`180ms`).

3. **🤖 Dynamic Q&A Buffer & On-the-Fly LLM 'Show' Segments**
   - `src/engine/dynamicBuffer.ts` + `src/services/llmShowGenerator.ts` ingest audience questions asynchronously at runtime.
   - Generates schema-validated, contextual `SlideNode` Show segments using an optional OpenAI-compatible LLM endpoint (`.env`) or the built-in deterministic local Architectural Synthesizer.
   - Pushes the generated Show onto the stage via a non-destructive FSM detour (`ENTER_DYNAMIC_SHOW`), preserving `returnCheckpoint: { slideIndex, revealIndex }` so completing or exiting the detour seamlessly resumes the main deck.

4. **📊 Post-Delivery Transcript Parsing & Bulk Pacing Feedback Loop**
   - Full architectural specification in [docs/TRANSCRIPT_PACING_SPEC.md](docs/TRANSCRIPT_PACING_SPEC.md).
   - Working implementation in `src/engine/transcriptPacingEngine.ts` + live **Transcript Lab** drawer (`Press T`): ingests WebVTT, SRT, or Whisper JSON transcripts, aligns against telemetry/cue phrases, isolates Q&A detour time, diagnoses rushed/overrun slides, and generates a bulk YAML/JSON schema patch.

5. **🗳️ Slide-Linked Audience Questions**
   - Any slide can declare an `audienceQuestion` in YAML. Press `X` to reveal (or hide) the prompt + QR code and copyable link (`?mode=audience&deck=…&slide=…`) on demand.
   - Audience members enter their name + answer on the phone page; submissions POST to `/api/answers` and are stored in a **private** Azure Blob container (`kineticdeck-answers`).
   - Press `R` for the presenter answers drawer: answers cascade in with a GSAP reveal, poll every 8s, and support manual replay.

6. **☕ Five-Minute Break Slide**
   - Press `C` for blackout, then `W` for the break slide: a GSAP-animated card with a 5:00 countdown ring, finish time, and "only 5 minutes" messaging. `W` or `Escape` returns to the exact slide.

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
| `R` | Reveal/close audience answers for the current slide question |
| `X` | Show/hide the current slide's audience question + QR panel |
| `Z` | Open/close the Big Question Spotlight overlay |
| `Q` | Open/close Dynamic Q&A Show Buffer |
| `T` | Open/close Post-Delivery Transcript & Pacing Lab |
| `S` | Open/close Live YAML/JSON Schema Inspector |
| `Escape` | Close drawer or exit active dynamic Show detour |
