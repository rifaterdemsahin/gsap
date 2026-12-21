import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parsePresentationSource } from './schemaLoader';
import {
  buildDeepLinkUrl,
  compactDeckParam,
  normalizeDeckUrl,
  parseDeepLinkParams,
  resolveRevealIndex,
  resolveSlideIndex,
} from './urlDeepLink';

const keynoteYaml = fs.readFileSync(
  path.resolve(process.cwd(), 'public/presentations/architecture-keynote.yaml'),
  'utf-8',
);

describe('URL Deep-Linking (deck, slide, step)', () => {
  it('parses deck, slide, and step (or reveal alias) from query string', () => {
    expect(parseDeepLinkParams('?deck=architecture-keynote.yaml&slide=9&step=3')).toEqual({
      deck: 'architecture-keynote.yaml',
      slide: '9',
      step: 3,
    });
    expect(parseDeepLinkParams('?deck=intro&slide=slide-06-closing&reveal=3')).toEqual({
      deck: 'intro',
      slide: 'slide-06-closing',
      step: 3,
    });
    expect(parseDeepLinkParams('')).toEqual({
      deck: undefined,
      slide: undefined,
      step: undefined,
    });
  });

  it('normalizes deck URLs from aliases, filenames, catalog IDs, and full URLs', () => {
    const catalog = [
      { id: 'intro-deck', code: 'INTRO', url: './presentations/architecture-keynote.yaml' },
      { id: 'session-02', code: '02', url: './presentations/session-02.yaml' },
    ];
    expect(normalizeDeckUrl('intro', catalog)).toBe('./presentations/architecture-keynote.yaml');
    expect(normalizeDeckUrl('intro-deck', catalog)).toBe('./presentations/architecture-keynote.yaml');
    expect(normalizeDeckUrl('architecture-keynote.yaml', catalog)).toBe(
      './presentations/architecture-keynote.yaml',
    );
    expect(normalizeDeckUrl('session-02', catalog)).toBe('./presentations/session-02.yaml');
    expect(normalizeDeckUrl('outro', catalog)).toBe('./presentations/outro-deck.yaml');
    expect(normalizeDeckUrl('/presentations/session-02.yaml', catalog)).toBe(
      '/presentations/session-02.yaml',
    );
    expect(normalizeDeckUrl('https://kineticdeck-gsap.fly.dev/presentations/session-02.yaml')).toBe(
      'https://kineticdeck-gsap.fly.dev/presentations/session-02.yaml',
    );
  });

  it('navigates directly to the screenshot slide: SLIDE 9/11 · STEP 3/7 ("1. Looking Into Screens")', () => {
    const { deck } = parsePresentationSource(keynoteYaml, 'yaml');
    expect(deck.slides.length).toBe(11);

    // By 1-based slide number
    const byNumber = resolveSlideIndex(deck, '9');
    expect(byNumber).toBe(8);

    // By slide ID
    const byId = resolveSlideIndex(deck, 'slide-06-closing');
    expect(byId).toBe(8);

    // By slide slug
    const bySlug = resolveSlideIndex(deck, 'evolution-of-it');
    expect(bySlug).toBe(8);

    const slide = deck.slides[byNumber];
    expect(slide.id).toBe('slide-06-closing');
    expect(slide.reveals.length).toBe(7);

    // STEP 3/7 -> revealIndex 2 -> evo-step-1 ("1. Looking Into Screens")
    const revealIndex = resolveRevealIndex(slide, 3);
    expect(revealIndex).toBe(2);
    const reveal = slide.reveals[revealIndex!];
    expect(reveal.targetIds).toContain('evo-step-1');

    const block = slide.blocks.find((b) => b.id === 'evo-step-1');
    expect(block?.type).toBe('callout');
    if (block?.type === 'callout') {
      expect(block.title).toContain('1. Looking Into Screens');
      expect(block.body).toContain('Humans manually clicked, typed & stared into monitors');
    }
  });

  it('clamps out-of-range slide and step numbers safely', () => {
    const { deck } = parsePresentationSource(keynoteYaml, 'yaml');
    expect(resolveSlideIndex(deck, '999')).toBe(deck.slides.length - 1);
    expect(resolveSlideIndex(deck, 'non-existent-slide')).toBe(0);
    expect(resolveRevealIndex(deck.slides[8], 99)).toBe(6);
    expect(resolveRevealIndex(deck.slides[8], 0)).toBe(0);
  });

  it('round-trips buildDeepLinkUrl cleanly while preserving unrelated params', () => {
    const built = buildDeepLinkUrl(
      'https://kineticdeck-gsap.fly.dev/?foo=bar',
      './presentations/architecture-keynote.yaml',
      'slide-06-closing',
      3,
    );
    expect(built).toBe(
      'https://kineticdeck-gsap.fly.dev/?foo=bar&deck=architecture-keynote.yaml&slide=slide-06-closing&step=3',
    );
    expect(compactDeckParam('./presentations/session-02.yaml')).toBe('session-02.yaml');
  });
});
