import { createHash, randomUUID } from 'node:crypto';

const UUID_START = /^[0-9a-f]{8}-/i;

/**
 * Short, readable ID for a page-feedback item, e.g. "FB-7C21F0A3".
 * Derived from the stored UUID instead of saved or counted, so existing items get one too
 * and every server instance shows the same ID for the same item.
 */
export function feedbackRef(id) {
  const uuid = String(id);
  const hex = UUID_START.test(uuid)
    ? uuid.slice(0, 8)
    : createHash('sha256').update(uuid).digest('hex').slice(0, 8);
  return `FB-${hex.toUpperCase()}`;
}

export function withFeedbackRef(item) {
  return item && item.id ? { ...item, ref: feedbackRef(item.id) } : item;
}

/** Index of the item whose full UUID or FB- ID (any letter case) matches, or -1. */
export function findFeedbackIndex(items, idOrRef) {
  const wanted = String(idOrRef || '').trim();
  if (!wanted) return -1;
  const exact = items.findIndex((it) => it && it.id === wanted);
  if (exact !== -1) return exact;
  const ref = wanted.toUpperCase();
  return items.findIndex((it) => it && it.id && feedbackRef(it.id) === ref);
}

/** New UUID whose FB- ID no other item in the list uses. */
export function newFeedbackId(items, generate = randomUUID) {
  let id = generate();
  while (findFeedbackIndex(items, feedbackRef(id)) !== -1) id = generate();
  return id;
}
