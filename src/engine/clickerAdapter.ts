export type ClickerCommand =
  | 'NEXT'
  | 'PREV'
  | 'BLACKOUT'
  | 'EXIT_OVERLAY'
  | 'TOGGLE_QA'
  | 'TOGGLE_TRANSCRIPT'
  | 'TOGGLE_SCHEMA'
  | 'TOGGLE_SETTINGS'
  | 'TOGGLE_MEDIA'
  | 'TOGGLE_SLIDES'
  | 'TOGGLE_DECKS'
  | 'TOGGLE_QUESTION_SPOTLIGHT'
  | 'TOGGLE_RESPONSES'
  | 'TOGGLE_BREAK'
  | 'TOGGLE_NETWORKING'
  | 'TOGGLE_DRAWING'
  | 'TOGGLE_ADMIN'
  | 'TOGGLE_REVIEW'
  | 'TOGGLE_SHORTCUTS'
  | 'OPEN_GAME'
  | 'FIRST_SLIDE'
  | 'LAST_SLIDE'
  | 'TOGGLE_PRESENT';

export interface ClickerSignal {
  command: ClickerCommand;
  rawKey: string;
  code: string;
  deviceType: 'hid-clicker-or-keyboard';
  timestampMs: number;
}

export interface ClickerAdapterOptions {
  debounceMs: number;
  onSignal: (signal: ClickerSignal) => void;
}

export const KEY_TO_COMMAND: Readonly<Record<string, ClickerCommand>> = {
  // Standard HID presentation clickers (Logitech R400/R800/Spotlight, Kensington)
  PageDown: 'NEXT',
  ArrowRight: 'NEXT',
  ArrowDown: 'NEXT',
  Space: 'NEXT',
  Enter: 'NEXT',
  KeyN: 'NEXT',
  PageUp: 'PREV',
  ArrowLeft: 'PREV',
  ArrowUp: 'PREV',
  KeyB: 'PREV',
  // Jump to the first / last slide (via FSM GOTO_SLIDE)
  Home: 'FIRST_SLIDE',
  End: 'LAST_SLIDE',
  // Blackout curtain shortcut: C or Period (.)
  KeyC: 'BLACKOUT',
  Period: 'BLACKOUT',
  // Escape / F5 presenter controls
  Escape: 'EXIT_OVERLAY',
  // Operator drawer hotkeys
  KeyQ: 'TOGGLE_QA',
  KeyT: 'TOGGLE_TRANSCRIPT',
  KeyI: 'TOGGLE_SCHEMA',
  KeyS: 'TOGGLE_SETTINGS',
  Comma: 'TOGGLE_SETTINGS',
  KeyM: 'TOGGLE_MEDIA',
  KeyL: 'TOGGLE_SLIDES',
  KeyD: 'TOGGLE_DECKS',
  KeyV: 'TOGGLE_DECKS',
  KeyX: 'TOGGLE_QUESTION_SPOTLIGHT',
  KeyR: 'TOGGLE_RESPONSES',
  // Opens the Build Your Bot game in a new tab
  KeyG: 'OPEN_GAME',
  KeyH: 'TOGGLE_NETWORKING',
  KeyW: 'TOGGLE_BREAK',
  Slash: 'TOGGLE_DRAWING',
  KeyA: 'TOGGLE_ADMIN',
  KeyF: 'TOGGLE_REVIEW',
  // Fullscreen + screen wake lock
  KeyP: 'TOGGLE_PRESENT',
};

/** Shift-modified bindings (checked before KEY_TO_COMMAND). */
export const SHIFT_KEY_TO_COMMAND: Readonly<Record<string, ClickerCommand>> = {
  // "?" (Shift + /) opens the keyboard cheat-sheet
  Slash: 'TOGGLE_SHORTCUTS',
};

export function resolveClickerCommand(
  code: string,
  shiftKey = false,
): ClickerCommand | undefined {
  if (shiftKey && SHIFT_KEY_TO_COMMAND[code]) {
    return SHIFT_KEY_TO_COMMAND[code];
  }
  return KEY_TO_COMMAND[code];
}

/** Minimal element shape so the guards work in the DOM and in node tests. */
interface ElementLike {
  tagName: string;
  isContentEditable?: boolean;
  getAttribute?: (name: string) => string | null;
  closest?: (selector: string) => unknown;
  matches?: (selector: string) => boolean;
}

function asElementLike(target: EventTarget | ElementLike | null): ElementLike | null {
  if (!target || typeof (target as ElementLike).tagName !== 'string') {
    return null;
  }
  return target as ElementLike;
}

export function isEditableElement(target: EventTarget | ElementLike | null): boolean {
  const el = asElementLike(target);
  if (!el) return false;
  const tag = el.tagName.toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') {
    return true;
  }
  return Boolean(el.isContentEditable);
}

const INTERACTIVE_ROLES = new Set([
  'button',
  'link',
  'menuitem',
  'checkbox',
  'switch',
  'tab',
  'option',
]);

/**
 * True when Enter/Space should activate the focused control instead of
 * advancing the slide: buttons, links, [role=button] and anything inside
 * a drawer or dialog.
 */
export function isInteractiveElement(target: EventTarget | ElementLike | null): boolean {
  const el = asElementLike(target);
  if (!el) return false;
  if (el.closest?.('.drawer-panel, [role="dialog"], [role="menu"]')) return true;
  const tag = el.tagName.toLowerCase();
  const role = el.getAttribute?.('role');
  const isControl =
    tag === 'button' ||
    tag === 'a' ||
    tag === 'summary' ||
    Boolean(role && INTERACTIVE_ROLES.has(role));
  if (!isControl) return false;
  // A HUD button that merely kept focus after a mouse click should not
  // swallow Space/Enter; only keyboard focus (:focus-visible) counts.
  try {
    return el.matches ? el.matches(':focus-visible') : true;
  } catch {
    return true;
  }
}

/** Keys that activate focused controls natively (and must not be hijacked). */
export const ACTIVATION_CODES: ReadonlySet<string> = new Set([
  'Enter',
  'NumpadEnter',
  'Space',
]);

/**
 * Binds hardware presentation clicker HID events (and keyboard equivalents)
 * with configurable hardware debounce to prevent accidental double-advances.
 */
export function attachClickerHardware(
  options: ClickerAdapterOptions,
): () => void {
  let lastTriggerMs = 0;

  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.metaKey || event.ctrlKey || event.altKey) {
      return;
    }
    if (isEditableElement(event.target)) {
      return;
    }
    // Let Enter/Space click focused buttons; PageDown/arrows keep working.
    if (ACTIVATION_CODES.has(event.code) && isInteractiveElement(event.target)) {
      return;
    }

    const command = resolveClickerCommand(event.code, event.shiftKey);
    if (!command) {
      return;
    }

    // Holding the key down must not open a tab per key repeat.
    if (command === 'OPEN_GAME' && event.repeat) {
      event.preventDefault();
      return;
    }

    const now = Date.now();
    // Debounce rapid NEXT/PREV hardware bounces from mechanical clicker switches
    if (
      (command === 'NEXT' ||
        command === 'PREV' ||
        command === 'FIRST_SLIDE' ||
        command === 'LAST_SLIDE') &&
      now - lastTriggerMs < options.debounceMs
    ) {
      event.preventDefault();
      return;
    }

    event.preventDefault();
    lastTriggerMs = now;

    options.onSignal({
      command,
      rawKey: event.key,
      code: event.code,
      deviceType: 'hid-clicker-or-keyboard',
      timestampMs: now,
    });
  };

  window.addEventListener('keydown', handleKeyDown, { passive: false });

  return () => {
    window.removeEventListener('keydown', handleKeyDown);
  };
}
