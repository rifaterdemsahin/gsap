import { describe, expect, it } from 'vitest';
import {
  parsePresentationSource,
  serializePresentationDeck,
} from './schemaLoader';
import {
  createInitialPresentationState,
  getActiveRevealIndex,
  getActiveSlide,
  presentationReducer,
} from './presentationMachine';
import { DynamicShowBuffer } from './dynamicBuffer';
import { buildLocalContextualShow } from '../services/llmShowGenerator';
import {
  analyzeTranscriptAndGeneratePatch,
  parseTranscript,
  SAMPLE_DELIVERY_VTT,
} from './transcriptPacingEngine';
import {
  buildAudienceAnswerUrl,
  normalizeAudienceAnswer,
  readAudienceMode,
} from './audienceQuestion';
import { resolveClickerCommand } from './clickerAdapter';
import { GAME_URL, openGame } from './gameLink';
import {
  formatReviewsForAiAgent,
  getDeckReviews,
  makeReviewKey,
  type ReviewStorageMap,
  type SlideReview,
} from './reviewStore';
import fs from 'node:fs';
import path from 'node:path';

const keynoteYaml = fs.readFileSync(
  path.resolve(process.cwd(), 'public/presentations/architecture-keynote.yaml'),
  'utf-8',
);

const quickJson = fs.readFileSync(
  path.resolve(process.cwd(), 'public/presentations/quick-demo.json'),
  'utf-8',
);

describe('Schema Loader (YAML + JSON strict validation)', () => {
  it('parses and validates the external YAML keynote schema', () => {
    const result = parsePresentationSource(keynoteYaml, 'yaml');
    expect(result.format).toBe('yaml');
    expect(result.deck.slides.length).toBe(11);
    expect(result.deck.meta.id).toBe('kinetic-architecture-keynote');
  });

  it('adds an interactive-training slide with the answer-board QR after the closing visual', () => {
    const { deck } = parsePresentationSource(keynoteYaml, 'yaml');
    const slide = deck.slides[deck.slides.length - 1];
    expect(slide.id).toBe('slide-07-interactive');
    expect(slide.narrative.title).toContain('Build Your Bot');
    // ux-auto-dump-slides: hero on enter, the game invite QR board behind a clicker step.
    expect(slide.reveals[0].trigger).toBe('auto-after-enter');
    expect(slide.reveals.slice(1).every((reveal) => reveal.trigger === 'clicker-next')).toBe(
      true,
    );

    const callout = slide.blocks.find(
      (block) => block.id === 'interactive-board',
    );
    expect(callout?.type).toBe('callout');
    if (callout?.type === 'callout') {
      expect(callout.qrCode?.payload).toBe(GAME_URL);
      expect(callout.link?.url).toBe(callout.qrCode?.payload);
      expect(callout.link?.copyLabel).toBe('Copy link');
    }
  });

  it('opens the game in a new tab with G, and keeps S and , for settings', () => {
    expect(resolveClickerCommand('KeyG')).toBe('OPEN_GAME');
    expect(resolveClickerCommand('KeyS')).toBe('TOGGLE_SETTINGS');
    expect(resolveClickerCommand('Comma')).toBe('TOGGLE_SETTINGS');
    const calls: unknown[][] = [];
    openGame(((...args: unknown[]) => {
      calls.push(args);
      return null;
    }) as typeof window.open);
    expect(calls).toEqual([[GAME_URL, '_blank', 'noopener,noreferrer']]);
  });

  it('defaults hero.waveEmoji so 👋 headlines animate', () => {
    const { deck } = parsePresentationSource(keynoteYaml, 'yaml');
    const hero = deck.slides[0].blocks[0];
    expect(hero.type).toBe('hero');
    if (hero.type === 'hero') {
      expect(hero.waveEmoji).toBe(true);
    }
  });

  it('shows the opening callout on the welcome screen with a simplified start countdown', () => {
    const { deck } = parsePresentationSource(keynoteYaml, 'yaml');
    const opening = deck.slides[0];
    const callout = opening.blocks.find(
      (block) => block.id === 'opening-callout',
    );
    expect(callout?.type).toBe('callout');
    if (callout?.type === 'callout') {
      expect(callout.countdown?.seconds).toBe(300);
      expect(callout.countdown?.label.length).toBeGreaterThan(3);
    }
    // Presenter feedback: welcome, Wi-Fi QR and countdown share the first screen.
    expect(opening.reveals).toHaveLength(1);
    expect(opening.reveals[0].trigger).toBe('auto-after-enter');
    expect(opening.reveals[0].targetIds).toEqual(['hero-main', 'opening-callout']);
  });

  it('builds the delivery loop one step at a time, then adds the diagram below', () => {
    const { deck } = parsePresentationSource(keynoteYaml, 'yaml');
    const slide = deck.slides.find((s) => s.id === 'slide-06b-how-we-deliver')!;
    const build = slide.reveals.filter((r) => r.targetIds.includes('deliver-flow'));
    expect(build.map((r) => r.visibleItems)).toEqual([1, 2, 3, 4, 4]);
    expect(build.every((r) => r.trigger === 'clicker-next')).toBe(true);
    expect(build.filter((r) => r.targetIds.includes('deliver-loop-svg'))).toEqual([
      slide.reveals.at(-1),
    ]);
  });

  it('supports ken-burns reveals on image blocks', () => {
    const { deck } = parsePresentationSource(keynoteYaml, 'yaml');

    const introSlide = deck.slides.find((s) => s.id === 'slide-02-architecture')!;
    const introImage = introSlide.blocks.find(
      (block) => block.id === 'arch-image',
    );
    expect(introImage?.type).toBe('image');
    if (introImage?.type === 'image') {
      expect(introImage.align).toBe('center');
    }
    expect(
      introSlide.reveals.some(
        (reveal) =>
          reveal.preset === 'fade-in-out' ||
          reveal.preset === 'focus-dim-others',
      ),
    ).toBe(true);

    const skoolSlide = deck.slides.find((s) => s.id === 'slide-03-clicker-fsm')!;
    const image = skoolSlide.blocks.find((block) => block.type === 'image');
    expect(image?.id).toBe('fsm-image');
    if (image?.type === 'image') {
      expect(image.align).toBe('center');
    }
    expect(
      skoolSlide.reveals.some((reveal) => reveal.preset === 'ken-burns'),
    ).toBe(true);
  });

  it('parses and validates the external JSON deck schema', () => {
    const result = parsePresentationSource(quickJson, 'json');
    expect(result.format).toBe('json');
    expect(result.deck.slides.length).toBe(2);
  });

  it('rejects reveal triggers referencing non-existent block IDs', () => {
    const broken = keynoteYaml.replace('targetIds: ["hero-main", "opening-callout"]', 'targetIds: ["missing-block"]');
    expect(() => parsePresentationSource(broken, 'yaml')).toThrow(
      /referential integrity/i,
    );
  });

  it('validates all 12 series decks in decks.json (Intro, Sessions 01-10, Outro)', () => {
    const catalogRaw = fs.readFileSync(
      path.resolve(process.cwd(), 'public/presentations/decks.json'),
      'utf-8',
    );
    const catalog = JSON.parse(catalogRaw) as Array<{ id: string; url: string }>;
    expect(catalog.length).toBe(12);

    for (const entry of catalog) {
      const relPath = entry.url.replace(/^\.\//, 'public/');
      const raw = fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf-8');
      const result = parsePresentationSource(raw, 'yaml');
      expect(result.deck.slides.length).toBeGreaterThan(0);
    }
  });
});

describe('Audience Questions & Answer Links', () => {
  it('ties a ready audience question to every content slide', () => {
    const { deck } = parsePresentationSource(keynoteYaml, 'yaml');
    // The interactive-training slide reuses the closing slide's answer board.
    for (const slide of deck.slides.slice(0, 6)) {
      expect(slide.audienceQuestion?.prompt.length).toBeGreaterThan(10);
      expect(slide.audienceQuestion?.id.startsWith('q-')).toBe(true);
    }
  });

  it('builds and parses a shareable audience answer URL', () => {
    const url = buildAudienceAnswerUrl({
      origin: 'https://kineticdeck-gsap.fly.dev',
      pathname: '/',
      deckUrl: 'https://kineticdeck-gsap.fly.dev/presentations/architecture-keynote.yaml',
      slideId: 'slide-01-opening',
    });

    expect(url).toContain('mode=audience');
    const parsed = readAudienceMode(new URL(url).search);
    expect(parsed).toEqual({
      deckUrl:
        'https://kineticdeck-gsap.fly.dev/presentations/architecture-keynote.yaml',
      slideId: 'slide-01-opening',
    });
    expect(readAudienceMode('?mode=presenter')).toBeNull();
  });

  it('validates audience name and answer submissions', () => {
    expect(normalizeAudienceAnswer({ name: '  Ada  Lovelace ', answer: '  Yes!  ' }))
      .toEqual({ ok: true, value: { name: 'Ada Lovelace', answer: 'Yes!' } });
    expect(normalizeAudienceAnswer({ name: '   ', answer: 'Hi' }).ok).toBe(false);
    expect(normalizeAudienceAnswer({ name: 'Ada', answer: '   ' }).ok).toBe(false);
    expect(
      normalizeAudienceAnswer({ name: 'Ada', answer: 'x'.repeat(11) }, 10).ok,
    ).toBe(false);
  });
});

describe('Presentation Finite State Machine & Non-Destructive Detours', () => {
  it('advances progressive reveals, transitions slides, and cleanly returns from dynamic LLM detours', () => {
    const { deck } = parsePresentationSource(keynoteYaml, 'yaml');
    let state = createInitialPresentationState(deck, 1000);
    expect(state.slideIndex).toBe(0);
    expect(state.revealIndex).toBe(0);

    // One click reveals the next step of a multi-step slide
    const slideIndex = deck.slides.findIndex((s) => s.id === 'slide-02-architecture');
    state = presentationReducer(state, { type: 'GOTO_SLIDE', slideIndex, nowMs: 3000 });
    expect(state.revealIndex).toBe(0);
    state = presentationReducer(state, { type: 'NEXT', nowMs: 4000 });
    expect(state.slideIndex).toBe(slideIndex);
    expect(state.revealIndex).toBe(1);

    // Inject a dynamic LLM Show detour mid-presentation
    const showSlide = buildLocalContextualShow({
      question: {
        id: 'q-test-1',
        questionText: 'How do you guarantee 60fps latency under load?',
        askedBy: 'Staff Engineer',
        receivedAtIso: new Date().toISOString(),
        priority: 'high',
      },
      currentSlide: getActiveSlide(state),
      deck,
    });

    state = presentationReducer(state, {
      type: 'ENTER_DYNAMIC_SHOW',
      showSlide,
      nowMs: 8000,
    });

    expect(state.phase).toBe('DYNAMIC_SHOW_BUFFER');
    expect(getActiveSlide(state).id).toBe('dynamic-show-q-test-1');
    expect(state.returnCheckpoint).toEqual({ slideIndex, revealIndex: 1 });
    expect(getActiveRevealIndex(state)).toBe(0);

    // Advance inside dynamic show -> reveal 1
    state = presentationReducer(state, { type: 'NEXT', nowMs: 12000 });
    expect(state.phase).toBe('DYNAMIC_SHOW_BUFFER');
    expect(getActiveRevealIndex(state)).toBe(1);

    // Advance past final reveal of dynamic show -> restores exact main deck checkpoint!
    state = presentationReducer(state, { type: 'NEXT', nowMs: 16000 });
    expect(state.phase).toBe('PRESENTING');
    expect(state.slideIndex).toBe(slideIndex);
    expect(state.revealIndex).toBe(1);
    expect(state.returnCheckpoint).toBeNull();
  });
});

describe('Dynamic Show Buffer Queue', () => {
  it('enqueues priority questions and tracks status transitions', () => {
    const buffer = new DynamicShowBuffer(10);
    const q1 = buffer.enqueue('First question', 'Alice', 'normal');
    const q2 = buffer.enqueue('Urgent security question', 'Bob', 'high');

    expect(buffer.getItems()[0].question.id).toBe(q2.question.id);
    expect(buffer.getItems()[1].question.id).toBe(q1.question.id);

    buffer.updateStatus(q2.question.id, { status: 'ready' });
    expect(buffer.getReadyItems().length).toBe(1);
  });
});

describe('Post-Delivery Transcript Parsing & Bulk Pacing Patch', () => {
  it('parses WebVTT utterances and computes bulk pacing patches', () => {
    const utterances = parseTranscript(SAMPLE_DELIVERY_VTT);
    expect(utterances.length).toBe(7);
    expect(utterances[0].speaker).toBe('Speaker');

    const { deck } = parsePresentationSource(keynoteYaml, 'yaml');
    const report = analyzeTranscriptAndGeneratePatch(deck, SAMPLE_DELIVERY_VTT);

    expect(report.totalUtterances).toBe(7);
    expect(report.slideMetrics.length).toBe(11);
    expect(report.patchOperations.length).toBeGreaterThan(0);

    // Verify patched deck round-trips cleanly back to YAML
    const serializedYaml = serializePresentationDeck(report.updatedDeck, 'yaml');
    const reparsed = parsePresentationSource(serializedYaml, 'yaml');
    expect(reparsed.deck.slides.length).toBe(11);
  });
});

describe('Presentation Review & Bulk AI Feedback Ledger', () => {
  it('aggregates slide reviews and compiles structured prompt for AI agent', () => {
    const { deck } = parsePresentationSource(keynoteYaml, 'yaml');
    const slide1 = deck.slides[0];
    const slide2 = deck.slides[1];

    const reviews: ReviewStorageMap = {};

    const rev1: SlideReview = {
      deckId: deck.meta.id,
      deckTitle: deck.meta.title,
      slideId: slide1.id,
      slideIndex: 0,
      slideTitle: slide1.narrative.title,
      rating: 4,
      tags: ['Great Slide'],
      notes: 'Strong opening hook and clear countdown.',
      updatedAtIso: new Date().toISOString(),
    };

    const rev2: SlideReview = {
      deckId: deck.meta.id,
      deckTitle: deck.meta.title,
      slideId: slide2.id,
      slideIndex: 1,
      slideTitle: slide2.narrative.title,
      rating: 2,
      tags: ['Too Wordy', 'Add Diagram'],
      notes: 'Replace bullet list with an architecture diagram node flow.',
      suggestedRemediation: 'Switch block to architecture-flow with 3 nodes',
      updatedAtIso: new Date().toISOString(),
    };

    reviews[makeReviewKey(deck.meta.id, slide1.id)] = rev1;
    reviews[makeReviewKey(deck.meta.id, slide2.id)] = rev2;

    const deckReviews = getDeckReviews(deck.meta.id, reviews);
    expect(deckReviews.length).toBe(2);
    expect(deckReviews[0].slideId).toBe(slide1.id);
    expect(deckReviews[1].slideId).toBe(slide2.id);

    const aiPrompt = formatReviewsForAiAgent(deck, reviews, 'public/presentations/architecture-keynote.yaml');

    expect(aiPrompt).toContain('# 🎯 KineticDeck Presentation Review & Remediation Request');
    expect(aiPrompt).toContain(deck.meta.title);
    expect(aiPrompt).toContain('public/presentations/architecture-keynote.yaml');
    expect(aiPrompt).toContain(slide1.id);
    expect(aiPrompt).toContain('⭐⭐⭐⭐');
    expect(aiPrompt).toContain('Strong opening hook and clear countdown.');
    expect(aiPrompt).toContain('Too Wordy');
    expect(aiPrompt).toContain('Add Diagram');
    expect(aiPrompt).toContain('Switch block to architecture-flow with 3 nodes');
    expect(aiPrompt).toContain('**Average Rating:** 3.0 / 5.0 ⭐');
  });
});

