import { describe, it, expect } from 'vitest';
import { UX_IMPROVEMENTS, CATEGORY_LABELS } from './catalog';
import { buildImplementationPrompt, sortForImplementation, GUARDRAILS } from './promptBuilder';
import { parseSelectionHash } from './page';

const byId = (id: string) => UX_IMPROVEMENTS.find((i) => i.id === id)!;

describe('🧭 UX improvement catalog', () => {
  it('has unique, kebab-case ux- ids', () => {
    const ids = UX_IMPROVEMENTS.map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^ux-[a-z0-9-]+$/);
  });

  it('gives every item evidence, acceptance criteria and a known category', () => {
    for (const item of UX_IMPROVEMENTS) {
      expect(item.evidence.length, item.id).toBeGreaterThan(0);
      expect(item.acceptanceCriteria.length, item.id).toBeGreaterThan(0);
      expect(CATEGORY_LABELS[item.category], item.id).toBeDefined();
      expect(item.problem.length, item.id).toBeGreaterThan(40);
    }
  });
});

describe('📝 buildImplementationPrompt', () => {
  it('returns an empty string when nothing is selected', () => {
    expect(buildImplementationPrompt([])).toBe('');
  });

  it('includes only the selected items, with evidence and criteria', () => {
    const picked = [byId('ux-media-delete-guard'), byId('ux-live-document-title')];
    const prompt = buildImplementationPrompt(picked);
    expect(prompt).toContain('Implement 2 UX improvements');
    for (const item of picked) {
      expect(prompt).toContain(item.id);
      expect(prompt).toContain(item.title);
      for (const c of item.acceptanceCriteria) expect(prompt).toContain(c);
    }
    expect(prompt).toContain('`src/components/MediaLibraryDrawer.tsx:237-248`');
    expect(prompt).not.toContain('ux-ask-ai-cancel');
  });

  it('uses the singular for one item', () => {
    expect(buildImplementationPrompt([byId('ux-live-document-title')])).toContain('Implement 1 UX improvement in');
  });

  it('orders high impact and small effort first', () => {
    const ordered = sortForImplementation([
      byId('ux-live-document-title'), // low, S
      byId('ux-ask-ai-cancel'), // medium, S
      byId('ux-media-delete-guard'), // high, S
    ]).map((i) => i.id);
    expect(ordered).toEqual(['ux-media-delete-guard', 'ux-ask-ai-cancel', 'ux-live-document-title']);
  });

  it('toggles guardrails and includes trimmed notes', () => {
    const item = [byId('ux-static-toasts-live')];
    expect(buildImplementationPrompt(item)).toContain(GUARDRAILS[0]);
    const noGuard = buildImplementationPrompt(item, { includeGuardrails: false, notes: '  ship Sunday  ' });
    expect(noGuard).not.toContain(GUARDRAILS[0]);
    expect(noGuard).toContain('## 📝 Notes from the presenter\nship Sunday\n');
  });

  it('omits the notes section for blank notes', () => {
    expect(buildImplementationPrompt([byId('ux-static-toasts-live')], { notes: '   ' })).not.toContain('Notes from');
  });
});

describe('🔗 parseSelectionHash', () => {
  const ids = UX_IMPROVEMENTS.map((i) => i.id);
  it('returns null without a sel param', () => {
    expect(parseSelectionHash('', ids)).toBeNull();
  });
  it('keeps only known ids', () => {
    expect(parseSelectionHash('#sel=ux-media-delete-guard,bogus,ux-static-toasts-live', ids)).toEqual([
      'ux-media-delete-guard',
      'ux-static-toasts-live',
    ]);
  });
});
