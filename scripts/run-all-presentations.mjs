#!/usr/bin/env node
// 🧪 Run every presentation end to end and report front-end and back-end errors.
//
// Usage:
//   npm run test:decks                 # builds, starts the server on :30418, runs all decks
//   npm run test:decks -- --no-build   # reuse the existing dist/
//   npm run test:decks -- --deck session-02   # one deck by id
//   BASE_URL=http://127.0.0.1:30417 npm run test:decks -- --no-server   # against a running server
//
// What it checks:
//   • Backend: every API route answers with JSON and no 5xx (503 "not configured" is allowed),
//     plus every page route and every deck file listed in decks.json.
//   • Frontend: each deck loads without the load-error callout, then the runner presses
//     ArrowRight through every reveal of every slide, then ArrowLeft back to the start.
//     It records page errors, console errors/warnings, failed requests and HTTP >= 400
//     responses, and checks that the HUD reaches the last slide.
//
// Exit code 0 = clean, 1 = errors found. A JSON report is written to test-results/decks-report.json.

import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import yaml from 'js-yaml';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const option = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};

const PORT = Number(process.env.TEST_PORT || 30418);
const BASE_URL = process.env.BASE_URL || `http://127.0.0.1:${PORT}`;
const ONLY_DECK = option('--deck');
const MAX_STEPS_PER_DECK = 400;
const PARALLEL_DECKS = Math.max(1, Number(process.env.PARALLEL_DECKS) || 4);

// Hosts the test machine may not reach (CDNs, Azure, Gemini, Fly). Failures there are
// reported as warnings, not errors, because they depend on the network, not on the code.
const EXTERNAL_OK = (url) => !url.startsWith(BASE_URL);

// Console noise that is expected when Azure / Gemini / SMTP are not configured locally.
const EXPECTED_CONSOLE = [
  /status of 503/i, // "not configured" answers from /api/*
];

const report = { baseUrl: BASE_URL, startedAt: new Date().toISOString(), backend: [], decks: [] };
let errorCount = 0;

function log(...parts) {
  console.log(...parts);
}

async function waitForServer(url, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${url}/api/health`);
      if (res.ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Server at ${url} did not answer /api/health within ${timeoutMs}ms`);
}

// ─── Backend checks ───────────────────────────────────────────────────────────
async function checkBackend(decks) {
  const checks = [
    { method: 'GET', path: '/api/health', json: true },
    { method: 'GET', path: '/api/slide-order?deckId=intro-deck', json: true },
    { method: 'GET', path: '/api/page-feedback', json: true },
    { method: 'GET', path: '/api/answers?deckId=intro-deck&slideId=s1', json: true },
    { method: 'GET', path: '/api/media', json: true },
    { method: 'POST', path: '/api/ask', json: true, body: { question: 'What is an agent?', slideTitle: 'Test', deckTitle: 'Test' } },
    { method: 'POST', path: '/api/answers', json: true, body: {} }, // invalid body → must be 4xx, not 5xx
    { method: 'POST', path: '/api/page-feedback', json: true, body: {} },
    { method: 'POST', path: '/api/slide-order', json: true, body: {} },
    { method: 'POST', path: '/api/send-email', json: true, body: {} },
    { method: 'GET', path: '/', html: true },
    { method: 'GET', path: '/feedback', html: true },
    { method: 'GET', path: '/gallery', html: true },
    { method: 'GET', path: '/presentations/decks.json', json: true },
    ...decks.map((d) => ({ method: 'GET', path: d.url.replace(/^\.\//, '/'), text: true })),
  ];

  for (const c of checks) {
    const entry = { ...c, body: undefined, problems: [] };
    try {
      const res = await fetch(`${BASE_URL}${c.path}`, {
        method: c.method,
        headers: c.body ? { 'content-type': 'application/json' } : undefined,
        body: c.body ? JSON.stringify(c.body) : undefined,
      });
      entry.status = res.status;
      const text = await res.text();
      const notConfigured = res.status === 503 && /not configured/i.test(text);
      if (res.status >= 500 && !notConfigured) entry.problems.push(`HTTP ${res.status}: ${text.slice(0, 200)}`);
      if (c.method === 'GET' && res.status >= 400 && !notConfigured) entry.problems.push(`HTTP ${res.status}`);
      if (c.json) {
        try {
          JSON.parse(text);
        } catch {
          entry.problems.push(`Response is not JSON: ${text.slice(0, 120)}`);
        }
      }
      if (c.html && !/<html/i.test(text)) entry.problems.push('Response is not HTML');
      if (notConfigured) entry.note = 'not configured (allowed)';
    } catch (err) {
      entry.problems.push(`Request failed: ${err.message}`);
    }
    errorCount += entry.problems.length;
    report.backend.push(entry);
    log(`${entry.problems.length ? '❌' : '✅'} ${c.method} ${c.path} → ${entry.status ?? '—'}${entry.note ? ` (${entry.note})` : ''}`);
    for (const p of entry.problems) log(`     ${p}`);
  }
}

// ─── Frontend checks ──────────────────────────────────────────────────────────
async function readHud(page) {
  const text = await page
    .locator('button.badge', { hasText: /SLIDE \d+\/\d+/ })
    .first()
    .textContent({ timeout: 2000 })
    .catch(() => null);
  const m = text && text.match(/SLIDE (\d+)\/(\d+) · STEP (\d+)\/(\d+)/);
  return m ? { slide: +m[1], total: +m[2], step: +m[3], steps: +m[4] } : null;
}

// Which reveal targets must be visible at a given step. Mirrors gsapOrchestrator:
// "sequential" slides (center-stage or focus/slide-in/fade-in-out presets) show only the
// active step; every other slide keeps all earlier reveals on screen.
function expectedVisible(slide, step) {
  if (!slide || step <= 0) return [];
  const sequential =
    slide.layout === 'center-stage' ||
    slide.reveals.some((r) => ['focus-dim-others', 'slide-in-right', 'fade-in-out'].includes(r.preset));
  const active = slide.reveals.slice(0, step);
  return [...new Set((sequential ? active.slice(-1) : active).flatMap((r) => r.targetIds || []))];
}

// Reports expected blocks that are not visible (opacity 0 / visibility hidden / display none).
async function hiddenBlocks(page, ids) {
  return page.evaluate((ids) => {
    const root = document.querySelector('.slide-container');
    if (!root) return { hidden: ['<no .slide-container>'], visible: 0 };
    const hidden = [];
    for (const id of ids) {
      const el = root.querySelector(`.block-wrapper[data-block-id="${CSS.escape(id)}"]`) ||
        root.querySelector(`[data-block-id="${CSS.escape(id)}"]`);
      if (!el) continue; // nested / conditional block — schema tests cover references
      if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) hidden.push(id);
    }
    const visible = [...root.querySelectorAll('[data-block-id], .slide-header')].filter((el) =>
      el.checkVisibility({ opacityProperty: true, visibilityProperty: true }),
    ).length;
    return { hidden, visible };
  }, ids);
}

function loadDeckFile(url) {
  const file = path.join(ROOT, 'public', url.replace(/^\.\//, ''));
  const raw = fs.readFileSync(file, 'utf-8');
  return file.endsWith('.json') ? JSON.parse(raw) : yaml.load(raw);
}

async function runDeck(browser, deck) {
  const result = { id: deck.id, url: deck.url, errors: [], warnings: [], slidesVisited: 0, totalSlides: null };
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addInitScript((deckUrl) => {
    if (!sessionStorage.getItem('__deck_test_seeded')) {
      localStorage.clear();
      localStorage.setItem('kineticdeck_last_position_v1', JSON.stringify({ deckUrl, slideIndex: 0 }));
      sessionStorage.setItem('__deck_test_seeded', '1');
    }
  }, deck.url);
  const page = await context.newPage();
  let slideLabel = 'load';

  page.on('pageerror', (err) => result.errors.push(`[${slideLabel}] page error: ${err.message}`));
  page.on('console', (msg) => {
    const type = msg.type();
    if (type !== 'error' && type !== 'warning') return;
    const text = msg.text();
    if (EXPECTED_CONSOLE.some((re) => re.test(text))) return;
    const loc = msg.location()?.url || '';
    if (loc && EXTERNAL_OK(loc) && type === 'error' && /Failed to load resource/.test(text)) {
      result.warnings.push(`[${slideLabel}] external resource failed: ${loc}`);
      return;
    }
    (type === 'error' ? result.errors : result.warnings).push(`[${slideLabel}] console.${type}: ${text}${loc ? ` (${loc})` : ''}`);
  });
  page.on('requestfailed', (req) => {
    const msg = `[${slideLabel}] request failed: ${req.method()} ${req.url()} (${req.failure()?.errorText})`;
    if (EXTERNAL_OK(req.url()) || /ERR_ABORTED/.test(req.failure()?.errorText || '')) result.warnings.push(msg);
    else result.errors.push(msg);
  });
  page.on('response', (res) => {
    const url = res.url();
    if (res.status() < 400 || EXTERNAL_OK(url)) return;
    if (res.status() === 503) return; // "not configured" — checked by backend pass
    result.errors.push(`[${slideLabel}] HTTP ${res.status()} ${res.request().method()} ${url}`);
  });

  try {
    await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle', timeout: 30000 });
    const loadError = page.locator('text=/Could not load|failed to load|Deck failed/i').first();
    if (await loadError.isVisible().catch(() => false)) {
      result.errors.push(`[load] deck load error shown: ${(await page.locator('.callout-body').first().textContent())?.trim()}`);
      return result;
    }
    let hud = await readHud(page);
    if (!hud) {
      result.errors.push('[load] HUD slide counter not found — the deck did not render');
      return result;
    }
    result.totalSlides = hud.total;
    const deckData = loadDeckFile(deck.url);
    const checkStep = async (h) => {
      await page.waitForTimeout(700); // let entrance tweens finish
      const ids = expectedVisible(deckData.slides?.[h.slide - 1], h.step);
      const { hidden, visible } = await hiddenBlocks(page, ids);
      const where = `[slide ${h.slide}/${h.total} step ${h.step}/${h.steps}]`;
      if (hidden.length) result.errors.push(`${where} revealed blocks are not visible: ${hidden.join(', ')}`);
      else if (visible === 0) result.errors.push(`${where} slide is blank`);
    };
    await checkStep(hud);
    const seen = new Set([hud.slide]);
    await page.locator('body').click({ position: { x: 5, y: 5 } }).catch(() => {});

    // Forward through every reveal of every slide.
    let steps = 0;
    let stuck = 0;
    while (steps < MAX_STEPS_PER_DECK) {
      const before = hud;
      if (before.slide === before.total && before.step >= before.steps) break;
      slideLabel = `slide ${before.slide}/${before.total} step ${before.step}`;
      await page.keyboard.press('ArrowRight');
      await page.waitForTimeout(350);
      hud = (await readHud(page)) || before;
      steps += 1;
      if (hud.slide === before.slide && hud.step === before.step) {
        stuck += 1;
        if (stuck >= 4) {
          result.errors.push(`[${slideLabel}] navigation stuck: ArrowRight does not advance`);
          break;
        }
      } else stuck = 0;
      seen.add(hud.slide);
      await checkStep(hud);
    }
    result.slidesVisited = seen.size;
    if (seen.size < hud.total) result.errors.push(`Visited ${seen.size}/${hud.total} slides`);

    // Back to the start, to exercise reverse reveals.
    slideLabel = 'reverse';
    for (let i = 0; i < steps + 2; i += 1) {
      await page.keyboard.press('ArrowLeft');
      await page.waitForTimeout(120);
    }
    hud = (await readHud(page)) || hud;
    if (hud.slide !== 1) result.errors.push(`[reverse] ended on slide ${hud.slide}, expected 1`);

    // Blank-slide check: after going back, slide 1 must still show some visible content.
    await checkStep(hud);
  } catch (err) {
    result.errors.push(`[${slideLabel}] runner error: ${err.message}`);
  } finally {
    await context.close();
  }
  return result;
}

// Prefer Playwright's pinned Chromium; fall back to the installed Google Chrome.
async function launchBrowser() {
  try {
    return await chromium.launch();
  } catch (err) {
    if (!/Executable doesn't exist/.test(err.message)) throw err;
    log("ℹ️  Playwright's Chromium is not installed, using Google Chrome");
    return chromium.launch({ channel: 'chrome' });
  }
}

async function runExtraPages(browser) {
  const pages = ['/feedback', '/gallery', '/?mode=audience&deck=./presentations/session-01.yaml&slide=s1'];
  for (const p of pages) {
    const result = { id: `page ${p}`, url: p, errors: [], warnings: [] };
    const context = await browser.newContext();
    const page = await context.newPage();
    page.on('pageerror', (err) => result.errors.push(`page error: ${err.message}`));
    page.on('console', (msg) => {
      if (msg.type() !== 'error') return;
      const text = msg.text();
      if (EXPECTED_CONSOLE.some((re) => re.test(text))) return;
      const loc = msg.location()?.url || '';
      if (loc && EXTERNAL_OK(loc)) result.warnings.push(`external: ${text}`);
      else result.errors.push(`console.error: ${text}${loc ? ` (${loc})` : ''}`);
    });
    page.on('response', (res) => {
      if (res.status() >= 400 && res.status() !== 503 && !EXTERNAL_OK(res.url()))
        result.errors.push(`HTTP ${res.status()} ${res.url()}`);
    });
    try {
      await page.goto(`${BASE_URL}${p}`, { waitUntil: 'networkidle', timeout: 30000 });
      await page.waitForTimeout(800);
    } catch (err) {
      result.errors.push(`runner error: ${err.message}`);
    }
    await context.close();
    report.decks.push(result);
    errorCount += result.errors.length;
    log(`${result.errors.length ? '❌' : '✅'} ${result.id} — ${result.errors.length} errors, ${result.warnings.length} warnings`);
    for (const e of result.errors) log(`     ${e}`);
  }
}

// ─── Main ─────────────────────────────────────────────────────────────────────
async function main() {
  let server;
  if (!flag('--no-server')) {
    if (!flag('--no-build')) {
      log('🏗️  Building (npm run build)…');
      execSync('npm run build', { cwd: ROOT, stdio: 'inherit' });
    }
    const busy = await fetch(`${BASE_URL}/api/health`).then(() => true, () => false);
    if (busy) {
      console.error(`❌ Port ${PORT} is already in use. Stop that server, set TEST_PORT, or pass --no-server.`);
      process.exit(1);
    }
    log(`🚀 Starting server on ${BASE_URL}`);
    server = spawn(process.execPath, ['server/index.mjs'], {
      cwd: ROOT,
      env: { ...process.env, PORT: String(PORT) },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    report.serverLog = '';
    server.stdout.on('data', (d) => (report.serverLog += d));
    server.stderr.on('data', (d) => (report.serverLog += d));
  }

  try {
    await waitForServer(BASE_URL);
    const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/presentations/decks.json'), 'utf-8'));
    const extra = fs.existsSync(path.join(ROOT, 'public/presentations/quick-demo.json'))
      ? [{ id: 'quick-demo', url: './presentations/quick-demo.json' }]
      : [];
    let decks = [...catalog, ...extra];
    if (ONLY_DECK) decks = decks.filter((d) => d.id === ONLY_DECK);

    log('\n🔌 Backend checks');
    await checkBackend(decks);

    log('\n🖥️  Frontend checks');
    const browser = await launchBrowser();
    // Each deck has its own browser context, so decks can run side by side.
    const queue = [...decks];
    const runNext = async () => {
      const deck = queue.shift();
      if (!deck) return;
      const r = await runDeck(browser, deck);
      report.decks.push(r);
      errorCount += r.errors.length;
      log(
        `${r.errors.length ? '❌' : '✅'} ${deck.id} — ${r.slidesVisited}/${r.totalSlides ?? '?'} slides, ${r.errors.length} errors, ${r.warnings.length} warnings`,
      );
      for (const e of [...new Set(r.errors)].slice(0, 20)) log(`     ${e}`);
      await runNext();
    };
    await Promise.all(Array.from({ length: PARALLEL_DECKS }, runNext));
    if (!ONLY_DECK) await runExtraPages(browser);
    await browser.close();
  } finally {
    if (server) server.kill();
  }

  if (report.serverLog && /error|exception|unhandled/i.test(report.serverLog)) {
    const lines = report.serverLog.split('\n').filter((l) => /error|exception|unhandled/i.test(l));
    log('\n🧾 Server log errors:');
    for (const l of lines.slice(0, 20)) log(`     ${l}`);
    errorCount += lines.length;
    report.serverErrors = lines;
  }

  report.errorCount = errorCount;
  fs.mkdirSync(path.join(ROOT, 'test-results'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'test-results/decks-report.json'), JSON.stringify(report, null, 2));
  log(`\n${errorCount ? '❌' : '✅'} ${errorCount} error(s). Report: test-results/decks-report.json`);
  process.exit(errorCount ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
