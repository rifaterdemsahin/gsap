import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  type HTMLAttributes,
  type ReactNode,
} from 'react';
import { FOCUSABLE_SELECTOR, wrapFocusIndex } from '../engine/focusTrap';

interface DrawerPanelProps extends HTMLAttributes<HTMLElement> {
  children: ReactNode;
}

/**
 * ux-drawer-a11y: shared drawer shell. Renders the `<aside className="drawer-panel">`
 * as a real modal dialog: role, aria-modal, aria-labelledby (its .drawer-title),
 * focus moved inside on open, Tab trapped, focus returned to the opener on close.
 */
export function DrawerPanel({ children, ...rest }: DrawerPanelProps) {
  const panelRef = useRef<HTMLElement>(null);
  const titleId = useId();
  const openerRef = useRef<HTMLElement | null>(
    typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null,
  );

  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    const title = panel.querySelector<HTMLElement>('.drawer-title');
    if (title && !title.id) title.id = titleId;
  }, [titleId]);

  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    const focusables = () =>
      Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
        (el) => el.offsetParent !== null || el === document.activeElement,
      );
    // First control in DOM order (usually the header's close button), so a
    // stray Enter from a clicker can only close the drawer, never run an action.
    const first = focusables()[0] ?? panel;
    first.focus({ preventScroll: true });

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return;
      const items = focusables();
      const idx = items.indexOf(document.activeElement as HTMLElement);
      const target = wrapFocusIndex(idx, items.length, event.shiftKey);
      if (target !== null) {
        event.preventDefault();
        items[target]?.focus();
      }
    };
    panel.addEventListener('keydown', onKeyDown);

    const opener = openerRef.current;
    return () => {
      panel.removeEventListener('keydown', onKeyDown);
      if (opener && opener.isConnected && opener !== document.body) {
        opener.focus({ preventScroll: true });
      }
    };
  }, []);

  return (
    <aside
      ref={panelRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby={rest['aria-label'] ? undefined : titleId}
      tabIndex={-1}
      {...rest}
      className={rest.className ?? 'drawer-panel'}
    >
      {children}
    </aside>
  );
}
