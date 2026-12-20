import {
  CATEGORY_LABELS,
  type UxImprovement,
  type UxImpact,
  type UxEffort,
} from './catalog';

export interface PromptOptions {
  /** Free-text notes from the person picking the items. */
  notes?: string;
  /** Include the AGENTS.md architectural guardrails (default true). */
  includeGuardrails?: boolean;
  /** Repo name shown in the prompt header. */
  repo?: string;
}

const IMPACT_RANK: Record<UxImpact, number> = { high: 0, medium: 1, low: 2 };
const EFFORT_RANK: Record<UxEffort, number> = { S: 0, M: 1, L: 2 };

export const GUARDRAILS: string[] = [
  'Slide copy, layout and reveals stay in YAML/JSON under public/presentations/ and must pass Zod validation (src/schema/presentationSchema.ts).',
  'All navigation, blackout and detours go through the FSM in src/engine/presentationMachine.ts.',
  'All GSAP timeline code stays in src/engine/gsapOrchestrator.ts, scoped with gsap.context() and reverted on unmount.',
  'Respect the slide cognitive budget in AGENTS.md section 5 (max 3 blocks, max 1–2 QR codes per beat, clicker-next for secondary content).',
  'Dev server runs on port 30417.',
];

/** Highest impact first, then quickest wins first, then original order. */
export function sortForImplementation(items: UxImprovement[]): UxImprovement[] {
  return items
    .map((item, index) => ({ item, index }))
    .sort(
      (a, b) =>
        IMPACT_RANK[a.item.impact] - IMPACT_RANK[b.item.impact] ||
        EFFORT_RANK[a.item.effort] - EFFORT_RANK[b.item.effort] ||
        a.index - b.index,
    )
    .map(({ item }) => item);
}

function formatEvidence(item: UxImprovement): string {
  return item.evidence
    .map((e) => {
      const loc = e.lines ? `${e.file}:${e.lines}` : e.file;
      return `   - \`${loc}\`${e.note ? ` — ${e.note}` : ''}`;
    })
    .join('\n');
}

function formatItem(item: UxImprovement, position: number): string {
  const criteria = item.acceptanceCriteria.map((c) => `   - [ ] ${c}`).join('\n');
  return [
    `### ${position}. ${item.title}  \`[${item.id}]\``,
    `**Category:** ${CATEGORY_LABELS[item.category]} · **Impact:** ${item.impact} · **Effort:** ${item.effort} · **Felt by:** ${item.audience}`,
    '',
    `**Problem.** ${item.problem}`,
    '',
    `**Proposed change.** ${item.proposal}`,
    '',
    '**Where to look:**',
    formatEvidence(item),
    '',
    '**Acceptance criteria:**',
    criteria,
  ].join('\n');
}

/**
 * Builds a copy-ready prompt for an AI coding agent that implements the
 * selected UX improvements. Returns an empty string when nothing is selected.
 */
export function buildImplementationPrompt(
  selected: UxImprovement[],
  options: PromptOptions = {},
): string {
  if (selected.length === 0) return '';
  const { notes, includeGuardrails = true, repo = 'rifaterdemsahin/gsap (KineticDeck)' } = options;
  const ordered = sortForImplementation(selected);

  const sections: string[] = [
    `# 🧭 Implement ${ordered.length} UX improvement${ordered.length === 1 ? '' : 's'} in ${repo}`,
    '',
    'You are working in the KineticDeck repository: a React 19 + TypeScript + GSAP presentation engine with a Node server (server/index.mjs). Implement the UX improvements below, in the order listed (highest impact and quickest wins first). Read AGENTS.md before you start.',
    '',
  ];

  if (includeGuardrails) {
    sections.push('## 🏗️ Guardrails (must hold for every change)', ...GUARDRAILS.map((g) => `- ${g}`), '');
  }

  const trimmedNotes = notes?.trim();
  if (trimmedNotes) {
    sections.push('## 📝 Notes from the presenter', trimmedNotes, '');
  }

  sections.push('## ✅ Improvements to implement', '');
  ordered.forEach((item, i) => {
    sections.push(formatItem(item, i + 1), '');
  });

  sections.push(
    '## 🧪 Definition of done',
    '- Add or update Vitest tests for every behaviour change (src/**/*.test.ts).',
    '- `npm test` and `npm run build` both pass.',
    '- Check each acceptance criterion in the running app at http://127.0.0.1:30417/ and tick it.',
    '- Commit one improvement per commit with an emoji-rich message that names its id (e.g. `ux-restart-guard`).',
    '- Finish with a short summary table: id · what changed · files touched · test added.',
  );

  return sections.join('\n');
}
