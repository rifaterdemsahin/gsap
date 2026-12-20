/**
 * Pure two-step confirmation logic shared by the Restart guard and
 * in-drawer "Really clear?" buttons. The first press arms the action;
 * a second press inside `windowMs` confirms it. An armed state expires.
 */
export interface TwoStepState {
  armedAtMs: number | null;
}

export const TWO_STEP_WINDOW_MS = 3000;

export function isArmed(
  state: TwoStepState,
  nowMs: number,
  windowMs: number = TWO_STEP_WINDOW_MS,
): boolean {
  return state.armedAtMs !== null && nowMs - state.armedAtMs < windowMs;
}

export function pressTwoStep(
  state: TwoStepState,
  nowMs: number,
  windowMs: number = TWO_STEP_WINDOW_MS,
): { next: TwoStepState; confirmed: boolean } {
  if (isArmed(state, nowMs, windowMs)) {
    return { next: { armedAtMs: null }, confirmed: true };
  }
  return { next: { armedAtMs: nowMs }, confirmed: false };
}
