import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { parsePresentationSource } from './schemaLoader';
import {
  createInitialPresentationState,
  presentationReducer,
} from './presentationMachine';
import { isArmed, pressTwoStep } from './twoStepConfirm';

const keynote = parsePresentationSource(
  fs.readFileSync(
    path.resolve(process.cwd(), 'public/presentations/architecture-keynote.yaml'),
    'utf-8',
  ),
  'yaml',
).deck;

describe('ux-restart-guard', () => {
  it('needs a second press inside the window to confirm', () => {
    const first = pressTwoStep({ armedAtMs: null }, 1000);
    expect(first.confirmed).toBe(false);
    expect(isArmed(first.next, 2000)).toBe(true);
    const second = pressTwoStep(first.next, 2500);
    expect(second.confirmed).toBe(true);
    // Expired arm does not confirm
    const late = pressTwoStep(first.next, 1000 + 3001);
    expect(late.confirmed).toBe(false);
  });

  it('RESTORE_POSITION undoes a RESET to the exact slide and reveal', () => {
    let s = createInitialPresentationState(keynote, 0);
    for (let i = 0; i < 6; i += 1) s = presentationReducer(s, { type: 'NEXT', nowMs: i });
    const before = { slideIndex: s.slideIndex, revealIndex: s.revealIndex };
    expect(before.slideIndex + before.revealIndex).toBeGreaterThan(0);
    s = presentationReducer(s, { type: 'RESET', nowMs: 10 });
    expect(s.slideIndex).toBe(0);
    s = presentationReducer(s, { type: 'RESTORE_POSITION', ...before, nowMs: 11 });
    expect({ slideIndex: s.slideIndex, revealIndex: s.revealIndex }).toEqual(before);
  });
});
