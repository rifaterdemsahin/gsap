import type { PresentationDeck } from '../schema/presentationSchema';

/**
 * ux-presenter-timing: live pacing vs the deck's per-slide budgets.
 * Budget through the current slide = sum of pacing.targetDurationSec for
 * slides 0..slideIndex. Amber at +10% over, red at +25% over.
 */
export type PacingTone = 'green' | 'amber' | 'red';

export const PACING_AMBER_RATIO = 0.1;
export const PACING_RED_RATIO = 0.25;

export interface PacingStatus {
  elapsedSec: number;
  budgetThroughSlideSec: number;
  totalTargetSec: number;
  overRatio: number;
  tone: PacingTone;
}

export function pacingTone(overRatio: number): PacingTone {
  if (overRatio >= PACING_RED_RATIO) return 'red';
  if (overRatio >= PACING_AMBER_RATIO) return 'amber';
  return 'green';
}

export function computePacing(
  deck: PresentationDeck,
  slideIndex: number,
  elapsedSec: number,
): PacingStatus {
  const budgets = deck.slides.map((s) => s.pacing.targetDurationSec);
  const clamped = Math.max(0, Math.min(slideIndex, budgets.length - 1));
  const budgetThroughSlideSec = budgets
    .slice(0, clamped + 1)
    .reduce((a, b) => a + b, 0);
  const totalTargetSec =
    deck.meta.totalTargetDurationSec || budgets.reduce((a, b) => a + b, 0);
  const overRatio =
    budgetThroughSlideSec > 0
      ? (elapsedSec - budgetThroughSlideSec) / budgetThroughSlideSec
      : 0;
  return {
    elapsedSec,
    budgetThroughSlideSec,
    totalTargetSec,
    overRatio,
    tone: pacingTone(overRatio),
  };
}
