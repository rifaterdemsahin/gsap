import type { PresentationDeck } from '../schema/presentationSchema';

export type ReviewTag =
  | 'Too Wordy'
  | 'Pacing Rushed'
  | 'Pacing Slow'
  | 'Add Diagram'
  | 'Fix Copy'
  | 'Great Slide'
  | 'Improve Animation'
  | 'Add QR'
  | 'Clarify Concept'
  | 'Cut / Shorten'
  | 'Needs Speaker Note';

export const STANDARD_REVIEW_TAGS: ReviewTag[] = [
  'Too Wordy',
  'Pacing Rushed',
  'Pacing Slow',
  'Add Diagram',
  'Fix Copy',
  'Great Slide',
  'Improve Animation',
  'Add QR',
  'Clarify Concept',
  'Cut / Shorten',
  'Needs Speaker Note',
];

export interface SlideReview {
  deckId: string;
  deckTitle?: string;
  slideId: string;
  slideIndex: number;
  slideTitle: string;
  rating: number; // 0 = unrated, 1-5
  tags: ReviewTag[];
  notes: string;
  suggestedRemediation?: string;
  updatedAtIso: string;
}

export type ReviewStorageMap = Record<string, SlideReview>;

export const REVIEWS_STORAGE_KEY = 'kineticdeck_presentation_reviews_v1';

export function makeReviewKey(deckId: string, slideId: string): string {
  return `${deckId}::${slideId}`;
}

export function loadAllReviews(): ReviewStorageMap {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(REVIEWS_STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as ReviewStorageMap;
  } catch {
    return {};
  }
}

export function saveAllReviews(reviews: ReviewStorageMap): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(REVIEWS_STORAGE_KEY, JSON.stringify(reviews));
  } catch {
    // LocalStorage quota handling
  }
}

export function saveSlideReview(review: SlideReview): ReviewStorageMap {
  const all = loadAllReviews();
  const key = makeReviewKey(review.deckId, review.slideId);
  all[key] = {
    ...review,
    updatedAtIso: new Date().toISOString(),
  };
  saveAllReviews(all);
  return all;
}

export function clearDeckReviews(deckId: string): ReviewStorageMap {
  const all = loadAllReviews();
  const filtered: ReviewStorageMap = {};
  for (const [key, val] of Object.entries(all)) {
    if (val.deckId !== deckId) {
      filtered[key] = val;
    }
  }
  saveAllReviews(filtered);
  return filtered;
}

export function clearAllReviews(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(REVIEWS_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export function getDeckReviews(
  deckId: string,
  all: ReviewStorageMap,
): SlideReview[] {
  return Object.values(all)
    .filter((rev) => rev.deckId === deckId)
    .sort((a, b) => a.slideIndex - b.slideIndex);
}

/**
 * Formats aggregated deck reviews into a clean, markdown prompt designed
 * to be pasted straight into an AI chat (e.g. Antigravity) for immediate remediation.
 */
export function formatReviewsForAiAgent(
  deck: PresentationDeck,
  reviewsMap: ReviewStorageMap,
  deckSourcePath?: string,
): string {
  const deckReviews = getDeckReviews(deck.meta.id, reviewsMap);
  const reviewedMap = new Map(deckReviews.map((r) => [r.slideId, r]));

  const ratedReviews = deckReviews.filter((r) => r.rating > 0);
  const avgRating = ratedReviews.length
    ? (
        ratedReviews.reduce((acc, r) => acc + r.rating, 0) /
        ratedReviews.length
      ).toFixed(1)
    : 'N/A';

  const now = new Date().toISOString().replace('T', ' ').slice(0, 16);

  const lines: string[] = [
    `# 🎯 KineticDeck Presentation Review & Remediation Request`,
    ``,
    `**Deck:** ${deck.meta.title} (\`${deck.meta.id}\`)  `,
    `**Source File:** \`${deckSourcePath || `public/presentations/${deck.meta.id}.yaml`}\`  `,
    `**Review Date:** ${now} UTC  `,
    `**Reviewed Slides:** ${deckReviews.length} / ${deck.slides.length} slides  `,
    `**Average Rating:** ${avgRating} / 5.0 ⭐  `,
    ``,
    `---`,
    ``,
    `## 🤖 Instructions for AI Agent`,
    `The presenter rehearsed this presentation and recorded the slide-by-slide feedback below.`,
    `Please apply these requested adjustments to the presentation schema:`,
    `- Address copy edits, wordiness, and clarity issues.`,
    `- Update animations, transitions, or pacing where requested.`,
    `- Keep all YAML schemas compliant with Zod validation.`,
    ``,
    `---`,
    ``,
    `## 📋 Slide-by-Slide Review Ledger`,
    ``,
  ];

  deck.slides.forEach((slide, index) => {
    const rev = reviewedMap.get(slide.id);
    const slideNumber = index + 1;
    const stars = rev && rev.rating > 0 ? '⭐'.repeat(rev.rating) : 'Unrated';

    lines.push(`### Slide ${slideNumber}: ${slide.narrative.title}`);
    lines.push(`- **Slide ID:** \`${slide.id}\``);
    lines.push(`- **Layout:** \`${slide.layout}\` | **Accent:** \`${slide.accent}\``);
    lines.push(`- **Transition:** \`${slide.transition.preset}\` (${slide.transition.duration}s, \`${slide.transition.ease}\`)`);
    lines.push(`- **Rating:** ${stars}`);

    if (rev && rev.tags.length > 0) {
      lines.push(`- **Tags / Flags:** ${rev.tags.map((t) => `\`${t}\``).join(', ')}`);
    } else {
      lines.push(`- **Tags / Flags:** None`);
    }

    if (rev && rev.notes.trim()) {
      lines.push(`- **Presenter Notes & Critique:**`);
      lines.push(`  > ${rev.notes.trim().replace(/\n/g, '\n  > ')}`);
    } else {
      lines.push(`- **Presenter Notes & Critique:** *No specific critique recorded.*`);
    }

    if (rev && rev.suggestedRemediation?.trim()) {
      lines.push(`- **Suggested Fix:** ${rev.suggestedRemediation.trim()}`);
    }

    lines.push(``);
  });

  lines.push(`---`);
  lines.push(``);
  lines.push(`### 📦 Summary of Review Tags`);
  const tagCounts: Record<string, number> = {};
  for (const rev of deckReviews) {
    for (const tag of rev.tags) {
      tagCounts[tag] = (tagCounts[tag] || 0) + 1;
    }
  }

  if (Object.keys(tagCounts).length === 0) {
    lines.push(`*No tags selected.*`);
  } else {
    for (const [tag, count] of Object.entries(tagCounts).sort(
      (a, b) => b[1] - a[1],
    )) {
      lines.push(`- **${tag}:** ${count} slide(s)`);
    }
  }

  return lines.join('\n');
}
