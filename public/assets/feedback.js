/* KineticDeck — Standalone Page Feedback Widget (zero dependencies)
 * Select-to-annotate, whole-page notes, CSS Custom Highlight API,
 * bottom-left dock/drawer, and bulk Markdown prompt collector.
 */
(function () {
  'use strict';

  if (window.__kdFeedbackInitialized) return;
  window.__kdFeedbackInitialized = true;

  // Don't mount the floating dock inside the /feedback management hub itself
  var currentPath = normalizePath(location.pathname);
  var IS_HUB_PAGE = currentPath === '/feedback' || currentPath === '/feedback.html';

  var API_BASE = '/api/page-feedback';
  var HIGHLIGHT_NAME = 'kinetic-feedback';
  var DRAFT_PREFIX = 'kinetic-page-feedback:';
  var IGNORED_SELECTOR =
    'input, textarea, select, button, [contenteditable], #nav, footer, #kdFbDock, #kdFbPanel, #kdFbPop, #kdFbOverlay, #kdFbToast, #page-feedback, .ss-wrap, .lightbox, .sl-modal, .anx';

  var state = {
    items: [],
    panelOpen: false,
    loaded: false,
    lastSelection: null,
  };

  function normalizePath(p) {
    if (!p) return '/';
    var clean = String(p).split('?')[0].split('#')[0];
    if (clean.length > 1 && clean.endsWith('/')) {
      clean = clean.slice(0, -1);
    }
    return clean || '/';
  }

  function pageLabel() {
    var h1 = document.querySelector('main h1, h1');
    if (h1 && h1.textContent && h1.textContent.trim()) {
      return h1.textContent.trim().slice(0, 80);
    }
    if (document.title && document.title.trim()) {
      return document.title.trim().slice(0, 80);
    }
    return currentPath;
  }

  function draftKey() {
    return DRAFT_PREFIX + currentPath;
  }

  function escHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function dispatchChanged() {
    window.dispatchEvent(
      new CustomEvent('kinetic-feedback-changed', {
        detail: { items: state.items.slice(), openCount: openCount() },
      }),
    );
  }

  function openCount() {
    return state.items.filter(function (it) {
      return it && it.status === 'open';
    }).length;
  }

  function all() {
    return state.items.slice();
  }

  function injectStyles() {
    if (document.getElementById('kdFbStyles')) return;
    var style = document.createElement('style');
    style.id = 'kdFbStyles';
    style.textContent = [
      '::highlight(' + HIGHLIGHT_NAME + ') {',
      '  background-color: rgba(250, 204, 21, 0.34);',
      '  color: inherit;',
      '  text-decoration: underline wavy rgba(250, 204, 21, 0.85) 1px;',
      '}',
      '#kdFbDock {',
      '  position: fixed; left: 16px; bottom: 16px; z-index: 8500;',
      '  display: inline-flex; align-items: center; gap: 8px;',
      '  padding: 9px 14px; border-radius: 999px;',
      '  background: rgba(10, 15, 28, 0.88); color: #e2e8f0;',
      '  border: 1px solid rgba(56, 189, 248, 0.38);',
      '  box-shadow: 0 10px 28px rgba(0,0,0,0.45);',
      '  backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px);',
      '  font: 600 13px/1 Inter, system-ui, sans-serif; cursor: pointer;',
      '  transition: transform 0.16s ease, border-color 0.16s ease, background 0.16s ease;',
      '}',
      '#kdFbDock:hover { transform: translateY(-1px); border-color: rgba(34, 211, 238, 0.78); background: rgba(15, 23, 42, 0.96); }',
      '#kdFbDock .kd-fb-badge {',
      '  display: inline-flex; align-items: center; justify-content: center;',
      '  min-width: 20px; height: 20px; padding: 0 6px; border-radius: 999px;',
      '  background: #22d3ee; color: #04111a; font: 700 11px/1 Inter, system-ui, sans-serif;',
      '}',
      '#kdFbDock .kd-fb-badge.zero { background: rgba(148,163,184,0.28); color: #cbd5e1; }',
      '#kdFbPanel {',
      '  position: fixed; left: 16px; bottom: 64px; z-index: 8501;',
      '  width: min(390px, calc(100vw - 32px)); max-height: min(72vh, 620px);',
      '  display: none; flex-direction: column; overflow: hidden;',
      '  border-radius: 16px; background: rgba(10, 15, 28, 0.95); color: #e2e8f0;',
      '  border: 1px solid rgba(56, 189, 248, 0.28);',
      '  box-shadow: 0 22px 54px rgba(0,0,0,0.6);',
      '  backdrop-filter: blur(18px); -webkit-backdrop-filter: blur(18px);',
      '  font-family: Inter, system-ui, sans-serif;',
      '}',
      '#kdFbPanel.open { display: flex; }',
      '.kd-fb-panel-head {',
      '  display: flex; align-items: center; justify-content: space-between; gap: 10px;',
      '  padding: 13px 15px; border-bottom: 1px solid rgba(148,163,184,0.16);',
      '}',
      '.kd-fb-panel-title { font-size: 14px; font-weight: 700; color: #f8fafc; }',
      '.kd-fb-panel-sub { font-size: 11px; color: #94a3b8; margin-top: 2px; }',
      '.kd-fb-panel-body { padding: 12px 15px; overflow-y: auto; flex: 1; display: flex; flex-direction: column; gap: 10px; }',
      '.kd-fb-panel-foot {',
      '  display: flex; align-items: center; justify-content: space-between; gap: 8px;',
      '  padding: 11px 15px; border-top: 1px solid rgba(148,163,184,0.16);',
      '  background: rgba(2, 6, 23, 0.45);',
      '}',
      '.kd-fb-btn {',
      '  display: inline-flex; align-items: center; justify-content: center; gap: 5px;',
      '  padding: 6px 10px; border-radius: 8px; font: 600 12px/1 Inter, system-ui, sans-serif;',
      '  border: 1px solid rgba(148,163,184,0.28); background: rgba(30,41,59,0.7);',
      '  color: #e2e8f0; cursor: pointer; text-decoration: none; transition: background 0.14s, border-color 0.14s;',
      '}',
      '.kd-fb-btn:hover { background: rgba(51,65,85,0.9); border-color: rgba(148,163,184,0.55); }',
      '.kd-fb-btn.primary { background: #22d3ee; color: #04111a; border-color: #22d3ee; }',
      '.kd-fb-btn.primary:hover { background: #67e8f9; border-color: #67e8f9; }',
      '@keyframes kdFbCollectPop { 0% { transform: scale(1); box-shadow: 0 0 0 0 rgba(52,211,153,0.65); } 45% { transform: scale(1.08); box-shadow: 0 0 0 10px rgba(52,211,153,0); } 100% { transform: scale(1); box-shadow: 0 0 0 0 rgba(52,211,153,0); } }',
      '#kdFbCollectBtn.collected { background: #34d399; border-color: #34d399; color: #032016; animation: kdFbCollectPop 0.55s ease; }',
      '.kd-fb-btn.danger:hover { border-color: rgba(248,113,113,0.7); color: #fecaca; }',
      '.kd-fb-btn.ghost { border-color: transparent; background: transparent; color: #94a3b8; padding: 4px 7px; }',
      '.kd-fb-btn.ghost:hover { color: #f8fafc; background: rgba(148,163,184,0.14); }',
      '.kd-fb-item {',
      '  border: 1px solid rgba(148,163,184,0.18); border-radius: 11px;',
      '  padding: 10px 11px; background: rgba(15, 23, 42, 0.72);',
      '  display: flex; flex-direction: column; gap: 6px;',
      '}',
      '.kd-fb-item.done, .kd-fb-item.wont { opacity: 0.58; }',
      '.kd-fb-item-meta { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: 11px; color: #94a3b8; }',
      '.kd-fb-ref { padding: 2px 6px; border-radius: 5px; background: rgba(34,211,238,0.12); color: #22d3ee; border: 1px solid rgba(34,211,238,0.4); font: 700 10px/1 JetBrains Mono, monospace; user-select: all; }',
      '.kd-fb-prio { padding: 2px 6px; border-radius: 5px; font: 700 10px/1 JetBrains Mono, monospace; }',
      '.kd-fb-prio.P0 { background: rgba(239,68,68,0.22); color: #fca5a5; border: 1px solid rgba(239,68,68,0.45); }',
      '.kd-fb-prio.P1 { background: rgba(245,158,11,0.22); color: #fcd34d; border: 1px solid rgba(245,158,11,0.45); }',
      '.kd-fb-prio.P2 { background: rgba(56,189,248,0.2); color: #7dd3fc; border: 1px solid rgba(56,189,248,0.4); }',
      '.kd-fb-quote {',
      '  margin: 0; padding: 5px 8px; border-left: 2px solid rgba(250,204,21,0.7);',
      '  background: rgba(250,204,21,0.06); border-radius: 0 6px 6px 0;',
      '  font-size: 12px; color: #fef08a; line-height: 1.4; word-break: break-word;',
      '}',
      '.kd-fb-note { margin: 0; font-size: 12.5px; color: #f1f5f9; line-height: 1.45; white-space: pre-wrap; word-break: break-word; }',
      '.kd-fb-actions { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-top: 2px; }',
      '.kd-fb-empty { padding: 18px 8px; text-align: center; font-size: 12.5px; color: #94a3b8; }',
      '.kd-fb-quick-box { display: flex; flex-direction: column; gap: 6px; padding-top: 8px; border-top: 1px dashed rgba(148,163,184,0.2); }',
      '.kd-fb-quick-box textarea, #kdFbOverlay textarea, #kdFbOverlay select, #page-feedback textarea {',
      '  width: 100%; box-sizing: border-box; border-radius: 9px;',
      '  border: 1px solid rgba(148,163,184,0.28); background: rgba(2,6,23,0.75);',
      '  color: #f1f5f9; padding: 9px 10px; font: 400 13px/1.45 Inter, system-ui, sans-serif; resize: vertical;',
      '}',
      '.kd-fb-quick-box textarea:focus, #kdFbOverlay textarea:focus, #kdFbOverlay select:focus, #page-feedback textarea:focus {',
      '  outline: none; border-color: #22d3ee; box-shadow: 0 0 0 2px rgba(34,211,238,0.18);',
      '}',
      '#kdFbPop {',
      '  position: fixed; z-index: 2147483100; display: none;',
      '  align-items: center; gap: 6px; padding: 5px; border-radius: 10px;',
      '  background: rgba(10,15,28,0.96); border: 1px solid rgba(34,211,238,0.55);',
      '  box-shadow: 0 12px 30px rgba(0,0,0,0.55);',
      '  font-family: Inter, system-ui, sans-serif;',
      '}',
      '#kdFbPop.show { display: inline-flex; }',
      '#kdFbOverlay {',
      '  position: fixed; inset: 0; z-index: 2147483200; display: none;',
      '  align-items: center; justify-content: center; padding: 16px;',
      '  background: rgba(2, 6, 23, 0.72); backdrop-filter: blur(6px);',
      '  font-family: Inter, system-ui, sans-serif;',
      '}',
      '#kdFbOverlay.open { display: flex; }',
      '.kd-fb-modal {',
      '  width: min(520px, 100%); max-height: 90vh; overflow-y: auto;',
      '  border-radius: 16px; background: #0f172a; color: #f1f5f9;',
      '  border: 1px solid rgba(56,189,248,0.34); padding: 18px;',
      '  box-shadow: 0 28px 70px rgba(0,0,0,0.65);',
      '  display: flex; flex-direction: column; gap: 12px;',
      '}',
      '.kd-fb-modal h3 { margin: 0; font-size: 16px; color: #f8fafc; }',
      '.kd-fb-modal-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }',
      '.kd-fb-modal-label { font-size: 12px; font-weight: 600; color: #cbd5e1; margin-bottom: 4px; display: block; }',
      '#kdFbToast {',
      '  position: fixed; bottom: 20px; left: 50%; transform: translateX(-50%) translateY(16px);',
      '  z-index: 2147483300; padding: 9px 16px; border-radius: 999px;',
      '  background: rgba(15, 23, 42, 0.96); color: #f8fafc;',
      '  border: 1px solid rgba(34,211,238,0.45); font: 600 12.5px/1 Inter, system-ui, sans-serif;',
      '  box-shadow: 0 12px 30px rgba(0,0,0,0.45); opacity: 0; pointer-events: none;',
      '  transition: opacity 0.18s ease, transform 0.18s ease;',
      '}',
      '#kdFbToast.show { opacity: 1; transform: translateX(-50%) translateY(0); }',
      '#page-feedback {',
      '  max-width: 780px; margin: 28px auto 40px; padding: 18px;',
      '  border-radius: 14px; background: rgba(15, 23, 42, 0.85);',
      '  border: 1px solid rgba(56, 189, 248, 0.25); color: #e2e8f0;',
      '  font-family: Inter, system-ui, sans-serif;',
      '}',
      '#page-feedback h4 { margin: 0 0 6px; font-size: 14px; color: #f8fafc; }',
      '#page-feedback p { margin: 0 0 10px; font-size: 12px; color: #94a3b8; }',
      '@media print {',
      '  #kdFbDock, #kdFbPanel, #kdFbPop, #kdFbOverlay, #kdFbToast { display: none !important; }',
      '}',
    ].join('\n');
    document.head.appendChild(style);
  }

  function showToast(msg) {
    var el = document.getElementById('kdFbToast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'kdFbToast';
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(function () {
      el.classList.remove('show');
    }, 2400);
  }

  async function apiGet() {
    var res = await fetch(API_BASE, { cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    var data = await res.json();
    return Array.isArray(data.items) ? data.items : [];
  }

  async function apiCreate(payload) {
    var res = await fetch(API_BASE, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    var data = await res.json().catch(function () { return {}; });
    if (!res.ok) throw new Error(data.error || 'HTTP ' + res.status);
    return data.item;
  }

  async function update(id, patch) {
    var res = await fetch(API_BASE, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.assign({ id: id }, patch)),
    });
    var data = await res.json().catch(function () { return {}; });
    if (!res.ok) throw new Error(data.error || 'HTTP ' + res.status);
    var idx = state.items.findIndex(function (it) { return it && it.id === id; });
    if (idx !== -1 && data.item) {
      state.items[idx] = data.item;
    }
    renderAll();
    dispatchChanged();
    return data.item;
  }

  async function remove(id) {
    var res = await fetch(API_BASE + '?id=' + encodeURIComponent(id), {
      method: 'DELETE',
    });
    var data = await res.json().catch(function () { return {}; });
    if (!res.ok) throw new Error(data.error || 'HTTP ' + res.status);
    state.items = state.items.filter(function (it) { return it && it.id !== id; });
    renderAll();
    dispatchChanged();
    return data;
  }

  async function refresh() {
    try {
      state.items = await apiGet();
      state.loaded = true;
      renderAll();
      dispatchChanged();
    } catch (err) {
      console.warn('[KineticFeedback] refresh failed:', err);
    }
    return state.items;
  }

  function formatPrompt() {
    var openItems = state.items.filter(function (it) {
      return it && it.status === 'open';
    });
    openItems.sort(function (a, b) {
      var pc = String(a.page || '').localeCompare(String(b.page || ''));
      if (pc !== 0) return pc;
      return String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
    });

    var groups = new Map();
    openItems.forEach(function (it) {
      var key = it.page || '/';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(it);
    });

    var lines = [
      '# KineticDeck — page feedback to implement',
      '',
      openItems.length +
        ' open annotation' +
        (openItems.length === 1 ? '' : 's') +
        ' across ' +
        groups.size +
        ' page' +
        (groups.size === 1 ? '' : 's') +
        '. Collected ' +
        new Date().toISOString() +
        '.',
      '',
    ];

    groups.forEach(function (items, page) {
      var label = items[0].pageLabel || page;
      lines.push('## ' + label + ' — ' + location.origin + page);
      items.forEach(function (it, i) {
        var prio = it.priority ? '[' + it.priority + '] ' : '';
        var quote = it.quote ? '“' + it.quote + '” ' : '';
        var section = it.section ? '(' + it.section + ') ' : '';
        var note = it.note ? '— ' + it.note : '';
        lines.push((i + 1) + '. [' + it.ref + '] ' + prio + quote + section + note);
      });
      lines.push('');
    });

    lines.push(
      'Apply these page changes in bulk. Refer to each item by its FB- ID in commits, pull requests and replies, then mark it done on /feedback by that ID, or with POST ' +
        location.origin +
        '/api/page-feedback {"id":"<FB- ID>","status":"done"}.',
    );
    return lines.join('\n');
  }

  function applyHighlights() {
    if (IS_HUB_PAGE) return;
    if (typeof CSS === 'undefined' || !CSS.highlights || typeof Highlight === 'undefined') {
      return;
    }
    var main = document.querySelector('main');
    if (!main) return;

    var openHere = state.items.filter(function (it) {
      return it && it.status === 'open' && normalizePath(it.page) === currentPath && it.quote;
    });
    if (openHere.length === 0) {
      CSS.highlights.delete(HIGHLIGHT_NAME);
      return;
    }

    var ranges = [];
    var walker = document.createTreeWalker(main, NodeFilter.SHOW_TEXT, {
      acceptNode: function (node) {
        if (!node.nodeValue || !node.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
        var parent = node.parentElement;
        if (!parent) return NodeFilter.FILTER_REJECT;
        if (parent.closest(IGNORED_SELECTOR)) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      },
    });

    var textNodes = [];
    var n;
    while ((n = walker.nextNode())) textNodes.push(n);

    openHere.forEach(function (it) {
      var q = it.quote.trim();
      if (q.length < 3) return;
      for (var i = 0; i < textNodes.length; i++) {
        var node = textNodes[i];
        var val = node.nodeValue;
        var idx = val.indexOf(q);
        if (idx !== -1) {
          try {
            var r = document.createRange();
            r.setStart(node, idx);
            r.setEnd(node, idx + q.length);
            ranges.push(r);
          } catch (e) {
            // ignore detached/invalid range
          }
          break;
        }
      }
    });

    if (ranges.length > 0) {
      var h = new Highlight();
      ranges.forEach(function (r) { h.add(r); });
      CSS.highlights.set(HIGHLIGHT_NAME, h);
    } else {
      CSS.highlights.delete(HIGHLIGHT_NAME);
    }
  }

  function sectionFor(el) {
    if (!el || !(el instanceof Element)) return 'Page';
    var explicit = el.closest('[data-fb-section]');
    if (explicit) {
      var v = explicit.getAttribute('data-fb-section');
      if (v && v.trim()) return v.trim().slice(0, 120);
    }
    var optIn = el.closest('[data-feedback]');
    if (optIn && optIn.getAttribute('data-feedback')) {
      return optIn.getAttribute('data-feedback').trim().slice(0, 120);
    }
    var slideCard = el.closest('section, .card, .block-card, .scene-head, .frame, .audience-page');
    if (slideCard) {
      var heading = slideCard.querySelector('h1, h2, h3, .block-heading, .hero-headline');
      if (heading && heading.textContent && heading.textContent.trim()) {
        return heading.textContent.trim().slice(0, 120);
      }
    }
    var mainH1 = document.querySelector('main h1');
    if (mainH1 && mainH1.textContent && mainH1.textContent.trim()) {
      return mainH1.textContent.trim().slice(0, 120);
    }
    return 'Whole page';
  }

  function hidePopover() {
    var pop = document.getElementById('kdFbPop');
    if (pop) pop.classList.remove('show');
  }

  function showPopoverAt(rect, selectionInfo) {
    var pop = document.getElementById('kdFbPop');
    if (!pop) {
      pop = document.createElement('div');
      pop.id = 'kdFbPop';
      pop.innerHTML =
        '<button type="button" class="kd-fb-btn primary" data-kd-fb-open>💬 Feedback on this</button>';
      document.body.appendChild(pop);
      pop.addEventListener('mousedown', function (e) {
        e.preventDefault();
        e.stopPropagation();
      });
      pop.querySelector('[data-kd-fb-open]').addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        hidePopover();
        if (state.lastSelection) {
          openComposerModal(state.lastSelection);
        }
      });
    }
    state.lastSelection = selectionInfo;
    pop.classList.add('show');

    var popRect = pop.getBoundingClientRect();
    var top = rect.top - popRect.height - 10;
    if (top < 12) top = rect.bottom + 10;
    var left = rect.left + rect.width / 2 - popRect.width / 2;
    left = Math.max(12, Math.min(window.innerWidth - popRect.width - 12, left));
    top = Math.max(12, Math.min(window.innerHeight - popRect.height - 12, top));
    pop.style.left = Math.round(left) + 'px';
    pop.style.top = Math.round(top) + 'px';
  }

  function closeOverlay() {
    var overlay = document.getElementById('kdFbOverlay');
    if (overlay) {
      overlay.classList.remove('open');
      overlay.innerHTML = '';
    }
  }

  function openComposerModal(sel) {
    var overlay = ensureOverlay();
    overlay.innerHTML = [
      '<div class="kd-fb-modal" role="dialog" aria-modal="true" aria-label="Add page feedback">',
      '  <div class="kd-fb-modal-row">',
      '    <h3>💬 Add feedback</h3>',
      '    <button type="button" class="kd-fb-btn ghost" data-kd-close aria-label="Close">✕</button>',
      '  </div>',
      sel.quote
        ? '  <blockquote class="kd-fb-quote">“' + escHtml(sel.quote) + '”</blockquote>'
        : '',
      '  <div class="kd-fb-modal-row" style="font-size:12px;color:#94a3b8;">',
      '    <span>📍 ' + escHtml(sel.section || 'Whole page') + '</span>',
      '    <label style="display:inline-flex;align-items:center;gap:6px;">Priority',
      '      <select id="kdFbPriority" style="width:auto;padding:4px 8px;">',
      '        <option value="">None</option>',
      '        <option value="P0">P0 · Critical</option>',
      '        <option value="P1">P1 · High</option>',
      '        <option value="P2">P2 · Normal</option>',
      '      </select>',
      '    </label>',
      '  </div>',
      '  <div>',
      '    <label class="kd-fb-modal-label" for="kdFbNoteInput">Requested change (Enter saves, Shift+Enter newline)</label>',
      '    <textarea id="kdFbNoteInput" rows="4" maxlength="2000" placeholder="Describe what should change here…"></textarea>',
      '  </div>',
      '  <div class="kd-fb-modal-row" style="justify-content:flex-end;">',
      '    <button type="button" class="kd-fb-btn" data-kd-close>Cancel</button>',
      '    <button type="button" class="kd-fb-btn primary" id="kdFbSaveBtn">Save annotation</button>',
      '  </div>',
      '</div>',
    ].join('\n');

    overlay.classList.add('open');

    var noteEl = document.getElementById('kdFbNoteInput');
    var prioEl = document.getElementById('kdFbPriority');
    var saveBtn = document.getElementById('kdFbSaveBtn');

    overlay.querySelectorAll('[data-kd-close]').forEach(function (btn) {
      btn.addEventListener('click', closeOverlay);
    });

    async function submit() {
      var note = (noteEl.value || '').trim();
      var priority = prioEl.value || '';
      if (!sel.quote && !note) {
        showToast('Enter a note before saving.');
        noteEl.focus();
        return;
      }
      saveBtn.disabled = true;
      saveBtn.textContent = 'Saving…';
      try {
        var created = await apiCreate({
          page: currentPath,
          pageLabel: pageLabel(),
          section: sel.section || 'Whole page',
          quote: (sel.quote || '').slice(0, 600),
          note: note.slice(0, 2000),
          priority: priority,
        });
        if (created) {
          state.items.unshift(created);
        }
        closeOverlay();
        renderAll();
        dispatchChanged();
        showToast('✅ Feedback saved as ' + created.ref);
      } catch (err) {
        saveBtn.disabled = false;
        saveBtn.textContent = 'Save annotation';
        showToast('❌ ' + (err.message || 'Save failed'));
      }
    }

    saveBtn.addEventListener('click', submit);
    noteEl.addEventListener('keydown', function (e) {
      e.stopPropagation();
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        submit();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        closeOverlay();
      }
    });

    setTimeout(function () { noteEl.focus(); }, 20);
  }

  function openPromptFallbackModal(markdown) {
    var overlay = ensureOverlay();
    overlay.innerHTML = [
      '<div class="kd-fb-modal" role="dialog" aria-modal="true" aria-label="Bulk feedback prompt">',
      '  <div class="kd-fb-modal-row">',
      '    <h3>📋 Bulk feedback prompt</h3>',
      '    <button type="button" class="kd-fb-btn ghost" data-kd-close aria-label="Close">✕</button>',
      '  </div>',
      '  <textarea id="kdFbPromptText" rows="12" readonly style="font-family:JetBrains Mono,monospace;font-size:12px;"></textarea>',
      '  <div class="kd-fb-modal-row" style="justify-content:flex-end;">',
      '    <button type="button" class="kd-fb-btn" id="kdFbDownloadPrompt">Download .md</button>',
      '    <button type="button" class="kd-fb-btn primary" id="kdFbCopyPrompt">Copy prompt</button>',
      '  </div>',
      '</div>',
    ].join('\n');
    overlay.classList.add('open');

    var ta = document.getElementById('kdFbPromptText');
    ta.value = markdown;
    overlay.querySelectorAll('[data-kd-close]').forEach(function (btn) {
      btn.addEventListener('click', closeOverlay);
    });
    document.getElementById('kdFbDownloadPrompt').addEventListener('click', function () {
      downloadMarkdown(markdown);
    });
    document.getElementById('kdFbCopyPrompt').addEventListener('click', function () {
      ta.select();
      try {
        navigator.clipboard.writeText(markdown);
      } catch (e) {
        document.execCommand('copy');
      }
      showToast('📋 Prompt copied');
    });
  }

  function downloadMarkdown(text) {
    var blob = new Blob([text], { type: 'text/markdown;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'kineticdeck-feedback-' + new Date().toISOString().slice(0, 10) + '.md';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function ensureOverlay() {
    var overlay = document.getElementById('kdFbOverlay');
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = 'kdFbOverlay';
      overlay.addEventListener('mousedown', function (e) {
        if (e.target === overlay) closeOverlay();
      });
      overlay.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') {
          e.stopPropagation();
          closeOverlay();
        }
      });
      document.body.appendChild(overlay);
    }
    return overlay;
  }

  function mountDockAndPanel() {
    if (document.getElementById('kdFbDock')) return;

    var dock = document.createElement('button');
    dock.id = 'kdFbDock';
    dock.type = 'button';
    dock.setAttribute('aria-expanded', 'false');
    dock.innerHTML = '<span>💬 Feedback</span><span class="kd-fb-badge zero" id="kdFbBadge">0</span>';
    dock.addEventListener('click', function (e) {
      e.stopPropagation();
      state.panelOpen = !state.panelOpen;
      dock.setAttribute('aria-expanded', String(state.panelOpen));
      panel.classList.toggle('open', state.panelOpen);
      if (state.panelOpen) renderPanel();
    });

    var panel = document.createElement('aside');
    panel.id = 'kdFbPanel';
    panel.setAttribute('aria-label', 'Page feedback drawer');
    panel.innerHTML = [
      '<div class="kd-fb-panel-head">',
      '  <div>',
      '    <div class="kd-fb-panel-title">💬 Page Feedback</div>',
      '    <div class="kd-fb-panel-sub" id="kdFbPanelSub">' + escHtml(currentPath) + '</div>',
      '  </div>',
      '  <button type="button" class="kd-fb-btn ghost" id="kdFbPanelClose" aria-label="Close">✕</button>',
      '</div>',
      '<div class="kd-fb-panel-body" id="kdFbPanelBody"></div>',
      '<div class="kd-fb-panel-foot">',
      '  <button type="button" class="kd-fb-btn primary" id="kdFbCollectBtn">📋 Collect prompt</button>',
      '  <a class="kd-fb-btn" href="/feedback">Open /feedback ↗</a>',
      '</div>',
    ].join('\n');

    document.body.appendChild(dock);
    document.body.appendChild(panel);

    panel.querySelector('#kdFbPanelClose').addEventListener('click', function () {
      state.panelOpen = false;
      dock.setAttribute('aria-expanded', 'false');
      panel.classList.remove('open');
    });

    panel.querySelector('#kdFbCollectBtn').addEventListener('click', async function () {
      var btn = panel.querySelector('#kdFbCollectBtn');
      var md = formatPrompt();
      btn.classList.remove('collected');
      void btn.offsetWidth;
      btn.classList.add('collected');
      btn.textContent = '✅ Copied (' + openCount() + ')!';
      setTimeout(function () {
        btn.classList.remove('collected');
        btn.textContent = '📋 Collect prompt';
      }, 1600);
      try {
        await navigator.clipboard.writeText(md);
        showToast('📋 Prompt copied (' + openCount() + ' open)');
      } catch (e) {
        openPromptFallbackModal(md);
      }
    });
  }

  function renderDock() {
    var badge = document.getElementById('kdFbBadge');
    if (!badge) return;
    var count = openCount();
    badge.textContent = String(count);
    badge.classList.toggle('zero', count === 0);
  }

  function renderPanel() {
    var body = document.getElementById('kdFbPanelBody');
    if (!body) return;
    var here = state.items.filter(function (it) {
      return it && normalizePath(it.page) === currentPath;
    });

    var listHtml = here.length
      ? here
          .map(function (it) {
            var isDone = it.status === 'done';
            var prioHtml = it.priority
              ? '<span class="kd-fb-prio ' + escHtml(it.priority) + '">' + escHtml(it.priority) + '</span>'
              : '';
            return [
              '<div class="kd-fb-item ' + escHtml(it.status) + '" data-id="' + escHtml(it.id) + '">',
              '  <div class="kd-fb-item-meta">',
              '    <span class="kd-fb-ref">' + escHtml(it.ref) + '</span>',
              prioHtml,
              '    <span>' + escHtml(it.section || 'Whole page') + '</span>',
              '    <span>· ' + escHtml(it.status) + '</span>',
              '  </div>',
              it.quote ? '  <blockquote class="kd-fb-quote">“' + escHtml(it.quote) + '”</blockquote>' : '',
              it.note ? '  <p class="kd-fb-note">' + escHtml(it.note) + '</p>' : '',
              '  <div class="kd-fb-actions">',
              '    <button type="button" class="kd-fb-btn" data-act="toggle">' + (isDone ? '↩ Reopen' : '✓ Done') + '</button>',
              '    <button type="button" class="kd-fb-btn danger" data-act="delete">🗑 Delete</button>',
              '  </div>',
              '</div>',
            ].join('\n');
          })
          .join('\n')
      : '<div class="kd-fb-empty">No annotations on this page yet.<br/>Select text (3–600 chars) on the stage to annotate.</div>';

    var savedDraft = '';
    try { savedDraft = localStorage.getItem(draftKey()) || ''; } catch (e) {}

    body.innerHTML =
      listHtml +
      '<div class="kd-fb-quick-box">' +
      '  <label style="font-size:11.5px;font-weight:600;color:#cbd5e1;" for="kdFbWholeNote">Whole-page note</label>' +
      '  <textarea id="kdFbWholeNote" rows="2" maxlength="2000" placeholder="Add a note for this whole page…">' + escHtml(savedDraft) + '</textarea>' +
      '  <div style="display:flex;justify-content:flex-end;">' +
      '    <button type="button" class="kd-fb-btn primary" id="kdFbSaveWhole">Save note</button>' +
      '  </div>' +
      '</div>';

    body.querySelectorAll('.kd-fb-item').forEach(function (card) {
      var id = card.getAttribute('data-id');
      var it = state.items.find(function (x) { return x && x.id === id; });
      if (!it) return;
      card.querySelector('[data-act="toggle"]').addEventListener('click', function () {
        update(id, { status: it.status === 'done' ? 'open' : 'done' }).catch(function (err) {
          showToast('❌ ' + (err.message || 'Update failed'));
        });
      });
      card.querySelector('[data-act="delete"]').addEventListener('click', function () {
        remove(id).then(function () {
          showToast('🗑 Removed');
        }).catch(function (err) {
          showToast('❌ ' + (err.message || 'Delete failed'));
        });
      });
    });

    var wholeTa = body.querySelector('#kdFbWholeNote');
    var saveWholeBtn = body.querySelector('#kdFbSaveWhole');
    wholeTa.addEventListener('input', function () {
      try { localStorage.setItem(draftKey(), wholeTa.value); } catch (e) {}
    });
    wholeTa.addEventListener('keydown', function (e) {
      e.stopPropagation();
    });
    saveWholeBtn.addEventListener('click', async function () {
      var note = (wholeTa.value || '').trim();
      if (!note) return;
      saveWholeBtn.disabled = true;
      try {
        var created = await apiCreate({
          page: currentPath,
          pageLabel: pageLabel(),
          section: 'Whole page',
          quote: '',
          note: note,
          priority: '',
        });
        if (created) state.items.unshift(created);
        try { localStorage.removeItem(draftKey()); } catch (e) {}
        renderAll();
        dispatchChanged();
        showToast('✅ Whole-page note saved as ' + created.ref);
      } catch (err) {
        saveWholeBtn.disabled = false;
        showToast('❌ ' + (err.message || 'Save failed'));
      }
    });
  }

  function mountWholePageCard() {
    if (IS_HUB_PAGE || document.getElementById('page-feedback')) return;
    var main = document.querySelector('main');
    // Skip appending directly inside full-viewport presentation stage so slides stay centered
    if (!main || main.classList.contains('stage-viewport')) return;

    var savedDraft = '';
    try { savedDraft = localStorage.getItem(draftKey()) || ''; } catch (e) {}

    var card = document.createElement('section');
    card.id = 'page-feedback';
    card.setAttribute('aria-label', 'Whole-page feedback');
    card.innerHTML = [
      '<h4>📝 Whole-page feedback</h4>',
      '<p>Draft auto-saves locally. Submit to queue this note in <a href="/feedback" style="color:#22d3ee;">/feedback</a>.</p>',
      '<textarea id="kdFbPageTextarea" rows="3" maxlength="2000" placeholder="Share a change request for this page…">' + escHtml(savedDraft) + '</textarea>',
      '<div style="display:flex;justify-content:flex-end;margin-top:8px;">',
      '  <button type="button" class="kd-fb-btn primary" id="kdFbPageSubmit">Save note</button>',
      '</div>',
    ].join('\n');
    main.appendChild(card);

    var ta = card.querySelector('#kdFbPageTextarea');
    var btn = card.querySelector('#kdFbPageSubmit');
    ta.addEventListener('input', function () {
      try { localStorage.setItem(draftKey(), ta.value); } catch (e) {}
    });
    btn.addEventListener('click', async function () {
      var note = (ta.value || '').trim();
      if (!note) return;
      btn.disabled = true;
      try {
        var created = await apiCreate({
          page: currentPath,
          pageLabel: pageLabel(),
          section: 'Whole page',
          quote: '',
          note: note,
          priority: '',
        });
        if (created) state.items.unshift(created);
        ta.value = '';
        try { localStorage.removeItem(draftKey()); } catch (e) {}
        renderAll();
        dispatchChanged();
        showToast('✅ Whole-page note saved as ' + created.ref);
      } catch (err) {
        showToast('❌ ' + (err.message || 'Save failed'));
      } finally {
        btn.disabled = false;
      }
    });
  }

  function renderAll() {
    renderDock();
    if (state.panelOpen) renderPanel();
    applyHighlights();
  }

  function handleSelectionChange() {
    if (IS_HUB_PAGE) return;

    var active = document.activeElement;
    if (
      active &&
      (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA') &&
      active.hasAttribute('data-feedback')
    ) {
      var start = active.selectionStart;
      var end = active.selectionEnd;
      if (typeof start === 'number' && typeof end === 'number' && end > start) {
        var inputText = active.value.slice(start, end).trim();
        if (inputText.length >= 3 && inputText.length <= 600) {
          showPopoverAt(active.getBoundingClientRect(), {
            quote: inputText,
            section: sectionFor(active),
          });
          return;
        }
      }
    }

    var sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
      hidePopover();
      return;
    }

    var text = sel.toString().trim();
    if (text.length < 3 || text.length > 600) {
      hidePopover();
      return;
    }

    var range = sel.getRangeAt(0);
    var anchorEl =
      range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
        ? range.commonAncestorContainer
        : range.commonAncestorContainer.parentElement;
    if (!anchorEl) {
      hidePopover();
      return;
    }

    var optIn = anchorEl.closest('[data-feedback]');
    var insideMain = anchorEl.closest('main');
    if (!optIn && !insideMain) {
      hidePopover();
      return;
    }
    if (!optIn && anchorEl.closest(IGNORED_SELECTOR)) {
      hidePopover();
      return;
    }

    var rect = range.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) {
      hidePopover();
      return;
    }

    showPopoverAt(rect, {
      quote: text,
      section: sectionFor(anchorEl),
    });
  }

  function init() {
    injectStyles();
    if (!IS_HUB_PAGE) {
      mountDockAndPanel();
      mountWholePageCard();

      document.addEventListener('mouseup', function () {
        setTimeout(handleSelectionChange, 10);
      });
      document.addEventListener('keyup', function (e) {
        if (e.key === 'Escape') {
          hidePopover();
          if (document.getElementById('kdFbOverlay')?.classList.contains('open')) {
            e.stopPropagation();
            closeOverlay();
          }
          return;
        }
        setTimeout(handleSelectionChange, 10);
      });

      // Re-apply CSS highlights smoothly when React swaps slides
      var observerTimer = null;
      var observer = new MutationObserver(function () {
        clearTimeout(observerTimer);
        observerTimer = setTimeout(function () {
          mountWholePageCard();
          applyHighlights();
        }, 120);
      });
      observer.observe(document.body, { childList: true, subtree: true });
    }

    refresh().then(function () {
      window.dispatchEvent(
        new CustomEvent('kinetic-feedback-ready', {
          detail: { items: state.items.slice(), openCount: openCount() },
        }),
      );
    });
  }

  window.KineticFeedback = {
    formatPrompt: formatPrompt,
    refresh: refresh,
    update: update,
    remove: remove,
    applyHighlights: applyHighlights,
    all: all,
    openCount: openCount,
    openComposer: function (opts) {
      var o = opts || {};
      openComposerModal({
        quote: String(o.quote || '').slice(0, 600),
        section: String(o.section || pageLabel()).slice(0, 120),
      });
    },
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
