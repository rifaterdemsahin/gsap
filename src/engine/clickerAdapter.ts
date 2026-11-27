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
  | 'TOGGLE_REVIEW';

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

const KEY_TO_COMMAND: Record<string, ClickerCommand> = {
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
  Backspace: 'PREV',
  KeyB: 'PREV',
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
  KeyG: 'TOGGLE_SETTINGS',
  Comma: 'TOGGLE_SETTINGS',
  KeyM: 'TOGGLE_MEDIA',
  KeyL: 'TOGGLE_SLIDES',
  KeyD: 'TOGGLE_DECKS',
  KeyV: 'TOGGLE_DECKS',
  KeyX: 'TOGGLE_QUESTION_SPOTLIGHT',
  KeyR: 'TOGGLE_RESPONSES',
  KeyH: 'TOGGLE_NETWORKING',
  Slash: 'TOGGLE_DRAWING',
  KeyA: 'TOGGLE_ADMIN',
  KeyF: 'TOGGLE_REVIEW',
};

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName.toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') {
    return true;
  }
  return target.isContentEditable;
}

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

    const command = KEY_TO_COMMAND[event.code];
    if (!command) {
      return;
    }

    const now = Date.now();
    // Debounce rapid NEXT/PREV hardware bounces from mechanical clicker switches
    if (
      (command === 'NEXT' || command === 'PREV') &&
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
