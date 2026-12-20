/** ux-drawer-a11y: pure focus-trap math (wraps Tab / Shift+Tab inside a dialog). */
export const FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  'a[href]',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

/**
 * Returns the index focus should wrap to, or null when the browser's default
 * Tab behaviour already stays inside the dialog.
 */
export function wrapFocusIndex(
  currentIndex: number,
  count: number,
  shiftKey: boolean,
): number | null {
  if (count === 0) return null;
  if (currentIndex === -1) return shiftKey ? count - 1 : 0;
  if (shiftKey && currentIndex === 0) return count - 1;
  if (!shiftKey && currentIndex === count - 1) return 0;
  return null;
}
