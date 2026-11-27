import type { SlideNode } from '../schema/presentationSchema';

export type AudienceQuestion = NonNullable<SlideNode['audienceQuestion']>;

export interface AudienceModeParams {
  deckUrl: string;
  slideId: string;
}

export interface AudienceAnswerDraft {
  name: string;
  answer: string;
}

export type NormalizedAudienceAnswer =
  | { ok: true; value: AudienceAnswerDraft }
  | { ok: false; error: string };

export const AUDIENCE_MODE = 'audience';
export const MAX_NAME_LENGTH = 80;

/**
 * Builds the shareable audience answer URL for a slide question.
 * Uses `?mode=audience` so the same bundle can render the audience page.
 */
export function buildAudienceAnswerUrl(options: {
  origin: string;
  pathname: string;
  deckUrl: string;
  slideId: string;
}): string {
  const url = new URL(options.pathname || '/', options.origin);
  url.searchParams.set('mode', AUDIENCE_MODE);
  url.searchParams.set('deck', options.deckUrl);
  url.searchParams.set('slide', options.slideId);
  return url.toString();
}

/**
 * Reads audience mode + question target from a query string.
 * Returns null when the page is running in presenter mode.
 */
export function readAudienceMode(search: string): AudienceModeParams | null {
  const params = new URLSearchParams(search);
  if (params.get('mode') !== AUDIENCE_MODE) return null;

  const deckUrl = params.get('deck')?.trim();
  const slideId = params.get('slide')?.trim();
  if (!deckUrl || !slideId) return null;

  return { deckUrl, slideId };
}

/**
 * Trims and validates a name + answer before sending to Azure Storage.
 */
export function normalizeAudienceAnswer(
  draft: AudienceAnswerDraft,
  maxLength = 600,
): NormalizedAudienceAnswer {
  const name = draft.name.replace(/\s+/g, ' ').trim();
  const answer = draft.answer.trim();

  if (!name) {
    return { ok: false, error: 'Please enter your name.' };
  }
  if (name.length > MAX_NAME_LENGTH) {
    return {
      ok: false,
      error: `Name must be ${MAX_NAME_LENGTH} characters or fewer.`,
    };
  }
  if (!answer) {
    return { ok: false, error: 'Please enter an answer.' };
  }
  if (answer.length > maxLength) {
    return {
      ok: false,
      error: `Answer must be ${maxLength} characters or fewer.`,
    };
  }

  return { ok: true, value: { name, answer } };
}
