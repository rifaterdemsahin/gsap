/**
 * 📊 Evals for the UX improvements picker.
 *
 * Run with `npm run eval`. Unlike unit tests these score the *quality* of the
 * output against the real repository:
 *  1. Grounding — every evidence path exists and every line hint is in range.
 *  2. Claim freshness — the slide-budget numbers quoted in the catalog still
 *     match the YAML decks.
 *  3. Prompt rubric — the full prompt (all items) is complete, faithful and
 *     within a size budget an agent can take in one go.
 *  4. Page freshness — public/ux-improvements.html was rebuilt from the
 *     current catalog.
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';
import { UX_IMPROVEMENTS } from './catalog';
import { buildImplementationPrompt, GUARDRAILS } from './promptBuilder';

const ROOT = path.resolve(__dirname, '../..');
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8');

describe('📊 Eval 1 · evidence grounding', () => {
  for (const item of UX_IMPROVEMENTS) {
    for (const ev of item.evidence) {
      it(`${item.id} → ${ev.file}${ev.lines ? `:${ev.lines}` : ''}`, () => {
        expect(fs.existsSync(path.join(ROOT, ev.file)), `missing ${ev.file}`).toBe(true);
        if (ev.lines) {
          const total = read(ev.file).split('\n').length;
          const last = Number(ev.lines.split('-').pop());
          expect(last, `${ev.file} has ${total} lines`).toBeLessThanOrEqual(total);
        }
      });
    }
  }

  it('code claims still hold', () => {
    const adapter = read('src/engine/clickerAdapter.ts');
    expect(adapter).toMatch(/Backspace: 'PREV'/);
    expect(adapter).not.toMatch(/\bHome:/);
    expect(read('src/App.tsx')).toContain('shortcut="Home / Reset"');
    expect(read('src/styles/app.css')).toContain('--text-muted: #64748b');
    const src = fs.readdirSync(path.join(ROOT, 'src'), { recursive: true }) as string[];
    const code = src
      .filter((f) => /\.(tsx?)$/.test(f) && !f.includes('uxImprovements'))
      .map((f) => read(path.join('src', f)))
      .join('\n');
    expect(code).not.toMatch(/componentDidCatch/);
    expect(code).not.toMatch(/wakeLock/);
  });
});

type Slide = { id: string; blocks?: unknown[] };
const blockCount = (deck: string, slideId: string) => {
  const d = yaml.load(read(`public/presentations/${deck}`)) as { slides: Slide[] };
  return d.slides.find((s) => s.id === slideId)?.blocks?.length;
};

describe('📊 Eval 2 · slide-budget claims match the decks', () => {
  it.each([
    ['architecture-keynote.yaml', 'slide-03-clicker-fsm', 9],
    ['architecture-keynote.yaml', 'slide-02-architecture', 7],
    ['architecture-keynote.yaml', 'slide-06-closing', 7],
    ['architecture-keynote.yaml', 'slide-02b-ikigai', 6],
    ['architecture-keynote.yaml', 'slide-04-dynamic-buffer', 5],
    ['session-02.yaml', 's02-signals', 10],
  ])('%s %s has %i blocks', (deck, slide, n) => {
    expect(blockCount(deck, slide)).toBe(n);
  });
});

describe('📊 Eval 3 · prompt rubric (all items selected)', () => {
  const prompt = buildImplementationPrompt(UX_IMPROVEMENTS, { notes: 'eval run' });
  const score: Record<string, boolean> = {
    'names every item id': UX_IMPROVEMENTS.every((i) => prompt.includes(`[${i.id}]`)),
    'cites every evidence file': UX_IMPROVEMENTS.every((i) => i.evidence.every((e) => prompt.includes(e.file))),
    'lists every acceptance criterion': UX_IMPROVEMENTS.every((i) => i.acceptanceCriteria.every((c) => prompt.includes(c))),
    'includes all guardrails': GUARDRAILS.every((g) => prompt.includes(g)),
    'has a definition of done with test + build': prompt.includes('npm test') && prompt.includes('npm run build'),
    'carries presenter notes': prompt.includes('eval run'),
    'numbered sequentially': UX_IMPROVEMENTS.every((_, n) => prompt.includes(`### ${n + 1}. `)),
    'fits a 40k-char budget': prompt.length < 40_000,
    'no unescaped template junk': !/undefined|\[object Object\]|NaN/.test(prompt),
  };

  it('scores 100% on the rubric', () => {
    const failed = Object.entries(score).filter(([, ok]) => !ok).map(([k]) => k);
    const pct = Math.round((100 * (Object.keys(score).length - failed.length)) / Object.keys(score).length);
    console.log(`🧭 Prompt rubric: ${pct}% (${Object.keys(score).length - failed.length}/${Object.keys(score).length})`);
    expect(failed).toEqual([]);
  });
});

describe('📊 Eval 4 · built page is fresh', () => {
  it('public/ux-improvements.html contains every catalog item (run npm run build:ux)', () => {
    const html = read('public/ux-improvements.html');
    expect(html).not.toContain('__UX_PICKER_BUNDLE__');
    for (const item of UX_IMPROVEMENTS) expect(html, item.id).toContain(item.id);
  });
});
