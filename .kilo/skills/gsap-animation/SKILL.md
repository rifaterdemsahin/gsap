---
name: gsap-animation
description: Use when adding, changing, or debugging GSAP animation in KineticDeck — slide transitions, reveal presets, easing tokens, stagger behavior, blackout, or timeline lifecycle. Covers orchestrator rules, React 19 StrictMode context scoping, interrupt-safe fast-forward, and the full add-a-preset checklist.
---

# ⚡ GSAP Animation — KineticDeck

All motion for this project is declarative and isolated. This skill explains how animation works here and how to extend it without breaking the engine.

---

## 🗺️ Where Animation Lives

| Layer | File | Responsibility |
| --- | --- | --- |
| Declarative intent | `src/schema/presentationSchema.ts` | Preset enums, ease tokens, durations, staggers, target IDs |
| Content triggers | `public/presentations/*.yaml` | Per-slide `transition` + ordered `reveals` |
| Choreography | `src/engine/gsapOrchestrator.ts` | Compiles intent into scoped GSAP timelines |
| State authority | `src/engine/presentationMachine.ts` | Decides which slide/reveal is active |
| Mount/trigger wiring | `src/components/SlideStage.tsx` | Binds container, syncs reveal visibility, plays steps |

**Hard rule:** no `gsap.*` calls outside `src/engine/gsapOrchestrator.ts`.

---

## 🎬 Current Vocabulary

### Slide transitions (`TransitionPresetSchema`)
- `fade` — opacity only.
- `slide-left` — horizontal entry, direction-aware (`direction * 72`).
- `slide-up` — vertical entry (`direction * 54`).
- `zoom-depth` — scale `0.94` forward / `1.06` backward.
- `morph-cut` — scale + `blur(6px)` → clean.

### Reveal presets (`RevealPresetSchema`)
- `fade-up` — `y: 28 → 0`, supports stagger.
- `stagger-children` — reveals wrapper, then staggers `[data-stagger-item]` descendants; falls back to the target itself.
- `scale-pop` — `scale: 0.88 → 1`, `y: 12 → 0`.
- `slide-in-right` — `x: 42 → 0`.
- `highlight-pulse` — reveal + amber box-shadow pulse (yoyo, repeat 1).
- `focus-dim-others` — dims every other `[data-block-id]` to `0.35` opacity while focusing targets.
- `counter-roll` — `y: 18 → 0`, scale + stagger (semantic counter reveal).
- `ken-burns` — image reveal: `scale: 1.06 → 1`, `blur(2px) → 0`, slight `y` settle. Use with `duration: 1.0–1.4` for a cinematic still.
- `fade-in-out` — fades in, then breathes between `1` and `0.4` opacity 4× and settles visible. Use for images that should stay noticeable without looping forever.

### Ease tokens (`EaseTokenSchema`)
`power2.out`, `power3.out`, `power4.out`, `expo.out`, `back.out(1.4)`, `elastic.out(1, 0.75)`, `none`.

---

## 🧱 Non-Negotiable Lifecycle Rules

1. **Scope with `gsap.context()`**
   - `bindContainer()` creates `gsap.context(() => {}, container)`.
   - Every timeline creation runs through `this.ctx.add(...)` when a context exists.
   - `dispose()` must `kill()` the active timeline and `revert()` the context. React 19 StrictMode mounts twice; leaking tweens cause ghost animations.

2. **Interrupt safety**
   - Call `fastForwardActive()` before starting any new timeline. Presenters click mid-animation; leaving partial opacity is a production bug.
   - Set `activeTimeline` for every timeline returned to the caller.

3. **Visibility uses `autoAlpha`**
   - Use `autoAlpha` (opacity + visibility) instead of raw `opacity` for reveals so hidden targets are not focusable/clickable.

4. **Pre-hide state must match the preset**
   - `syncInitialRevealVisibility()` mirrors each preset's hidden state when jumping to a slide or stepping backward. If a new preset starts from a different transform, update this function too.

5. **Transform-only animation**
   - Animate `x`, `y`, `scale`, `autoAlpha`, and filters. Avoid animating layout properties (`width`, `top`, `margin`) which force reflow.

---

## ➕ Add A Reveal Preset — Checklist

1. **Schema** — add the literal to `RevealPresetSchema` in `src/schema/presentationSchema.ts`.
2. **Play** — add a `case` in `playRevealStep()` with the full from → to state, using `reveal.duration`, `reveal.ease`, `reveal.stagger`, and targets from `resolveTargets()`.
3. **Pre-hide** — add the matching hidden state in `syncInitialRevealVisibility()` so backward navigation and direct jumps render correctly.
4. **Reverse** — confirm `reverseRevealStep()` hides the targets correctly (generic `autoAlpha: 0` is usually enough).
5. **Contract** — if the preset relies on child nodes, document the `data-*` attribute contract (like `[data-stagger-item]`) and ensure `SlideStage`/block renderer emits it.
6. **Test** — add a Vitest assertion for the new declarative behavior and any schema default.
7. **Demo** — exercise it in a deck YAML under `public/presentations/` and smoke test in Chrome.

For a new **transition**, mirror steps 1–2 in `TransitionPresetSchema` + `playSlideEntrance()`, and verify both `direction: 1` and `direction: -1` feel correct.

---

## 🐛 Debugging Playbook

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| Element stays invisible after jump | `syncInitialRevealVisibility` missing the preset's hidden state | Mirror state there |
| Animation replays on every React render | Timeline created outside `gsap.context()` or effect deps wrong | Scope via context; fix effect deps |
| Ghost animation after slide change | `dispose()` not called / active timeline not killed | Ensure unmount cleanup runs |
| Half-faded blocks after rapid clicks | New timeline started without `fastForwardActive()` | Call it first |
| `stagger-children` animates the whole wrapper | Missing `[data-stagger-item]` on children | Add the attribute or accept fallback |
| Blurred slide stays blurry | `morph-cut` filter not cleared | Clear filter on completion / pre-set |
| StrictMode double animation | Two contexts from double mount | Revert on cleanup, bind once per container |

---

## 🌊 Motion Design Guidelines

- Calm, cinematic pacing: transitions `0.55–0.8s`, reveals `0.45–0.7s`. `power3.out` is the default feel.
- Stagger `0.06–0.12s` for child lists; more than `0.15s` feels sluggish in a live talk.
- One idea per reveal beat. Do not reveal a whole slide at once unless it is a hero.
- Entrance direction should tell the story: forward = advance, backward = retreat.
- Respect `prefers-reduced-motion` when adding new long or looping animation — reduce to a simple fade.

---

## ✅ Verify Animation Changes

```bash
npm test        # engine + schema tests
npm run build   # strict types + production bundle
npm run dev
open -a "Google Chrome" http://127.0.0.1:30417/
```

Manual smoke: advance with `N`, reverse with `B`, trigger blackout with `C`, open the Schema Inspector with `S`, and rapidly click through a slide to confirm no orphaned opacity states.
