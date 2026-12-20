/**
 * ux-drawer-mutual-exclusion: one overlay stack, ordered by what is visually
 * on top (mirrors the CSS z-index of each layer). Escape always closes the
 * top-most open layer first.
 */
export type OverlayLayer =
  | 'shortcuts'
  | 'hudMenu'
  | 'audienceQuestion'
  | 'break'
  | 'networking'
  | 'blackout'
  | 'drawer'
  | 'detour';

/** Visual stacking order, top first (see z-index in app.css / inline styles). */
export const OVERLAY_Z_ORDER: readonly OverlayLayer[] = [
  'shortcuts', // .shortcut-sheet-backdrop z 9800
  'hudMenu', // .hud-menu-popover (opens above the HUD)
  'audienceQuestion', // AudienceQuestionPanel z 9200
  'break', // .break-overlay z 70
  'networking', // .networking-overlay z 70
  'blackout', // .blackout-curtain z 60
  'drawer', // .drawer-backdrop z 40 / spotlight z 55
  'detour', // dynamic Show detour on the stage itself
];

export type OverlayFlags = Partial<Record<OverlayLayer, boolean>>;

export function openOverlayStack(flags: OverlayFlags): OverlayLayer[] {
  return OVERLAY_Z_ORDER.filter((layer) => flags[layer]);
}

export function topOverlay(flags: OverlayFlags): OverlayLayer | null {
  return openOverlayStack(flags)[0] ?? null;
}

/** "Esc ×2 to slides" hint, only when more than one layer is open. */
export function escapeHint(flags: OverlayFlags): string | null {
  const depth = openOverlayStack(flags).length;
  return depth > 1 ? `Esc ×${depth} to slides` : null;
}
