/**
 * 📊 Evals for the UX improvements picker.
 *
 * Run with `npm run eval`. Unlike unit tests these score the *quality* of the
 * output against the real repository:
 *  1. Grounding — every evidence path exists and every line hint is in range.
 *  2. Claim freshness — each finding is still an open problem in the code
 *     (a failing check means it shipped and should leave the catalog).
 *  3. Prompt rubric — the full prompt (all items) is complete, faithful and
 *     within a size budget an agent can take in one go.
 *  4. Page freshness — public/ux-improvements.html was rebuilt from the
 *     current catalog.
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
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
});

/** Source text with comments stripped. */
const code = (f: string) =>
  read(f)
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*$/gm, '');

/**
 * Each check proves a finding is still open. When one fails, that improvement
 * has shipped: remove it from catalog.ts and run `npm run build:ux`.
 */
const STILL_OPEN: Record<string, () => boolean> = {
  'ux-media-delete-guard': () => !/useTwoStepConfirm/.test(code('src/components/MediaLibraryDrawer.tsx')),
  'ux-static-pages-native-dialogs': () => /\b(confirm|prompt)\(/.test(read('public/gallery.html')),
  'ux-drawer-close-labels': () => {
    const s = code('src/components/SettingsDrawer.tsx');
    const i = s.indexOf('<X size');
    return i > 0 && !/aria-label|title=/.test(s.slice(s.lastIndexOf('<button', i), i));
  },
  'ux-form-label-association': () => !/htmlFor/.test(code('src/components/SendEmailDrawer.tsx')),
  'ux-email-send-preview': () => /includes\('@'\)/.test(code('src/components/SendEmailDrawer.tsx')),
  'ux-ask-ai-cancel': () => !/AbortController/.test(code('src/components/DynamicBufferDrawer.tsx')),
  'ux-image-load-fallback': () => !/onError/.test(code('src/components/SlideStage.tsx')),
  'ux-gallery-keyboard-dropzone': () => !/dz\.addEventListener\('keydown'/.test(read('public/gallery.html')),
  'ux-static-toasts-live': () => read('public/feedback.html').includes('<div class="toast" id="toast"></div>'),
  'ux-live-document-title': () => {
    const files = (fs.readdirSync(path.join(ROOT, 'src'), { recursive: true }) as string[]).filter((f) =>
      /\.tsx?$/.test(f),
    );
    return !files.some((f) => /document\.title\s*=/.test(code(path.join('src', f))));
  },
};

describe('📊 Eval 2 · every finding is still open', () => {
  it('every catalog item has a freshness check', () => {
    expect(Object.keys(STILL_OPEN).sort()).toEqual(UX_IMPROVEMENTS.map((i) => i.id).sort());
  });

  it.each(Object.keys(STILL_OPEN))('%s is still an open problem in the code', (id) => {
    expect(STILL_OPEN[id](), `${id} looks fixed: remove it from catalog.ts`).toBe(true);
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
