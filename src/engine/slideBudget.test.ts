import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { parsePresentationSource } from './schemaLoader';
import {
  MAX_VISIBLE_BLOCKS,
  MAX_VISIBLE_QR_CODES,
  maxVisibleBlocks,
  maxVisibleQrCodes,
} from './slideBudget';

interface CatalogEntry {
  id: string;
  url: string;
}

const root = process.cwd();
const catalog = JSON.parse(
  fs.readFileSync(path.resolve(root, 'public/presentations/decks.json'), 'utf-8'),
) as CatalogEntry[];

const decks = catalog.map((entry) => {
  const file = path.resolve(root, entry.url.replace(/^\.\//, 'public/'));
  const raw = fs.readFileSync(file, 'utf-8');
  return {
    entry,
    deck: parsePresentationSource(raw, file.endsWith('.json') ? 'json' : 'yaml').deck,
  };
});

describe('ux-slide-block-budget: every deck in decks.json', () => {
  for (const { entry, deck } of decks) {
    it(`${entry.id}: no beat shows more than ${MAX_VISIBLE_BLOCKS} blocks`, () => {
      const over = deck.slides
        .map((s) => ({ id: s.id, max: maxVisibleBlocks(s) }))
        .filter((s) => s.max > MAX_VISIBLE_BLOCKS);
      expect(over).toEqual([]);
    });
  }
});

describe('ux-outro-qr-overload: QR focal-point budget', () => {
  for (const { entry, deck } of decks) {
    it(`${entry.id}: no beat shows more than ${MAX_VISIBLE_QR_CODES} QR codes`, () => {
      const over = deck.slides
        .map((s) => ({ id: s.id, max: maxVisibleQrCodes(s) }))
        .filter((s) => s.max > MAX_VISIBLE_QR_CODES);
      expect(over).toEqual([]);
    });
  }
});
