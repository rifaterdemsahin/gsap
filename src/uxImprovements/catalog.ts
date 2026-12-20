/**
 * 🧭 UX Improvement Catalog
 *
 * Findings from a full scan of the KineticDeck repository (Dec 2026).
 * Every entry is grounded in a real file (and, where useful, a line range)
 * so that the generated implementation prompt points an AI agent at the
 * exact code to change. The evals in `uxImprovements.eval.ts` verify that
 * every evidence path still exists in the repo.
 */

export type UxCategory =
  | 'presenter-flow'
  | 'accessibility'
  | 'audience-mobile'
  | 'resilience'
  | 'content-clarity'
  | 'discoverability';

export type UxImpact = 'high' | 'medium' | 'low';
export type UxEffort = 'S' | 'M' | 'L';

export interface UxEvidence {
  /** Repo-relative path, e.g. `src/App.tsx`. */
  file: string;
  /** Optional human line hint, e.g. `1001-1012`. */
  lines?: string;
  note?: string;
}

export interface UxImprovement {
  id: string;
  title: string;
  category: UxCategory;
  impact: UxImpact;
  effort: UxEffort;
  /** Who feels the pain. */
  audience: 'presenter' | 'audience' | 'both';
  problem: string;
  proposal: string;
  evidence: UxEvidence[];
  acceptanceCriteria: string[];
}

export const CATEGORY_LABELS: Record<UxCategory, string> = {
  'presenter-flow': '🎛️ Presenter flow',
  accessibility: '♿ Accessibility',
  'audience-mobile': '📱 Audience & mobile',
  resilience: '🛟 Resilience on stage',
  'content-clarity': '🧠 Slide clarity',
  discoverability: '🔎 Discoverability',
};

export const UX_IMPROVEMENTS: UxImprovement[] = [
  {
    id: 'ux-restart-guard',
    title: 'Guard the one-click "Restart Deck" button',
    category: 'presenter-flow',
    impact: 'high',
    effort: 'S',
    audience: 'presenter',
    problem:
      'The icon-only Restart button sits in the bottom HUD next to Draw and Review and dispatches RESET immediately. One stray click mid-talk throws the presenter back to slide 1 and wipes every reveal, with no undo.',
    proposal:
      'Require a confirm step that does not block the page (press-and-hold for ~600ms or an inline "Click again to restart" state that expires after 3s), and keep the previous slide/step so a "Undo restart" toast can restore it for 8s.',
    evidence: [
      { file: 'src/App.tsx', lines: '1001-1012', note: 'Restart button → dispatch RESET' },
      { file: 'src/engine/presentationMachine.ts', lines: '187', note: 'RESET reducer case' },
    ],
    acceptanceCriteria: [
      'A single click on Restart does not change the slide.',
      'After a confirmed restart, an Undo toast restores the exact slide and reveal step.',
      'Restart button has an aria-label.',
    ],
  },
  {
    id: 'ux-tooltip-home-shortcut',
    title: 'Make the advertised "Home" shortcut real (or stop advertising it)',
    category: 'discoverability',
    impact: 'medium',
    effort: 'S',
    audience: 'presenter',
    problem:
      'The Restart tooltip promises the "Home / Reset" shortcut, but KEY_TO_COMMAND has no Home or End binding, so the key does nothing. Tooltips that lie erode trust in every other shortcut hint.',
    proposal:
      'Add Home → first slide and End → last slide (both going through the FSM via GOTO_SLIDE), and correct the tooltip text. Add a unit test that every shortcut string shown in a Tooltip maps to a real binding.',
    evidence: [
      { file: 'src/App.tsx', lines: '1002-1004', note: 'shortcut="Home / Reset"' },
      { file: 'src/engine/clickerAdapter.ts', lines: '35-69', note: 'KEY_TO_COMMAND map' },
    ],
    acceptanceCriteria: [
      'Pressing Home jumps to slide 1, End jumps to the last slide.',
      'A test fails if a tooltip advertises an unbound key.',
    ],
  },
  {
    id: 'ux-shortcut-cheatsheet',
    title: 'Add a "?" keyboard cheat-sheet overlay',
    category: 'discoverability',
    impact: 'high',
    effort: 'M',
    audience: 'presenter',
    problem:
      'There are 20+ single-key shortcuts (N, B, C, X, V, L, M, S, I, Q, T, R, W, H, F, A, /, +, -, 0…) but the only list is a partial line inside the Settings drawer that omits W, H, R, F, A, / and the zoom keys. Co-presenters cannot discover them.',
    proposal:
      'Shift+/ ("?") opens a GSAP-animated overlay generated from KEY_TO_COMMAND (single source of truth) grouped by Navigate / Stage / Audience / Operator. Escape closes it. Replace the hard-coded list in SettingsDrawer with the same generated data.',
    evidence: [
      { file: 'src/components/SettingsDrawer.tsx', lines: '157-170', note: 'incomplete hard-coded shortcut list' },
      { file: 'src/engine/clickerAdapter.ts', lines: '35-69' },
    ],
    acceptanceCriteria: [
      'Pressing ? shows every binding in KEY_TO_COMMAND plus zoom keys.',
      'Settings drawer list is generated from the same source.',
      'Overlay animations live in gsapOrchestrator.ts.',
    ],
  },
  {
    id: 'ux-enter-space-on-buttons',
    title: 'Let Enter/Space activate focused buttons instead of advancing slides',
    category: 'accessibility',
    impact: 'high',
    effort: 'S',
    audience: 'presenter',
    problem:
      'The clicker adapter calls preventDefault on Enter and Space for every target that is not an input/textarea/select. When a drawer button has focus (Send, Copy, Clear), pressing Enter advances the slide behind the drawer and the button never fires. Keyboard-only use of drawers is broken.',
    proposal:
      'Treat focused button, a, [role=button] and elements inside .drawer-panel as interactive: skip NEXT for Enter/Space there, but keep PageDown/PageUp/arrow keys working so physical clickers are unaffected.',
    evidence: [
      { file: 'src/engine/clickerAdapter.ts', lines: '70-79', note: 'isEditableElement only covers inputs' },
      { file: 'src/engine/clickerAdapter.ts', lines: '39-40', note: 'Space/Enter → NEXT' },
    ],
    acceptanceCriteria: [
      'Enter on a focused drawer button triggers its click and does not change the slide.',
      'PageDown from a clicker still advances while a button is focused.',
      'Unit test covers the new isInteractiveElement guard.',
    ],
  },
  {
    id: 'ux-backspace-prev',
    title: 'Stop Backspace from silently going back a step',
    category: 'presenter-flow',
    impact: 'low',
    effort: 'S',
    audience: 'presenter',
    problem:
      'Backspace is bound to PREV. Presenters who just closed a text field and keep deleting will reverse reveals without noticing.',
    proposal: 'Remove Backspace from KEY_TO_COMMAND (B, PageUp, ArrowLeft remain).',
    evidence: [{ file: 'src/engine/clickerAdapter.ts', lines: '45' }],
    acceptanceCriteria: ['Backspace no longer emits PREV; existing clicker test still passes.'],
  },
  {
    id: 'ux-load-error-recovery',
    title: 'Give the "Failed to Load Presentation" screen a way out',
    category: 'resilience',
    impact: 'high',
    effort: 'S',
    audience: 'presenter',
    problem:
      'On boot the app restores the last deck URL from localStorage. If that deck was renamed or fails validation, the presenter lands on a dead-end error card with no buttons, and every reload hits the same saved URL.',
    proposal:
      'Add "Retry", "Open default deck" (clears the saved position) and "Pick another deck" (opens the decks list) buttons, and show which file failed and the first Zod issue path.',
    evidence: [
      { file: 'src/App.tsx', lines: '580-592', note: 'error card has no actions' },
      { file: 'src/App.tsx', lines: '348-353', note: 'restores saved deck on boot' },
    ],
    acceptanceCriteria: [
      'A broken saved deck URL can be recovered without DevTools.',
      'Error card names the failing file.',
    ],
  },
  {
    id: 'ux-error-boundary',
    title: 'Wrap the stage and drawers in an Error Boundary with "Recover stage"',
    category: 'resilience',
    impact: 'high',
    effort: 'M',
    audience: 'both',
    problem:
      'There is no React Error Boundary anywhere. A render error in Excalidraw, a QR badge or a drawer blanks the whole projector mid-talk.',
    proposal:
      'Add an ErrorBoundary component around SlideStage, DrawingBoardOverlay and the drawer host. The fallback keeps the top bar, shows "Recover stage" (remounts the child) and keeps the FSM state so the slide position is preserved.',
    evidence: [
      { file: 'src/App.tsx', note: 'no ErrorBoundary / componentDidCatch in src/' },
      { file: 'docs/SANITY_CHECK_RECOMMENDATIONS.md', note: 'Finding 2.2' },
    ],
    acceptanceCriteria: [
      'A thrown error inside a drawer leaves the slide visible.',
      'Recover stage restores the same slide index.',
    ],
  },
  {
    id: 'ux-native-confirm',
    title: 'Replace blocking confirm() pop-ups with in-drawer confirmations',
    category: 'presenter-flow',
    impact: 'medium',
    effort: 'S',
    audience: 'presenter',
    problem:
      'Clearing reviews and clearing audience answers use window.confirm(). On a projector this shows a system dialog to the whole room, freezes GSAP timelines and steals the clicker until dismissed.',
    proposal:
      'Use an inline two-step button ("Clear" → "Really clear 12 answers?") inside the drawer, styled with the existing tone-warning callout.',
    evidence: [
      { file: 'src/components/PresentationReviewDrawer.tsx', lines: '199' },
      { file: 'src/components/AudienceAnswersDrawer.tsx', lines: '120' },
    ],
    acceptanceCriteria: ['No window.confirm/alert/prompt calls remain in src/.'],
  },
  {
    id: 'ux-drawer-a11y',
    title: 'Make drawers real dialogs (role, label, focus trap, focus return)',
    category: 'accessibility',
    impact: 'medium',
    effort: 'M',
    audience: 'presenter',
    problem:
      'Twelve drawers render <aside className="drawer-panel"> without role="dialog", aria-modal or aria-labelledby. Focus is not moved into the drawer or returned to the HUD button when it closes, so screen readers and keyboard users get lost.',
    proposal:
      'Create a shared <Drawer title onClose> wrapper that sets role="dialog", aria-modal, aria-labelledby, moves focus to the first control, traps Tab, and restores focus on close. Migrate the drawers to it.',
    evidence: [
      { file: 'src/components/AudienceAnswersDrawer.tsx', lines: '138-139' },
      { file: 'src/components/SettingsDrawer.tsx' },
      { file: 'src/components/SlideDecksDrawer.tsx' },
    ],
    acceptanceCriteria: [
      'Every drawer exposes role="dialog" with an accessible name.',
      'Closing a drawer returns focus to the button that opened it.',
    ],
  },
  {
    id: 'ux-icon-button-labels',
    title: 'Label icon-only HUD buttons and link tooltips to them',
    category: 'accessibility',
    impact: 'medium',
    effort: 'S',
    audience: 'presenter',
    problem:
      'Tooltip renders role="tooltip" but the trigger has no aria-describedby, and icon-only buttons (Restart, Prev/Next arrows) have no aria-label. Screen readers announce "button".',
    proposal:
      'Generate an id in Tooltip (useId) and clone the child with aria-describedby; add aria-label to every icon-only button using the Tooltip label.',
    evidence: [
      { file: 'src/components/Tooltip.tsx', lines: '27-46' },
      { file: 'src/App.tsx', lines: '873-1012', note: 'bottom HUD buttons' },
    ],
    acceptanceCriteria: ['Every button in the bottom HUD has an accessible name.'],
  },
  {
    id: 'ux-focus-visible',
    title: 'Add a consistent, projector-visible focus ring',
    category: 'accessibility',
    impact: 'medium',
    effort: 'S',
    audience: 'presenter',
    problem:
      'app.css (3,198 lines) has only 6 :focus rules. Most buttons, badges and drawer controls show no visible focus, so keyboard users cannot see where they are.',
    proposal:
      'Add a global :focus-visible outline (2px solid var(--cyan), 2px offset) for button, a, [role=button], input, select, textarea, and remove any outline:none that hides it.',
    evidence: [{ file: 'src/styles/app.css' }],
    acceptanceCriteria: ['Tabbing through the HUD shows a clear ring on every control.'],
  },
  {
    id: 'ux-muted-contrast',
    title: 'Raise muted text contrast for projectors',
    category: 'accessibility',
    impact: 'medium',
    effort: 'S',
    audience: 'audience',
    problem:
      '--text-muted is #64748b on a #050914 background (about 4.1:1), below WCAG AA 4.5:1 for small text, and projectors wash it out further. 37 rules also use font sizes at 10–11px or 0.5–0.6rem.',
    proposal:
      'Lift --text-muted to #94a3b8 (≈7:1) and set a 12px floor for on-stage text; keep tiny sizes only for operator-only chrome.',
    evidence: [{ file: 'src/styles/app.css', lines: '9', note: '--text-muted: #64748b' }],
    acceptanceCriteria: ['Muted text meets 4.5:1 against the stage background.'],
  },
  {
    id: 'ux-reduced-motion',
    title: 'Respect prefers-reduced-motion across all GSAP timelines',
    category: 'accessibility',
    impact: 'medium',
    effort: 'M',
    audience: 'both',
    problem:
      'Only the hand-wave animation checks prefers-reduced-motion. Slide transitions (zoom-depth, stagger), blackout curtain, countdown rings and spotlight all run at full motion for people who asked the OS to reduce it, including audience members on the phone answer page.',
    proposal:
      'Add a single reducedMotion flag in gsapOrchestrator that turns transitions into short opacity fades (≤0.2s) and skips decorative loops; expose a manual toggle in Settings for presenters.',
    evidence: [
      { file: 'src/engine/gsapOrchestrator.ts', lines: '654-658', note: 'only check today' },
    ],
    acceptanceCriteria: [
      'With reduced motion on, no transform-based transitions run.',
      'All GSAP logic stays inside gsapOrchestrator.ts.',
    ],
  },
  {
    id: 'ux-fullscreen-wakelock',
    title: 'One-key fullscreen + screen wake lock while presenting',
    category: 'presenter-flow',
    impact: 'medium',
    effort: 'S',
    audience: 'presenter',
    problem:
      'There is no fullscreen control and no Screen Wake Lock. Laptops dim or sleep during long Q&A or breaks, and the browser chrome stays visible on the projector.',
    proposal:
      'Add a "Present" HUD button and the P key that calls requestFullscreen() and navigator.wakeLock.request("screen"), re-acquiring the lock on visibilitychange.',
    evidence: [{ file: 'src/App.tsx', note: 'no requestFullscreen / wakeLock usage in src/' }],
    acceptanceCriteria: [
      'P toggles fullscreen.',
      'Screen does not sleep during a 5-minute break countdown.',
    ],
  },
  {
    id: 'ux-presenter-timing',
    title: 'Show pacing vs target time next to the slide counter',
    category: 'presenter-flow',
    impact: 'medium',
    effort: 'M',
    audience: 'presenter',
    problem:
      'Decks declare totalTargetDurationSec and per-slide pacing budgets, and the app tracks elapsedSec, but the top bar only shows "SLIDE x/y · STEP a/b". The presenter cannot tell if they are ahead or behind until the post-talk Transcript Lab.',
    proposal:
      'Add a small pacing chip: elapsed / target and a green/amber/red dot driven by the cumulative slide budgets already in the schema.',
    evidence: [
      { file: 'src/App.tsx', lines: '700-712', note: 'slide/step badge' },
      { file: 'public/presentations/session-04.yaml', note: 'totalTargetDurationSec' },
    ],
    acceptanceCriteria: ['Chip turns amber at +10% and red at +25% over budget.'],
  },
  {
    id: 'ux-slide-block-budget',
    title: 'Split slides that break the 3-block cognitive budget',
    category: 'content-clarity',
    impact: 'high',
    effort: 'M',
    audience: 'audience',
    problem:
      'AGENTS.md caps slides at 2–3 blocks, yet a schema scan finds slide-03-clicker-fsm with 9 blocks, slide-02-architecture and slide-06-closing with 7, slide-02b-ikigai with 6, slide-04-dynamic-buffer with 5 (architecture-keynote.yaml) and s02-signals with 10 blocks (session-02.yaml).',
    proposal:
      'Split each over-budget slide into sequential slides or gate extra blocks behind clicker-next reveals with presenterCue strings. Add a Vitest budget test so new decks cannot regress.',
    evidence: [
      { file: 'public/presentations/architecture-keynote.yaml' },
      { file: 'public/presentations/session-02.yaml' },
      { file: 'AGENTS.md', note: 'Section 5: Slide Cognitive Budgets' },
    ],
    acceptanceCriteria: [
      'No slide renders more than 3 blocks at once.',
      'A test enforces the budget for every deck in decks.json.',
    ],
  },
  {
    id: 'ux-auto-dump-slides',
    title: 'Add clicker steps to multi-block slides that reveal everything at once',
    category: 'content-clarity',
    impact: 'medium',
    effort: 'S',
    audience: 'audience',
    problem:
      'slide-01-opening and slide-07-interactive (architecture-keynote.yaml) and s02-fix-and-fly (session-02.yaml) have several blocks but zero clicker-next reveals, so the audience reads ahead instead of listening.',
    proposal: 'Keep the hero on auto-after-enter and gate the rest behind clicker-next with presenterCue.',
    evidence: [
      { file: 'public/presentations/architecture-keynote.yaml' },
      { file: 'public/presentations/session-02.yaml' },
    ],
    acceptanceCriteria: ['Each listed slide has ≥1 clicker-next step with a presenterCue.'],
  },
  {
    id: 'ux-outro-qr-overload',
    title: 'Reduce the 4 QR codes on the outro recap slide',
    category: 'content-clarity',
    impact: 'medium',
    effort: 'S',
    audience: 'audience',
    problem:
      'outro-01-recap shows 4 QR codes at once (live slides, GitHub, Skool, …). The policy is max 1 primary QR (2 side-by-side). The room does not know which to scan.',
    proposal:
      'Keep one primary QR (Skool community) and reveal the others one at a time with clicker steps, or move them to a dedicated "Links" slide.',
    evidence: [
      { file: 'public/presentations/outro-deck.yaml' },
      { file: 'docs/PROGRESSIVE_DISCLOSURE_AUDIT.md' },
    ],
    acceptanceCriteria: ['No beat shows more than 2 QR codes.'],
  },
  {
    id: 'ux-audience-answer-feedback',
    title: 'Stronger submit feedback and offline retry on the phone answer page',
    category: 'audience-mobile',
    impact: 'medium',
    effort: 'S',
    audience: 'audience',
    problem:
      'On a flaky venue Wi-Fi, a failed POST drops the user back to "ready" with an error line but the answer is only kept in state; reloading the page loses it. There is no "sent ✓, it will appear on screen shortly" reassurance tied to the presenter feed.',
    proposal:
      'Persist the draft answer in localStorage, retry once automatically with backoff, and on success say "Sent ✓, look up at the screen", with a haptic (navigator.vibrate) tap on mobile.',
    evidence: [{ file: 'src/components/AudienceAnswerPage.tsx', lines: '91-135' }],
    acceptanceCriteria: [
      'Reloading the page keeps the unsent draft.',
      'A single network failure is retried automatically.',
    ],
  },
  {
    id: 'ux-answers-live-indicator',
    title: 'Show "live" status and new-answer count in the answers drawer',
    category: 'audience-mobile',
    impact: 'low',
    effort: 'S',
    audience: 'presenter',
    problem:
      'The presenter answers drawer polls every 8s but gives no sign of when it last refreshed or how many answers are new, so presenters press Replay repeatedly.',
    proposal: 'Add a pulsing "Live · updated 3s ago" chip and a "+N new" badge that GSAP-reveals only the new cards.',
    evidence: [{ file: 'src/components/AudienceAnswersDrawer.tsx', lines: '81-85' }],
    acceptanceCriteria: ['Drawer shows last-refresh age and the count of new answers.'],
  },
  {
    id: 'ux-drawer-mutual-exclusion',
    title: 'Make Escape close overlays in a predictable, visible order',
    category: 'presenter-flow',
    impact: 'low',
    effort: 'S',
    audience: 'presenter',
    problem:
      'Escape walks a hidden priority chain (break → networking → audience question → drawer → detour → blackout). When two layers are open the presenter has to guess how many presses get back to the slide.',
    proposal:
      'Keep a single overlay stack in App state, close the top-most layer on Escape, and show a tiny "Esc ×2 to slides" hint when more than one layer is open.',
    evidence: [{ file: 'src/App.tsx', lines: '418-431' }],
    acceptanceCriteria: ['Escape always closes the visually top-most layer first.'],
  },
  {
    id: 'ux-hud-density',
    title: 'Group the bottom HUD into primary vs operator controls',
    category: 'discoverability',
    impact: 'low',
    effort: 'M',
    audience: 'presenter',
    problem:
      'The bottom HUD lines up ~15 equally weighted buttons (Prev, Next, Decks, Slides, Blackout, Break, Networking, Question, Draw, Restart, Review, Debug, Settings, Gallery, Live). Prev/Next do not stand out and destructive Restart looks the same as Review.',
    proposal:
      'Make Prev/Next large primary buttons on the left, group stage tools in the middle, and collapse operator tools (Gallery, Live, Debug) into a "⋯" menu.',
    evidence: [{ file: 'src/App.tsx', lines: '873-1100' }],
    acceptanceCriteria: ['Prev/Next are visually primary; operator tools sit behind one menu.'],
  },
];
