import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { describeLoadError, parsePresentationSource } from './schemaLoader';
import {
  createInitialPresentationState,
  presentationReducer,
} from './presentationMachine';
import { isArmed, pressTwoStep } from './twoStepConfirm';
import { createWakeLockManager } from './presentMode';
import { wrapFocusIndex } from './focusTrap';
import { computePacing } from './pacing';
import { escapeHint, openOverlayStack, topOverlay } from './overlayStack';
import { findNewAnswerIds, formatRefreshAge } from './answersFeed';
import {
  isReducedMotion,
  mFromTo,
  mTo,
  REDUCED_MOTION_MAX_DURATION,
  reduceTweenVars,
  setForcedReducedMotion,
  splitTransformVars,
} from './gsapOrchestrator';
import {
  audienceDraftKey,
  loadAudienceDraft,
  saveAudienceDraft,
  withRetry,
} from './audienceDraft';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { tooltipTriggerA11yProps } from '../components/Tooltip';
import { createElement } from 'react';
import {
  ACTIVATION_CODES,
  isInteractiveElement,
  KEY_TO_COMMAND,
  resolveClickerCommand,
} from './clickerAdapter';
import {
  boundKeyLabels,
  buildShortcutList,
  groupShortcuts,
  keyCodeLabel,
  NON_KEY_SHORTCUT_HINTS,
} from './shortcuts';

const keynote = parsePresentationSource(
  fs.readFileSync(
    path.resolve(process.cwd(), 'public/presentations/architecture-keynote.yaml'),
    'utf-8',
  ),
  'yaml',
).deck;

describe('ux-restart-guard', () => {
  it('needs a second press inside the window to confirm', () => {
    const first = pressTwoStep({ armedAtMs: null }, 1000);
    expect(first.confirmed).toBe(false);
    expect(isArmed(first.next, 2000)).toBe(true);
    const second = pressTwoStep(first.next, 2500);
    expect(second.confirmed).toBe(true);
    // Expired arm does not confirm
    const late = pressTwoStep(first.next, 1000 + 3001);
    expect(late.confirmed).toBe(false);
  });

  it('RESTORE_POSITION undoes a RESET to the exact slide and reveal', () => {
    let s = createInitialPresentationState(keynote, 0);
    for (let i = 0; i < 6; i += 1) s = presentationReducer(s, { type: 'NEXT', nowMs: i });
    const before = { slideIndex: s.slideIndex, revealIndex: s.revealIndex };
    expect(before.slideIndex + before.revealIndex).toBeGreaterThan(0);
    s = presentationReducer(s, { type: 'RESET', nowMs: 10 });
    expect(s.slideIndex).toBe(0);
    s = presentationReducer(s, { type: 'RESTORE_POSITION', ...before, nowMs: 11 });
    expect({ slideIndex: s.slideIndex, revealIndex: s.revealIndex }).toEqual(before);
  });
});

describe('ux-enter-space-on-buttons', () => {
  const fakeEl = (tagName: string, opts: { role?: string; inDrawer?: boolean } = {}) => ({
    tagName,
    getAttribute: (n: string) => (n === 'role' ? (opts.role ?? null) : null),
    closest: (sel: string) => (opts.inDrawer && sel.includes('.drawer-panel') ? {} : null),
  });

  it('treats buttons, links, role=button and drawer content as interactive', () => {
    expect(isInteractiveElement(fakeEl('BUTTON'))).toBe(true);
    expect(isInteractiveElement(fakeEl('A'))).toBe(true);
    expect(isInteractiveElement(fakeEl('DIV', { role: 'button' }))).toBe(true);
    expect(isInteractiveElement(fakeEl('SPAN', { inDrawer: true }))).toBe(true);
    expect(isInteractiveElement(fakeEl('DIV'))).toBe(false);
    expect(isInteractiveElement(null)).toBe(false);
    // Mouse-clicked HUD button (no :focus-visible) keeps Space = Next
    expect(
      isInteractiveElement({ ...fakeEl('BUTTON'), matches: () => false }),
    ).toBe(false);
  });

  it('only skips activation keys, so clicker PageDown still advances', () => {
    expect(ACTIVATION_CODES.has('Enter')).toBe(true);
    expect(ACTIVATION_CODES.has('Space')).toBe(true);
    expect(ACTIVATION_CODES.has('PageDown')).toBe(false);
    expect(ACTIVATION_CODES.has('ArrowRight')).toBe(false);
  });
});

describe('ux-load-error-recovery', () => {
  it('names the failing file and the first Zod issue path', () => {
    let caught: unknown;
    try {
      parsePresentationSource('meta:\n  id: broken\nslides: []\n', 'yaml');
    } catch (err) {
      caught = err;
    }
    const summary = describeLoadError('./presentations/broken.yaml', caught);
    expect(summary.file).toBe('public/presentations/broken.yaml');
    expect(summary.firstIssue).toMatch(/^[\w.<>]+: /);
  });

  it('handles plain fetch failures', () => {
    const summary = describeLoadError('./presentations/gone.yaml', new Error('HTTP 404'));
    expect(summary.file).toBe('public/presentations/gone.yaml');
    expect(summary.firstIssue).toBeNull();
  });
});

describe('ux-shortcut-cheatsheet', () => {
  it('lists every KEY_TO_COMMAND binding plus "?" and zoom keys', () => {
    const entries = buildShortcutList();
    const allKeys = entries.flatMap((e) => e.keys);
    for (const code of Object.keys(KEY_TO_COMMAND)) {
      expect(allKeys).toContain(keyCodeLabel(code));
    }
    expect(allKeys).toEqual(expect.arrayContaining(['?', '+', '-', '0', 'W', 'H', 'R', 'F', 'A', '/']));
    expect(resolveClickerCommand('Slash', true)).toBe('TOGGLE_SHORTCUTS');
    expect(resolveClickerCommand('Slash', false)).toBe('TOGGLE_DRAWING');
  });

  it('groups into Navigate / Stage / Audience / Operator', () => {
    expect(groupShortcuts().map((g) => g.group)).toEqual([
      'Navigate',
      'Stage',
      'Audience',
      'Operator',
    ]);
  });
});

describe('ux-error-boundary', () => {
  it('captures render errors into state without touching FSM state', () => {
    const next = ErrorBoundary.getDerivedStateFromError(new Error('excalidraw boom'));
    expect(next.error?.message).toBe('excalidraw boom');
    // The boundary only owns {error, resetKey}; slide position lives in the FSM above it.
    expect(Object.keys(next)).toEqual(['error']);
  });
});

describe('ux-tooltip-home-shortcut', () => {
  it('binds Home / End to first / last slide through the FSM', () => {
    expect(resolveClickerCommand('Home')).toBe('FIRST_SLIDE');
    expect(resolveClickerCommand('End')).toBe('LAST_SLIDE');
    let s = createInitialPresentationState(keynote, 0);
    s = presentationReducer(s, { type: 'GOTO_SLIDE', slideIndex: keynote.slides.length - 1 });
    expect(s.slideIndex).toBe(keynote.slides.length - 1);
    s = presentationReducer(s, { type: 'GOTO_SLIDE', slideIndex: 0 });
    expect(s.slideIndex).toBe(0);
  });

  it('fails if any Tooltip advertises an unbound key', () => {
    const bound = boundKeyLabels();
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of fs.readdirSync(dir)) {
        const full = path.join(dir, name);
        if (fs.statSync(full).isDirectory()) walk(full);
        else if (full.endsWith('.tsx')) files.push(full);
      }
    };
    walk(path.resolve(process.cwd(), 'src'));
    const unbound: string[] = [];
    for (const file of files) {
      const src = fs.readFileSync(file, 'utf-8');
      for (const m of src.matchAll(/shortcut="([^"]+)"/g)) {
        if (NON_KEY_SHORTCUT_HINTS.has(m[1])) continue;
        for (const token of m[1].split(' / ').map((t) => t.trim())) {
          if (!bound.has(token)) unbound.push(`${path.basename(file)}: ${token}`);
        }
      }
    }
    expect(unbound).toEqual([]);
  });
});

describe('ux-native-confirm', () => {
  it('no window.confirm / alert / prompt calls remain in src/', () => {
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const name of fs.readdirSync(dir)) {
        const full = path.join(dir, name);
        if (fs.statSync(full).isDirectory()) walk(full);
        else if (/\.tsx?$/.test(full) && !full.endsWith('.test.ts')) {
          const code = fs
            .readFileSync(full, 'utf-8')
            .replace(/\/\*[\s\S]*?\*\//g, '')
            .replace(/\/\/.*$/gm, '');
          if (/(^|[^\w.])(window\.)?(confirm|alert|prompt)\s*\(/m.test(code)) {
            offenders.push(path.relative(process.cwd(), full));
          }
        }
      }
    };
    walk(path.resolve(process.cwd(), 'src'));
    expect(offenders).toEqual([]);
  });
});

describe('ux-icon-button-labels', () => {
  it('names icon-only triggers and links the tooltip with aria-describedby', () => {
    const icon = createElement('svg');
    const iconOnly = tooltipTriggerA11yProps({ children: icon }, 'Blackout Curtain', 't1', true);
    expect(iconOnly['aria-label']).toBe('Blackout Curtain');
    expect(iconOnly['aria-describedby']).toBe('t1');

    const withText = tooltipTriggerA11yProps(
      { children: [icon, ' Prev'] },
      'Previous Step',
      't2',
      false,
    );
    expect(withText['aria-label']).toBeUndefined();
    expect(withText['aria-describedby']).toBeUndefined();

    const labelled = tooltipTriggerA11yProps(
      { children: icon, 'aria-label': 'Restart deck' },
      'Restart Deck',
      't3',
      false,
    );
    expect(labelled['aria-label']).toBeUndefined();
  });
});

describe('ux-focus-visible', () => {
  const css = fs.readFileSync(path.resolve(process.cwd(), 'src/styles/app.css'), 'utf-8');
  it('defines a global :focus-visible ring and never hides outlines', () => {
    expect(css).toMatch(/button[^{]*:focus-visible\s*\{[^}]*outline:\s*2px solid var\(--accent-cyan\)/);
    expect(css).not.toMatch(/outline:\s*(none|0)\s*;/);
  });
});

describe('ux-muted-contrast', () => {
  const luminance = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a: string, b: string) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };

  it('--text-muted meets WCAG AA 4.5:1 against the stage background', () => {
    const css = fs.readFileSync(path.resolve(process.cwd(), 'src/styles/app.css'), 'utf-8');
    const muted = css.match(/--text-muted:\s*(#[0-9a-f]{6})/i)![1];
    const canvas = css.match(/--bg-canvas:\s*(#[0-9a-f]{6})/i)![1];
    expect(contrast(muted, canvas)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(muted, '#050914')).toBeGreaterThanOrEqual(4.5);
  });
});

describe('ux-fullscreen-wakelock', () => {
  it('binds P to present mode', () => {
    expect(resolveClickerCommand('KeyP')).toBe('TOGGLE_PRESENT');
  });

  it('holds the wake lock while wanted and re-acquires after the tab is visible again', async () => {
    const listeners: (() => void)[] = [];
    const doc = {
      visibilityState: 'visible',
      addEventListener: (_: 'visibilitychange', cb: () => void) => listeners.push(cb),
      removeEventListener: () => undefined,
    };
    let requests = 0;
    const sentinels: { released: boolean; release: () => Promise<void> }[] = [];
    const wakeLock = {
      request: async () => {
        requests += 1;
        const s = { released: false, release: async () => { s.released = true; } };
        sentinels.push(s);
        return s;
      },
    };
    const mgr = createWakeLockManager(wakeLock, doc);
    await mgr.setWanted(true);
    expect(mgr.isHeld()).toBe(true);
    // Browser drops the lock when the tab is hidden…
    sentinels[0].released = true;
    doc.visibilityState = 'hidden';
    doc.visibilityState = 'visible';
    listeners.forEach((cb) => cb());
    await Promise.resolve();
    await Promise.resolve();
    expect(requests).toBe(2);
    expect(mgr.isHeld()).toBe(true);
    await mgr.setWanted(false);
    expect(mgr.isHeld()).toBe(false);
  });
});

describe('ux-auto-dump-slides', () => {
  const session02 = parsePresentationSource(
    fs.readFileSync(path.resolve(process.cwd(), 'public/presentations/session-02.yaml'), 'utf-8'),
    'yaml',
  ).deck;
  const cases: [typeof keynote, string][] = [
    // slide-01-opening is exempt: the presenter asked for its callout on the first screen.
    [keynote, 'slide-07-interactive'],
    [session02, 's02-fix-and-fly'],
  ];
  it.each(cases)('%#: slide has ≥1 clicker-next step with a presenterCue', (deck, slideId) => {
    const slide = deck.slides.find((s) => s.id === slideId)!;
    expect(slide.reveals[0].trigger).toBe('auto-after-enter');
    const clicks = slide.reveals.filter((r) => r.trigger === 'clicker-next');
    expect(clicks.length).toBeGreaterThanOrEqual(1);
    for (const r of clicks) expect(r.presenterCue?.length ?? 0).toBeGreaterThan(5);
  });
});

describe('ux-audience-answer-feedback', () => {
  it('keeps the unsent draft in storage across a reload', () => {
    const mem = new Map<string, string>();
    const storage = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => void mem.set(k, v),
      removeItem: (k: string) => void mem.delete(k),
    };
    const key = audienceDraftKey('./presentations/a.yaml', 'slide-1');
    saveAudienceDraft(storage, key, 'My half-typed answer');
    expect(loadAudienceDraft(storage, key)).toBe('My half-typed answer');
    saveAudienceDraft(storage, key, '');
    expect(loadAudienceDraft(storage, key)).toBe('');
  });

  it('retries a single network failure automatically', async () => {
    let calls = 0;
    const sleeps: number[] = [];
    const result = await withRetry(
      async () => {
        calls += 1;
        if (calls === 1) throw new Error('Failed to fetch');
        return 'ok';
      },
      { sleep: async (ms) => void sleeps.push(ms) },
    );
    expect(result).toBe('ok');
    expect(calls).toBe(2);
    expect(sleeps).toEqual([800]);
    await expect(
      withRetry(async () => { throw new Error('down'); }, { sleep: async () => undefined }),
    ).rejects.toThrow('down');
  });
});

describe('ux-drawer-a11y', () => {
  it('wraps Tab focus inside the dialog', () => {
    expect(wrapFocusIndex(4, 5, false)).toBe(0);
    expect(wrapFocusIndex(0, 5, true)).toBe(4);
    expect(wrapFocusIndex(2, 5, false)).toBeNull();
    expect(wrapFocusIndex(-1, 5, false)).toBe(0);
    expect(wrapFocusIndex(-1, 0, false)).toBeNull();
  });

  it('every drawer renders through the shared DrawerPanel dialog shell', () => {
    const dir = path.resolve(process.cwd(), 'src/components');
    const drawers = fs.readdirSync(dir).filter((f) => f.endsWith('Drawer.tsx'));
    expect(drawers.length).toBeGreaterThanOrEqual(12);
    for (const file of drawers) {
      const src = fs.readFileSync(path.join(dir, file), 'utf-8');
      expect(src, file).toContain('<DrawerPanel');
      expect(src, file).not.toContain('<aside');
    }
    const shell = fs.readFileSync(path.join(dir, 'DrawerPanel.tsx'), 'utf-8');
    expect(shell).toContain('role="dialog"');
    expect(shell).toContain('aria-modal="true"');
    expect(shell).toContain('aria-labelledby');
  });
});

describe('ux-reduced-motion', () => {
  it('turns transform tweens into ≤0.2s opacity fades', () => {
    const reduced = reduceTweenVars({ autoAlpha: 1, y: 0, scale: 1, duration: 0.7, stagger: 0.12 });
    expect(reduced).not.toHaveProperty('y');
    expect(reduced).not.toHaveProperty('scale');
    expect(reduced.autoAlpha).toBe(1);
    expect(reduced.duration).toBeLessThanOrEqual(REDUCED_MOTION_MAX_DURATION);
    expect(reduced.stagger).toBeLessThanOrEqual(0.03);
    expect(splitTransformVars({ x: 4, filter: 'blur(2px)', opacity: 1 }).transforms).toEqual({
      x: 4,
      filter: 'blur(2px)',
    });
  });

  it('runs no transform-based transitions when reduced motion is forced', () => {
    setForcedReducedMotion(true);
    expect(isReducedMotion()).toBe(true);
    const calls: { kind: string; vars: Record<string, unknown> }[] = [];
    const host = {
      vars: { defaults: { duration: 0.75 } },
      to: (_t: unknown, vars: Record<string, unknown>) => calls.push({ kind: 'to', vars }),
      fromTo: (_t: unknown, from: Record<string, unknown>, to: Record<string, unknown>) =>
        calls.push({ kind: 'fromTo', vars: { ...from, ...to } }),
      set: (_t: unknown, vars: Record<string, unknown>) => calls.push({ kind: 'set', vars }),
    };
    // zoom-depth slide entrance, fade-up reveal, decorative float loop, yoyo pulse
    mFromTo(host, null, { autoAlpha: 0, scale: 0.94 }, { autoAlpha: 1, scale: 1 });
    mFromTo(host, null, { autoAlpha: 0, y: 28 }, { autoAlpha: 1, y: 0, duration: 0.6 });
    mTo(host, null, { y: -10, repeat: -1, yoyo: true, duration: 1.8 });
    mTo(host, null, { autoAlpha: 0.4, yoyo: true, repeat: 3 });
    const animated = calls.filter((c) => c.kind !== 'set');
    expect(animated).toHaveLength(2);
    for (const c of animated) {
      expect(Object.keys(c.vars).some((k) => ['x', 'y', 'scale', 'rotation'].includes(k))).toBe(false);
      expect(c.vars.duration as number).toBeLessThanOrEqual(0.2);
    }
    // Final transforms are applied instantly so nothing is left offset.
    expect(calls.filter((c) => c.kind === 'set').map((c) => c.vars)).toEqual([{ scale: 1 }, { y: 0 }]);
    setForcedReducedMotion(false);
  });

  it('keeps all GSAP imports inside gsapOrchestrator.ts', () => {
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const name of fs.readdirSync(dir)) {
        const full = path.join(dir, name);
        if (fs.statSync(full).isDirectory()) walk(full);
        else if (/\.tsx?$/.test(full) && !full.endsWith('gsapOrchestrator.ts')) {
          if (/from ['"]gsap['"]/.test(fs.readFileSync(full, 'utf-8'))) offenders.push(name);
        }
      }
    };
    walk(path.resolve(process.cwd(), 'src'));
    expect(offenders).toEqual([]);
  });
});

describe('ux-presenter-timing', () => {
  it('turns amber at +10% and red at +25% over the cumulative slide budget', () => {
    const budget = keynote.slides[0].pacing.targetDurationSec + keynote.slides[1].pacing.targetDurationSec;
    expect(computePacing(keynote, 1, budget).tone).toBe('green');
    expect(computePacing(keynote, 1, Math.ceil(budget * 1.09)).tone).toBe('green');
    expect(computePacing(keynote, 1, Math.ceil(budget * 1.1)).tone).toBe('amber');
    expect(computePacing(keynote, 1, Math.ceil(budget * 1.25)).tone).toBe('red');
    expect(computePacing(keynote, 1, 0).budgetThroughSlideSec).toBe(budget);
    expect(computePacing(keynote, 0, 0).totalTargetSec).toBe(keynote.meta.totalTargetDurationSec);
  });
});

describe('ux-backspace-prev', () => {
  it('Backspace no longer emits PREV; B, PageUp and ArrowLeft still do', () => {
    expect(resolveClickerCommand('Backspace')).toBeUndefined();
    for (const code of ['KeyB', 'PageUp', 'ArrowLeft']) {
      expect(resolveClickerCommand(code)).toBe('PREV');
    }
  });
});

describe('ux-answers-live-indicator', () => {
  it('counts only answers that arrived since the previous refresh', () => {
    expect(findNewAnswerIds(null, [{ id: 'a' }])).toEqual([]);
    expect(findNewAnswerIds(new Set(['a']), [{ id: 'a' }, { id: 'b' }, { id: 'c' }])).toEqual(['b', 'c']);
  });
  it('formats the last-refresh age', () => {
    expect(formatRefreshAge(null, 0)).toBe('connecting…');
    expect(formatRefreshAge(0, 500)).toBe('updated just now');
    expect(formatRefreshAge(0, 3000)).toBe('updated 3s ago');
    expect(formatRefreshAge(0, 125000)).toBe('updated 2m ago');
  });
});

describe('ux-drawer-mutual-exclusion', () => {
  it('Escape closes the visually top-most layer first', () => {
    // Old chain closed a drawer hidden *under* the blackout curtain first.
    expect(topOverlay({ drawer: true, blackout: true })).toBe('blackout');
    expect(topOverlay({ drawer: true, audienceQuestion: true })).toBe('audienceQuestion');
    expect(topOverlay({ break: true, shortcuts: true })).toBe('shortcuts');
    expect(topOverlay({ detour: true, drawer: true })).toBe('drawer');
    expect(topOverlay({})).toBeNull();
    expect(openOverlayStack({ detour: true, blackout: true, drawer: true })).toEqual([
      'blackout',
      'drawer',
      'detour',
    ]);
  });

  it('shows an "Esc ×N to slides" hint only when more than one layer is open', () => {
    expect(escapeHint({ drawer: true })).toBeNull();
    expect(escapeHint({ drawer: true, blackout: true })).toBe('Esc ×2 to slides');
  });
});

describe('ux-hud-density', () => {
  const app = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf-8');
  const hud = app.slice(app.indexOf('<footer className="bottom-hud"'), app.indexOf('</footer>'));
  it('puts Prev/Next first as large primary buttons', () => {
    const primary = hud.slice(hud.indexOf('hud-group-primary'), hud.indexOf('hud-group-stage'));
    expect(primary).toContain('btn-lg hud-prev');
    expect(primary).toContain('btn-primary btn-lg hud-next');
  });
  it('collapses Gallery, Live and Debug behind one ⋯ menu', () => {
    const menu = hud.slice(hud.indexOf('className="hud-menu-popover"'));
    expect(menu).toContain('🖼️ Gallery');
    expect(menu).toContain('🚀 Live (Fly.io)');
    expect(menu).toContain('🐞 IDs');
    const outside = hud.slice(0, hud.indexOf('className="hud-menu"'));
    expect(outside).not.toContain('🖼️ Gallery');
    expect(outside).not.toContain('🐞 IDs');
    expect(topOverlay({ hudMenu: true, drawer: true })).toBe('hudMenu');
  });
});
