import { useEffect, useRef } from 'react';
import { animateOverlayIn } from '../engine/gsapOrchestrator';
import { groupShortcuts } from '../engine/shortcuts';

interface ShortcutCheatSheetProps {
  open: boolean;
  onClose: () => void;
}

/** "?" overlay listing every keyboard binding, generated from KEY_TO_COMMAND. */
export function ShortcutCheatSheet({ open, onClose }: ShortcutCheatSheetProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open || !rootRef.current) return;
    const cleanup = animateOverlayIn(rootRef.current);
    closeRef.current?.focus();
    return cleanup;
  }, [open]);

  if (!open) return null;
  const groups = groupShortcuts();

  return (
    <div
      ref={rootRef}
      className="shortcut-sheet-backdrop"
      onClick={onClose}
    >
      <div
        className="shortcut-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="shortcut-sheet-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="shortcut-sheet-header">
          <h2 id="shortcut-sheet-title">⌨️ Keyboard shortcuts</h2>
          <button
            ref={closeRef}
            type="button"
            className="btn"
            aria-label="Close keyboard shortcuts"
            onClick={onClose}
          >
            Esc
          </button>
        </div>
        <div className="shortcut-sheet-grid">
          {groups.map(({ group, entries }) => (
            <section key={group} data-overlay-item className="shortcut-sheet-group">
              <h3>{group}</h3>
              <ul>
                {entries.map((entry) => (
                  <li key={`${entry.command}-${entry.label}`}>
                    <span className="shortcut-keys">
                      {entry.keys.map((k) => (
                        <kbd key={k}>{k}</kbd>
                      ))}
                    </span>
                    <span>{entry.label}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
