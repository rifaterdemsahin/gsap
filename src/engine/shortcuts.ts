import {
  KEY_TO_COMMAND,
  SHIFT_KEY_TO_COMMAND,
  type ClickerCommand,
} from './clickerAdapter';

/**
 * Single source of truth for the "?" cheat-sheet and the Settings drawer
 * shortcut list. Generated from KEY_TO_COMMAND so docs can never drift.
 */
export type ShortcutGroup = 'Navigate' | 'Stage' | 'Audience' | 'Operator';

export const SHORTCUT_GROUP_ORDER: ShortcutGroup[] = [
  'Navigate',
  'Stage',
  'Audience',
  'Operator',
];

export const COMMAND_META: Record<ClickerCommand, { label: string; group: ShortcutGroup }> = {
  NEXT: { label: 'Next reveal / slide', group: 'Navigate' },
  PREV: { label: 'Previous reveal / slide', group: 'Navigate' },
  FIRST_SLIDE: { label: 'First slide', group: 'Navigate' },
  LAST_SLIDE: { label: 'Last slide', group: 'Navigate' },
  EXIT_OVERLAY: { label: 'Close the top-most layer', group: 'Navigate' },
  TOGGLE_SLIDES: { label: 'Slide navigator', group: 'Navigate' },
  TOGGLE_DECKS: { label: 'Switch deck', group: 'Navigate' },
  BLACKOUT: { label: 'Blackout curtain', group: 'Stage' },
  TOGGLE_PRESENT: { label: 'Present (fullscreen + keep awake)', group: 'Stage' },
  TOGGLE_BREAK: { label: '5-minute break', group: 'Stage' },
  TOGGLE_NETWORKING: { label: 'Networking overlay', group: 'Stage' },
  TOGGLE_DRAWING: { label: 'Drawing board', group: 'Stage' },
  TOGGLE_QA: { label: 'Audience question QR', group: 'Audience' },
  TOGGLE_QUESTION_SPOTLIGHT: { label: 'Big question spotlight', group: 'Audience' },
  TOGGLE_RESPONSES: { label: 'Audience answers', group: 'Audience' },
  OPEN_GAME: { label: 'Open the Build Your Bot game (new tab)', group: 'Audience' },
  TOGGLE_SETTINGS: { label: 'Stage settings', group: 'Operator' },
  TOGGLE_TRANSCRIPT: { label: 'Transcript Lab', group: 'Operator' },
  TOGGLE_SCHEMA: { label: 'Schema inspector', group: 'Operator' },
  TOGGLE_MEDIA: { label: 'Media library', group: 'Operator' },
  TOGGLE_ADMIN: { label: 'Admin', group: 'Operator' },
  TOGGLE_REVIEW: { label: 'Review presentation', group: 'Operator' },
  TOGGLE_SHORTCUTS: { label: 'Keyboard cheat-sheet', group: 'Operator' },
};

/** Zoom keys are handled in App.tsx rather than the clicker adapter. */
export const ZOOM_SHORTCUTS: { keys: string[]; label: string; group: ShortcutGroup }[] = [
  { keys: ['+'], label: 'Zoom stage in', group: 'Stage' },
  { keys: ['-'], label: 'Zoom stage out', group: 'Stage' },
  { keys: ['0'], label: 'Reset stage zoom', group: 'Stage' },
];

const CODE_LABELS: Record<string, string> = {
  ArrowRight: '→',
  ArrowLeft: '←',
  ArrowUp: '↑',
  ArrowDown: '↓',
  Period: '.',
  Comma: ',',
  Slash: '/',
  Escape: 'Esc',
  PageDown: 'PgDn',
  PageUp: 'PgUp',
};

/** Tooltip words that describe a mouse action rather than a key. */
export const NON_KEY_SHORTCUT_HINTS = new Set(['Click', 'Click twice']);

/** Every key label a tooltip may advertise (bindings + zoom keys). */
export function boundKeyLabels(): Set<string> {
  return new Set(buildShortcutList().flatMap((e) => e.keys));
}

export function keyCodeLabel(code: string): string {
  if (CODE_LABELS[code]) return CODE_LABELS[code];
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  return code;
}

export interface ShortcutEntry {
  command: ClickerCommand | 'ZOOM';
  keys: string[];
  label: string;
  group: ShortcutGroup;
}

export function buildShortcutList(): ShortcutEntry[] {
  const byCommand = new Map<ClickerCommand, string[]>();
  for (const [code, command] of Object.entries(KEY_TO_COMMAND)) {
    const list = byCommand.get(command) ?? [];
    list.push(keyCodeLabel(code));
    byCommand.set(command, list);
  }
  for (const [code, command] of Object.entries(SHIFT_KEY_TO_COMMAND)) {
    const list = byCommand.get(command) ?? [];
    list.push(code === 'Slash' ? '?' : `Shift+${keyCodeLabel(code)}`);
    byCommand.set(command, list);
  }
  const entries: ShortcutEntry[] = [];
  for (const [command, keys] of byCommand) {
    entries.push({ command, keys, ...COMMAND_META[command] });
  }
  for (const z of ZOOM_SHORTCUTS) {
    entries.push({ command: 'ZOOM', ...z });
  }
  return entries;
}

export function groupShortcuts(
  entries: ShortcutEntry[] = buildShortcutList(),
): { group: ShortcutGroup; entries: ShortcutEntry[] }[] {
  return SHORTCUT_GROUP_ORDER.map((group) => ({
    group,
    entries: entries.filter((e) => e.group === group),
  })).filter((g) => g.entries.length > 0);
}
