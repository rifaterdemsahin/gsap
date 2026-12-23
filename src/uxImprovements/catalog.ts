/**
 * 🧭 UX Improvement Catalog
 *
 * Findings from a second full scan of the KineticDeck repository (20 Dec 2026),
 * after the first 22 findings shipped in PR #2.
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
    id: 'ux-media-delete-guard',
    title: 'Guard the one-click media delete and report failures',
    category: 'resilience',
    impact: 'high',
    effort: 'S',
    audience: 'both',
    problem:
      'In the Media Library drawer the trash button permanently deletes the Azure blob on the first click. There is no confirm step and no undo, and a failed DELETE is swallowed by an empty catch. If a slide uses that image, it breaks on the projector.',
    proposal:
      'Reuse useTwoStepConfirm ("Delete" → "Really delete?") on the trash button. Warn when the image URL appears in any loaded deck, and show an inline error when the request fails.',
    evidence: [
      { file: 'src/components/MediaLibraryDrawer.tsx', lines: '237-248', note: 'handleDelete, catch ignores errors' },
      { file: 'src/components/MediaLibraryDrawer.tsx', lines: '463-470', note: 'trash button' },
      { file: 'src/hooks/useTwoStepConfirm.ts', note: 'existing two-step hook to reuse' },
    ],
    acceptanceCriteria: [
      'A single click on the trash button deletes nothing.',
      'A failed delete shows a visible error message.',
      'Deleting an image used by a slide shows a warning naming that slide.',
    ],
  },
  {
    id: 'ux-static-pages-native-dialogs',
    title: 'Replace native prompt/confirm dialogs and one-click delete on the Gallery and Feedback pages',
    category: 'presenter-flow',
    impact: 'medium',
    effort: 'S',
    audience: 'presenter',
    problem:
      'PR #2 removed the native browser dialogs from the React app, but the standalone pages still use them. gallery.html renames through a native prompt dialog and deletes through a native confirm dialog, and the Delete button in feedback.html removes an item at once with no confirm or undo.',
    proposal:
      'Use an inline rename field and a two-step Delete button on gallery.html, and a two-step Delete with a 6s "Undo" toast on feedback.html.',
    evidence: [
      { file: 'public/gallery.html', lines: '253', note: 'native prompt dialog for rename' },
      { file: 'public/gallery.html', lines: '271', note: 'native confirm dialog for delete' },
      { file: 'public/feedback.html', lines: '356-361', note: 'Delete fires immediately' },
    ],
    acceptanceCriteria: [
      'public/*.html opens no native prompt, confirm or alert dialogs.',
      'Deleting a feedback item needs two clicks or can be undone.',
    ],
  },
  {
    id: 'ux-drawer-close-labels',
    title: 'Name the icon-only ✕ close buttons in the drawers',
    category: 'accessibility',
    impact: 'medium',
    effort: 'S',
    audience: 'presenter',
    problem:
      'PR #2 labelled the bottom HUD, but 12 ✕ buttons across 11 drawers (Admin, Answers, Changelog, Q&A buffer, Media ×2, Schema, Send Email, Settings, Decks, Slides, Transcript) are still icon-only with no aria-label or title. Screen readers announce just "button".',
    proposal:
      'Add a shared <DrawerCloseButton onClose label="Close settings"> next to DrawerPanel and use it in every drawer, and give the Media Library rename-cancel ✕ an aria-label.',
    evidence: [
      { file: 'src/components/SettingsDrawer.tsx', lines: '87-88' },
      { file: 'src/components/SendEmailDrawer.tsx', lines: '109-110' },
      { file: 'src/components/AdminDrawer.tsx', lines: '106-107' },
      { file: 'src/components/DrawerPanel.tsx' },
    ],
    acceptanceCriteria: [
      'Every ✕ button in src/components has an accessible name.',
      'A test fails if an <X /> icon button has no aria-label.',
    ],
  },
  {
    id: 'ux-form-label-association',
    title: 'Connect drawer form labels to their fields',
    category: 'accessibility',
    impact: 'medium',
    effort: 'S',
    audience: 'presenter',
    problem:
      'The Q&A buffer (6 fields), Send Email (3), Schema Inspector (1) and Answers drawer (1) use <label className="field-label"> without htmlFor or wrapping, so clicking a label does not focus its field and screen readers read the fields without a name. Only the audience phone page wires them up.',
    proposal: 'Add id/htmlFor pairs (useId) to every field-label in the drawers.',
    evidence: [
      { file: 'src/components/DynamicBufferDrawer.tsx', lines: '123-190' },
      { file: 'src/components/SendEmailDrawer.tsx', lines: '121-150' },
      { file: 'src/components/SchemaInspectorDrawer.tsx', lines: '112' },
      { file: 'src/components/AudienceAnswerPage.tsx', note: 'reference: already uses htmlFor' },
    ],
    acceptanceCriteria: ['Clicking any drawer label focuses its field.', 'Every input, select and textarea in the drawers has an accessible name.'],
  },
  {
    id: 'ux-email-send-preview',
    title: 'Show who will get the email, and flag invalid addresses, before sending',
    category: 'presenter-flow',
    impact: 'high',
    effort: 'S',
    audience: 'presenter',
    problem:
      'Send Follow-Up Email keeps any token that contains "@" and silently drops the rest, then sends straight away. Sending can\'t be undone, yet the presenter never sees how many people it goes to or which addresses were thrown away. This matters given the open TODO about emails not reaching every attendee.',
    proposal:
      'Parse the recipients as the presenter types, show "23 valid · 2 invalid" chips with the invalid ones highlighted, and change the button to "Send to 23 people". Ask for one extra confirm when there are more than 10 recipients.',
    evidence: [
      { file: 'src/components/SendEmailDrawer.tsx', lines: '43-55', note: 'includes("@") filter' },
      { file: 'src/components/SendEmailDrawer.tsx', lines: '173-181', note: 'Send button' },
      { file: 'TODO.md', note: 'Email delivery end-to-end verification' },
    ],
    acceptanceCriteria: [
      'Invalid addresses are listed before sending, not dropped silently.',
      'The send button names the number of recipients.',
      'Unit test for the recipient parser.',
    ],
  },
  {
    id: 'ux-ask-ai-cancel',
    title: 'Let the presenter cancel a slow Gemini answer and show the wait',
    category: 'presenter-flow',
    impact: 'medium',
    effort: 'S',
    audience: 'presenter',
    problem:
      'When the presenter asks Gemini from the Q&A buffer, the drawer shows a spinner. The server waits up to 45s, the client passes no AbortSignal, and the drawer has no cancel button or elapsed time. In front of a room, 45 silent seconds feels broken.',
    proposal:
      'Pass an AbortController signal from DynamicBufferDrawer through handleAskAi to askAi. Show "Asking Gemini… 12s" and a Cancel button, and after 15s offer "Use offline answer".',
    evidence: [
      { file: 'src/components/DynamicBufferDrawer.tsx', lines: '62-79' },
      { file: 'src/App.tsx', lines: '671-682', note: 'handleAskAi passes no signal' },
      { file: 'src/services/askAiApi.ts', lines: '24-30', note: 'askAi already accepts a signal' },
      { file: 'server/index.mjs', lines: '816', note: '45s server timeout' },
    ],
    acceptanceCriteria: ['Cancel stops the request and clears the spinner.', 'Elapsed seconds are visible while it waits.'],
  },
  {
    id: 'ux-image-load-fallback',
    title: 'Show a clean placeholder when a slide image fails to load',
    category: 'resilience',
    impact: 'medium',
    effort: 'S',
    audience: 'audience',
    problem:
      'Image blocks load from Azure Blob URLs with no onError handler. If a blob was renamed or deleted, or the venue Wi-Fi drops, the projector shows the browser\'s broken-image icon with the alt text, mid-slide.',
    proposal:
      'Add onError to the image block that swaps to a styled placeholder card (alt text plus a small "image unavailable" line). Log the failing URL so the operator can spot it in the Media Library.',
    evidence: [{ file: 'src/components/SlideStage.tsx', lines: '182-195', note: 'image-block-img has no onError' }],
    acceptanceCriteria: ['A 404 image renders the placeholder card, not a broken icon.'],
  },
  {
    id: 'ux-gallery-keyboard-dropzone',
    title: 'Make the Gallery upload dropzone work from the keyboard',
    category: 'accessibility',
    impact: 'low',
    effort: 'S',
    audience: 'presenter',
    problem:
      'The gallery dropzone has role="button" and tabindex="0", so it takes focus, but only a click handler opens the file picker. Enter and Space do nothing. The name field next to it has only a placeholder, with no label.',
    proposal:
      'Handle Enter and Space on the dropzone to call fileInput.click(), and add an aria-label (or a visible label) to #uploadNameInput.',
    evidence: [
      { file: 'public/gallery.html', lines: '136-145' },
      { file: 'public/gallery.html', lines: '350-352', note: 'click-only handler' },
    ],
    acceptanceCriteria: ['Tabbing to the dropzone and pressing Enter opens the file picker.'],
  },
  {
    id: 'ux-static-toasts-live',
    title: 'Announce Gallery and Feedback toasts to screen readers',
    category: 'accessibility',
    impact: 'low',
    effort: 'S',
    audience: 'presenter',
    problem:
      'The Gallery and Feedback pages confirm every action (copied, deleted, renamed) through a #toast div that has no role="status" or aria-live, so the confirmation is visual only and disappears.',
    proposal: 'Add role="status" aria-live="polite" to both toast elements.',
    evidence: [
      { file: 'public/gallery.html', lines: '161' },
      { file: 'public/feedback.html', lines: '179' },
    ],
    acceptanceCriteria: ['Both toasts have role="status" and aria-live="polite".'],
  },
  {
    id: 'ux-live-document-title',
    title: 'Put the deck and slide in the browser tab title',
    category: 'discoverability',
    impact: 'low',
    effort: 'S',
    audience: 'both',
    problem:
      'The tab title is always "KineticDeck — GSAP Interactive Presentation Engine", on the presenter view and on the audience phone page alike. Presenters with several decks open can\'t tell the tabs apart, and phones show an engine name instead of the question.',
    proposal:
      'Set document.title to "3/9 · Session 02 · KineticDeck" while presenting, and "Answer: <question> · Cambridge AI Academy" on the audience page.',
    evidence: [
      { file: 'index.html', lines: '7' },
      { file: 'src/App.tsx', note: 'no document.title updates in src/' },
    ],
    acceptanceCriteria: ['The tab title follows the current slide.', 'The audience page title names the question.'],
  },
];
