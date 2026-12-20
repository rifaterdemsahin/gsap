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
    const picked = [byId('ux-restart-guard'), byId('ux-backspace-prev')];
    const prompt = buildImplementationPrompt(picked);
    expect(prompt).toContain('Implement 2 UX improvements');
    for (const item of picked) {
      expect(prompt).toContain(item.id);
      expect(prompt).toContain(item.title);
      for (const c of item.acceptanceCriteria) expect(prompt).toContain(c);
    }
    expect(prompt).toContain('`src/App.tsx:1001-1012`');
    expect(prompt).not.toContain('ux-error-boundary');
  });

  it('uses the singular for one item', () => {
    expect(buildImplementationPrompt([byId('ux-backspace-prev')])).toContain('Implement 1 UX improvement in');
  });

  it('orders high impact and small effort first', () => {
    const ordered = sortForImplementation([
      byId('ux-hud-density'), // low, M
      byId('ux-error-boundary'), // high, M
      byId('ux-restart-guard'), // high, S
    ]).map((i) => i.id);
    expect(ordered).toEqual(['ux-restart-guard', 'ux-error-boundary', 'ux-hud-density']);
  });

  it('toggles guardrails and includes trimmed notes', () => {
    const item = [byId('ux-focus-visible')];
    expect(buildImplementationPrompt(item)).toContain(GUARDRAILS[0]);
    const noGuard = buildImplementationPrompt(item, { includeGuardrails: false, notes: '  ship Sunday  ' });
    expect(noGuard).not.toContain(GUARDRAILS[0]);
    expect(noGuard).toContain('## 📝 Notes from the presenter\nship Sunday\n');
  });

  it('omits the notes section for blank notes', () => {
    expect(buildImplementationPrompt([byId('ux-focus-visible')], { notes: '   ' })).not.toContain('Notes from');
  });
});

describe('🔗 parseSelectionHash', () => {
  const ids = UX_IMPROVEMENTS.map((i) => i.id);
  it('returns null without a sel param', () => {
    expect(parseSelectionHash('', ids)).toBeNull();
  });
  it('keeps only known ids', () => {
    expect(parseSelectionHash('#sel=ux-restart-guard,bogus,ux-focus-visible', ids)).toEqual([
      'ux-restart-guard',
      'ux-focus-visible',
    ]);
  });
});
