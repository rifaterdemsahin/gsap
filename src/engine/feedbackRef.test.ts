import { describe, expect, it } from 'vitest';
// @ts-expect-error plain JS server module without type declarations
import { feedbackRef, findFeedbackIndex, newFeedbackId, withFeedbackRef } from '../../server/feedbackRef.mjs';

const A = '7c21f0a3-1111-4111-8111-111111111111';
const B = 'b45e9d10-2222-4222-8222-222222222222';
const items = [{ id: A, note: 'a' }, { id: B, note: 'b' }];

describe('🆔 page feedback IDs', () => {
  it('derives the same short ID from a stored UUID every time', () => {
    expect(feedbackRef(A)).toBe('FB-7C21F0A3');
    expect(withFeedbackRef(items[1])).toEqual({ id: B, note: 'b', ref: 'FB-B45E9D10' });
  });

  it('gives an item with a non-UUID id a valid ID too', () => {
    expect(feedbackRef('legacy-1')).toMatch(/^FB-[0-9A-F]{8}$/);
    expect(feedbackRef('legacy-1')).not.toBe(feedbackRef('legacy-2'));
  });

  it('finds an item by UUID or by short ID in any letter case', () => {
    expect(findFeedbackIndex(items, B)).toBe(1);
    expect(findFeedbackIndex(items, 'FB-B45E9D10')).toBe(1);
    expect(findFeedbackIndex(items, ' fb-7c21f0a3 ')).toBe(0);
    expect(findFeedbackIndex(items, 'FB-00000000')).toBe(-1);
    expect(findFeedbackIndex(items, '')).toBe(-1);
  });

  it('never hands out a short ID that is already in use', () => {
    const queue = ['7c21f0a3-9999-4999-8999-999999999999', 'deadbeef-3333-4333-8333-333333333333'];
    expect(newFeedbackId(items, () => queue.shift())).toBe('deadbeef-3333-4333-8333-333333333333');
  });
});
