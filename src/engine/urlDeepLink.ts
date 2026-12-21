import type { PresentationDeck, SlideNode } from '../schema/presentationSchema';

export interface DeepLinkParams {
  deck?: string;
  slide?: string;
  step?: number;
}

export interface DeckCatalogRef {
  id: string;
  code?: string;
  url: string;
}

const KNOWN_DECK_ALIASES: Record<string, string> = {
  intro: './presentations/architecture-keynote.yaml',
  'intro-deck': './presentations/architecture-keynote.yaml',
  keynote: './presentations/architecture-keynote.yaml',
  'architecture-keynote': './presentations/architecture-keynote.yaml',
  outro: './presentations/outro-deck.yaml',
  'outro-deck': './presentations/outro-deck.yaml',
};

/**
 * Parse ?deck=...&slide=...&step=... (also accepts ?reveal= as alias for ?step=).
 */
export function parseDeepLinkParams(search: string): DeepLinkParams {
  const params = new URLSearchParams(search);
  const rawDeck = params.get('deck')?.trim();
  const rawSlide = params.get('slide')?.trim();
  const rawStep = (params.get('step') ?? params.get('reveal'))?.trim();

  let step: number | undefined;
  if (rawStep && /^\d+$/.test(rawStep)) {
    const parsed = Number.parseInt(rawStep, 10);
    if (Number.isFinite(parsed) && parsed >= 1) {
      step = parsed;
    }
  }

  return {
    deck: rawDeck || undefined,
    slide: rawSlide || undefined,
    step,
  };
}

/**
 * Normalize a ?deck= parameter into a fetchable deck URL.
 * Supports: full http(s) URLs, ./presentations/..., /presentations/...,
 * bare filenames (architecture-keynote.yaml), catalog IDs (session-02), and aliases (intro, outro).
 */
export function normalizeDeckUrl(
  rawDeck: string,
  catalog: DeckCatalogRef[] = [],
): string {
  const trimmed = rawDeck.trim();
  if (!trimmed) return './presentations/architecture-keynote.yaml';

  // Full URL or explicit relative/root path
  if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith('./') || trimmed.startsWith('/')) {
    return trimmed;
  }

  const lower = trimmed.toLowerCase();

  // Match against loaded decks.json catalog (by id, code, or filename)
  const fromCatalog = catalog.find(
    (entry) =>
      entry.id.toLowerCase() === lower ||
      (entry.code && entry.code.toLowerCase() === lower) ||
      entry.url.toLowerCase().endsWith(`/${lower}`),
  );
  if (fromCatalog) return fromCatalog.url;

  // Built-in aliases
  if (KNOWN_DECK_ALIASES[lower]) {
    return KNOWN_DECK_ALIASES[lower];
  }

  // session-02 -> ./presentations/session-02.yaml
  if (/^session-\d{1,2}$/i.test(trimmed)) {
    return `./presentations/${lower}.yaml`;
  }

  // Already has .yaml / .yml / .json extension
  if (/\.(ya?ml|json)$/i.test(trimmed)) {
    return trimmed.includes('/') ? `./${trimmed}` : `./presentations/${trimmed}`;
  }

  // Fallback: assume bare slug under ./presentations/
  return `./presentations/${trimmed}.yaml`;
}

/**
 * Resolve a ?slide= parameter against a deck.
 * Supports: 1-based slide number ("9"), slide.id ("slide-06-closing"), or slide.slug ("evolution-of-it").
 */
export function resolveSlideIndex(
  deck: PresentationDeck,
  slideParam?: string,
): number {
  if (!slideParam || deck.slides.length === 0) return 0;
  const trimmed = slideParam.trim();

  // Exact slide ID match
  const byId = deck.slides.findIndex((s) => s.id === trimmed);
  if (byId >= 0) return byId;

  // Exact slug match (case-insensitive)
  const lower = trimmed.toLowerCase();
  const bySlug = deck.slides.findIndex((s) => s.slug.toLowerCase() === lower);
  if (bySlug >= 0) return bySlug;

  // 1-based slide number
  if (/^\d+$/.test(trimmed)) {
    const num = Number.parseInt(trimmed, 10);
    if (Number.isFinite(num) && num >= 1) {
      return Math.min(num - 1, deck.slides.length - 1);
    }
  }

  return 0;
}

/**
 * Resolve a 1-based ?step= parameter into a 0-based revealIndex clamped to the slide.
 */
export function resolveRevealIndex(
  slide: SlideNode,
  stepParam?: number,
): number | undefined {
  if (typeof stepParam !== 'number' || !Number.isFinite(stepParam)) return undefined;
  if (slide.reveals.length === 0) return -1;
  return Math.max(0, Math.min(Math.floor(stepParam) - 1, slide.reveals.length - 1));
}

/**
 * Extract a short, clean deck identifier for sharing in URLs.
 */
export function compactDeckParam(deckUrl: string): string {
  const match = deckUrl.match(/(?:^|\/)presentations\/([^/?#]+)$/i);
  return match ? match[1] : deckUrl;
}

/**
 * Build a shareable deep-link URL preserving any unrelated existing query params.
 */
export function buildDeepLinkUrl(
  currentHref: string,
  deckUrl: string,
  slideIdOrNumber: string | number,
  step?: number,
): string {
  const url = new URL(currentHref);
  url.searchParams.set('deck', compactDeckParam(deckUrl));
  url.searchParams.set('slide', String(slideIdOrNumber));
  if (typeof step === 'number' && Number.isFinite(step) && step >= 1) {
    url.searchParams.set('step', String(Math.floor(step)));
  } else {
    url.searchParams.delete('step');
  }
  return url.toString();
}
