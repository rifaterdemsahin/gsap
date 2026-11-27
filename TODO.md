# 📋 KineticDeck — Project TODO & Engineering Status

> Live status ledger of everything completed and known gaps / next priorities for **Cambridge AI Academy · KineticDeck**.

---

## ✅ Completed Tasks

### 🏗️ Core Architecture & Engine
- [x] **Strict Content / Animation Separation**: External Zod-validated YAML & JSON presentation schemas (`src/schema/presentationSchema.ts`, `src/engine/schemaLoader.ts`) with referential integrity validation.
- [x] **Deterministic Finite State Machine (`presentationMachine.ts`)**: Manages `PRESENTING`, `DYNAMIC_SHOW_BUFFER`, `BLACKOUT`, and `COMPLETED` states with non-destructive detour `returnCheckpoint` stack and millisecond telemetry.
- [x] **Isolated GSAP Orchestrator (`gsapOrchestrator.ts`)**: Scoped `gsap.context()` timelines, reversible progressive reveals, and interrupt-safe fast-forwarding.
- [x] **Dynamic Q&A Buffer & LLM Show Synthesizer (`dynamicBuffer.ts`, `llmShowGenerator.ts`)**: Runtime audience question queue with OpenAI-compatible remote LLM support + deterministic offline Architectural Synthesizer fallback.
- [x] **Post-Delivery Transcript Parsing & Pacing Loop (`transcriptPacingEngine.ts`, `docs/TRANSCRIPT_PACING_SPEC.md`)**: WebVTT/SRT/Whisper JSON parser, telemetry/cue alignment, detour time isolation, and 1-click bulk YAML/JSON schema patch generator.

### ⌨️ Hardware Clicker, Stage UX & Shortcuts
- [x] **Hardware Clicker HID Adapter (`clickerAdapter.ts`)**: 180ms debounce + editable-input guard.
- [x] **Custom Presenter Shortcuts**:
  - `N` / `Space` / `PageDown` / `ArrowRight` → Next reveal/slide
  - `B` / `PageUp` / `ArrowLeft` → Back / reverse reveal
  - `C` / `.` → 🎭 GSAP-animated theatrical Blackout Curtain (`BlackoutCurtain.tsx`)
  - `X` → ❓ GSAP-animated Big Question Mark Spotlight (`QuestionSpotlightOverlay.tsx`)
  - `V` / `D` → 📚 All Slide Decks Switcher (`SlideDecksDrawer.tsx`)
  - `L` → 🗂️ Jump-to-Slide Navigator (`SlideNavigatorDrawer.tsx`)
  - `M` → 📸 Azure Media Library (`MediaLibraryDrawer.tsx`)
  - `S` → ⚙️ Settings & Audience Stage Mode (`SettingsDrawer.tsx`)
  - `I` → 🧩 Live Schema Inspector (`SchemaInspectorDrawer.tsx`)
  - `Q` / `T` → Q&A Buffer & Transcript Lab
  - `A` → 🛡️ Admin & TODO Status Drawer (`AdminDrawer.tsx`)
- [x] **Top Bar Version & Relative Timestamp**: Displays app version, deck version, and live relative age (`Updated Xm ago`).
- [x] **Per-Element Copy & Location Buttons**: Every slide header and visual block has `📍 Location` (file path, `schemaPath`, live `stageRect`) and `📋 JSON` copy buttons, toggleable via Settings (`localStorage` persisted).
- [x] **Settings & Audience Stage Mode**: 1-click hide-all for clean projection + stealth bottom-right re-entry button.
- [x] **Presentation Review & Bulk AI Feedback Ledger (Shortcut: `F`)**: Slide-by-slide ratings (1–5 stars), tag chips (`Too Wordy`, `Pacing Rushed`, `Add Diagram`, `Fix Copy`, `Great Slide`, `Improve Animation`), presenter critiques, floating `QuickReviewBar` docked while presenting, and 1-click bulk prompt export ready to copy or download straight to AI agent (Antigravity).

### 📚 Content, QR Codes & 12-Deck Series
- [x] **12-Deck Multi-Deck Series (`public/presentations/decks.json`)**:
  - 👋 **Intro Slide Deck** (`architecture-keynote.yaml`): Cambridge AI Academy welcome, networking til 18:45, offline scannable `HRSFC Wi-Fi` QR code, Introductions + Rifat & Marianna LinkedIn QRs, 📄 paper-on-table & `📧 Send Follow-Up Email` button, Delivery Pilot Skool (`https://www.skool.com/delivery-pilot-8938`) QR, R.A.I.S.E. framework, 10-Section Series Roadmap, and Evolution of IT (Screens → AI Building AI).
  - 🤖 **Session 01 (`session-01.yaml` v2.0.0)**: Fully rebuilt & calibrated from the 52-page live `transcript session 1.pdf` (7 slides, Tell→Show→Do→Apply, 130 WPM calm pacing, Parallel Execution & Sprites, Model vs Harness, Robot vs Agent vs Bot, Cost Per Goal & Bot Specs, S.A.T. Playbook, Courage & Sunday 1:30 PM Skool Cohorts).
  - 🎓 **Sessions 02–10 (`session-02.yaml` .. `session-10.yaml`)**: Structured multi-slide YAML decks covering the full 10-part AI Agents curriculum.
  - 🎬 **Outro Slide Deck (`outro-deck.yaml`)**: Key takeaways, scannable QR codes (Live Slides, 🐙 GitHub Octocat logo + repo QR, Delivery Pilot Skool QR), `📧 Send Follow-Up Email` button, and next-session invite.

### ☁️ Cloud, Azure & Deployment
- [x] **Fly.io Full-Stack Production Deploy (`https://kineticdeck-gsap.fly.dev/`)**: Multi-stage Node 22 Alpine Docker container serving Vite `dist/` + Node API (`server/index.mjs`) in `lhr` (London).
- [x] **GitHub Pages Auto-Redirect (`https://rifaterdemsahin.github.io/gsap/`)**: Automatically redirects visitors straight to Fly.io.
- [x] **Azure Key Vault Integration (`dp-kv-deliverypilot`)**: Staged SMTP & Azure Storage secrets securely onto Fly.io without committing secrets to git.
- [x] **Azure Blob Storage Media Library (`kineticdeck-media`)**: Upload files or paste screenshots directly from clipboard (`Cmd+V` / `Paste from Clipboard`), inline rename (`POST /api/media/rename`), copy URL / YAML block, or insert directly onto active slides.
- [x] **Automated Vitest Suite (7/7 Passing)**: Validates all 12 series decks, referential integrity, FSM detours, dynamic buffer, and WebVTT pacing patches.

---

## 🚧 Known Gaps & Upcoming TODOs

- [ ] **📧 Email Delivery End-to-End Verification (HIGH PRIORITY)**:
  - `POST /api/send-email` and `SendEmailDrawer.tsx` are implemented and `SMTP_USER` / `SMTP_PASS` are staged from Azure Key Vault (`cambridgeaiacademy-smtp-user` / `cambridgeaiacademy-smtp-password`), **but live email delivery needs end-to-end verification** (confirming Google Workspace App Password / SMTP auth succeeds without blocking, checking spam/SPF/DKIM, and resolving why previous Eventbrite attendee emails didn't reach everyone).
  - Add bulk CSV / Eventbrite attendee email import directly into `SendEmailDrawer.tsx`.
- [ ] **🌟 Marianna's Exact LinkedIn Profile URL**:
  - Replace the temporary LinkedIn search QR code on Slide 2 (`architecture-keynote.yaml`) with Marianna's exact LinkedIn profile URL once provided.
- [ ] **🤖 Server-Side Live LLM Proxy for Dynamic Show Buffer**:
  - Wire a `/api/llm-show` backend endpoint using `ANTHROPIC-API-KEY` from Azure Key Vault (`dp-kv-deliverypilot`) so live `X` / `Q` audience questions generate real Claude-powered Show segments without exposing any API key in browser env vars.
- [ ] **🔐 Admin / Operator API Protection**:
  - Add a lightweight presenter PIN / session token guard on mutating endpoints (`POST /api/send-email`, `POST /api/media/upload`, `POST /api/media/rename`, `DELETE /api/media/file/*`) before sharing the live Fly.io link with large public audiences.
- [ ] **🎓 Calibrate Sessions 02–10 From Live Transcripts**:
  - Run each upcoming session's transcript through the Post-Delivery Transcript Lab to enrich `session-02.yaml` through `session-10.yaml` just like Session 01 (`v2.0.0`).
- [ ] **⚡ Vite Bundle Code-Splitting**:
  - Lazy-load operator drawers (`MediaLibraryDrawer`, `TranscriptLabDrawer`, `SchemaInspectorDrawer`) via `React.lazy` to reduce the main JS bundle below 500 kB.
