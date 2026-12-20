---
name: kineticdeck-qa
description: Use before shipping any change — run tests and build, smoke test the presentation loop in Chrome on port 30417, verify clicker/blackout/LLM detour behavior, and deploy. Covers exact commands, manual checks, and known failure modes for KineticDeck.
---

# 🧪 KineticDeck QA & Ship

A change is not done when it compiles. It is done when the presentation loop survives a real presenter hammering the clicker. Use this checklist every time.

---

## ⚙️ Gates (must pass)

```bash
npm test        # 🧪 Vitest — schema, FSM detours, buffer, transcript pacing
npm run build   # 🏗️ tsc -b strict + Vite production build
npm run test:decks  # 🎬 every deck end to end — see the presentation-smoke-test skill
```

Both must pass with zero errors before commit. Capture the summary line in your response.

---

## 🖥️ Browser Smoke Test

```bash
npm run dev     # http://127.0.0.1:30417
open -a "Google Chrome" http://127.0.0.1:30417/
```

Verify, in order:

1. **Load** — top bar shows `__APP_VERSION__` and `__LAST_UPDATED__`; the opening callout auto-reveals with the simplified `05:00` start countdown and Wi-Fi QR.
2. **Advance** — `N` / `PageDown` / `ArrowRight` / `Space` steps through every reveal, then moves to the next slide.
3. **Reverse** — `B` / `PageUp` / `ArrowLeft` hides reveals in reverse and steps back correctly.
4. **Jump** — use the Slide Navigator; previously-revealed blocks must appear instantly, future ones hidden.
5. **Blackout** — `C` / `.` toggles the curtain; toggling back resumes the exact slide and reveal.
6. **Audience question (Q)** — press `Q`; a centered modal must open with the question box, then return a Gemini text answer + infographic (or local fallback when `GEMINI_API_KEY` is unset).
7. **Dynamic Show** — from that modal, generate a `Show`, inject it, then exit with `Escape`. You must return to the same slide AND reveal index (`returnCheckpoint`).
8. **Instructor question (X)** — press `X`; the Big Question Spotlight overlay opens. Use the HUD **Question** button for the slide QR/link panel.
9. **Audience answers** — use the HUD Question button to show the slide QR, scan it (or open the `?mode=audience` link), submit a name + answer, then press `R`; the answer card must cascade in within one 8s poll. Confirm no answer JSON is publicly reachable (private container).
10. **Break slide** — press `C` then `W`; the blackout lifts and a 05:00 countdown card appears with "only 5 minutes". `W`/`Escape` returns to the same slide.
11. **Networking prompt** — press `H`; an animated networking card appears with "session ends at 21:30 BST" and closes with `H`/`Escape`.
12. **Transcript Lab** — `T` opens; pasting a sample VTT/SRT produces a diagnosis without console errors.
13. **Schema Inspector** — `S` shows the active deck and any validation issues.
14. **Rapid input** — mash `N` 10× fast. No half-faded blocks, no stuck timeline, no console errors.

If any step fails, stop and fix the root cause before shipping.

---

## 🔍 Console & StrictMode

- DevTools console must be free of React warnings, GSAP warnings, and uncaught promise rejections.
- StrictMode double-mount must not duplicate animations. If it does, the orchestrator context lifecycle is wrong — see the `gsap-animation` skill.

---

## 🚢 Deploy

Per `AGENTS.md`:

```bash
git add -A
git commit -m "✨ feat: <what changed>"
git push origin main
fly deploy
```

- Primary target: `https://kineticdeck-gsap.fly.dev/`
- GitHub Pages `https://rifaterdemsahin.github.io/gsap/` is a redirect only — do not deploy an app there.
- After deploy, open the Fly URL in Chrome and re-run the load + advance + blackout smoke checks.

---

## 🧯 Known Failure Modes

| Symptom | Root cause | Where to look |
| --- | --- | --- |
| Slide blank after navigation | reveal pre-hide/entrance mismatch | `gsapOrchestrator.syncInitialRevealVisibility` |
| Detour exit lands on wrong reveal | checkpoint not restored | `presentationMachine` `EXIT_DYNAMIC_SHOW` |
| Clicker double-advances | debounce missing or `keydown` + `keypress` both bound | `clickerAdapter.ts` |
| Deck fails to load | Zod issue or bad `targetIds` | Schema Inspector (`S`), `schemaLoader.ts` |
| Blackout persists after exit | phase restore wrong | `previousPhaseBeforeBlackout` handling |
| Animation ghosting | context not reverted on unmount | `GsapOrchestrator.dispose` / `SlideStage` effect |
| Build fails on types only | `tsc -b` strictness | run `npm run build`, not just Vite |
| Email/QR action fails | missing env or network | `.env.local`, `SendEmailDrawer` |

---

## 📋 Ship Report Template

End every delivery with a short report:

```
✅ Tests:  <n> passed
✅ Build:  clean (tsc -b + vite)
🖥️ Manual: advance/reverse/blackout/detour/schema — verified in Chrome
🚀 Deploy: fly + push (if applicable)
⚠️ Notes:  <residual risk or skipped check>
```
