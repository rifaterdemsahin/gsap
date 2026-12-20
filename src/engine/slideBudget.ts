import type { SlideNode } from '../schema/presentationSchema';

/**
 * Slide cognitive budget (AGENTS.md §5): what the audience actually sees
 * at each clicker beat, mirroring GsapOrchestrator.syncInitialRevealVisibility.
 */
export const MAX_VISIBLE_BLOCKS = 3;
export const MAX_VISIBLE_QR_CODES = 2;

const SEQUENTIAL_PRESETS = new Set(['focus-dim-others', 'slide-in-right', 'fade-in-out']);

export function isSequentialStage(slide: SlideNode): boolean {
  return (
    slide.layout === 'center-stage' ||
    slide.reveals.some((r) => SEQUENTIAL_PRESETS.has(r.preset))
  );
}

/** Block ids visible after reveal `step` (-1 = before any reveal). */
export function visibleBlockIdsAtStep(slide: SlideNode, step: number): string[] {
  const targeted = new Set(slide.reveals.flatMap((r) => r.targetIds));
  const visible = new Set(
    slide.blocks.filter((b) => !targeted.has(b.id)).map((b) => b.id),
  );
  const sequential = isSequentialStage(slide);
  slide.reveals.forEach((reveal, index) => {
    const shown = sequential ? index === step : index <= step;
    if (shown) reveal.targetIds.forEach((id) => visible.add(id));
  });
  return slide.blocks.map((b) => b.id).filter((id) => visible.has(id));
}

function countQrCodes(block: SlideNode['blocks'][number]): number {
  // QR configs live on callouts, bullet items and architecture-flow nodes.
  const json = JSON.stringify(block);
  return (json.match(/"qrCode":\{/g) ?? []).length;
}

export interface BeatBudget {
  step: number;
  blocks: number;
  qrCodes: number;
}

export function slideBeatBudgets(slide: SlideNode): BeatBudget[] {
  const beats: BeatBudget[] = [];
  const byId = new Map(slide.blocks.map((b) => [b.id, b]));
  for (let step = -1; step < slide.reveals.length; step += 1) {
    const ids = visibleBlockIdsAtStep(slide, step);
    beats.push({
      step,
      blocks: ids.length,
      qrCodes: ids.reduce((n, id) => n + countQrCodes(byId.get(id)!), 0),
    });
  }
  return beats;
}

export function maxVisibleBlocks(slide: SlideNode): number {
  return Math.max(...slideBeatBudgets(slide).map((b) => b.blocks));
}

export function maxVisibleQrCodes(slide: SlideNode): number {
  return Math.max(...slideBeatBudgets(slide).map((b) => b.qrCodes));
}
