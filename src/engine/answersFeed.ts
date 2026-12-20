/** ux-answers-live-indicator: pure helpers for the presenter answers feed. */
export function findNewAnswerIds(
  previousIds: ReadonlySet<string> | null,
  next: readonly { id: string }[],
): string[] {
  // First load: nothing is "new", the whole list cascades in.
  if (previousIds === null) return [];
  return next.filter((a) => !previousIds.has(a.id)).map((a) => a.id);
}

export function formatRefreshAge(lastRefreshMs: number | null, nowMs: number): string {
  if (lastRefreshMs === null) return 'connecting…';
  const sec = Math.max(0, Math.round((nowMs - lastRefreshMs) / 1000));
  if (sec < 2) return 'updated just now';
  if (sec < 60) return `updated ${sec}s ago`;
  return `updated ${Math.floor(sec / 60)}m ago`;
}
