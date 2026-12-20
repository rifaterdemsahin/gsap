import { CATEGORY_LABELS, UX_IMPROVEMENTS, type UxCategory, type UxImprovement } from './catalog';
import { buildImplementationPrompt } from './promptBuilder';

const STORAGE_KEY = 'kineticdeck_ux_picker_v1';

interface PickerState {
  selected: string[];
  notes: string;
  guardrails: boolean;
}

export function parseSelectionHash(hash: string, validIds: string[]): string[] | null {
  const m = /(?:^#|&)sel=([^&]*)/.exec(hash);
  if (!m) return null;
  const valid = new Set(validIds);
  return decodeURIComponent(m[1])
    .split(',')
    .filter((id) => valid.has(id));
}

function loadState(): PickerState {
  const fallback: PickerState = { selected: [], notes: '', guardrails: true };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) Object.assign(fallback, JSON.parse(raw));
  } catch {
    /* private mode */
  }
  const fromHash = parseSelectionHash(window.location.hash, UX_IMPROVEMENTS.map((i) => i.id));
  if (fromHash) fallback.selected = fromHash;
  return fallback;
}

function saveState(s: PickerState) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {
    /* ignore */
  }
  const base = window.location.pathname + window.location.search;
  history.replaceState(null, '', s.selected.length ? `${base}#sel=${s.selected.join(',')}` : base);
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<Record<string, string>> = {},
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) if (v !== undefined) node.setAttribute(k, v);
  if (text !== undefined) node.textContent = text;
  return node;
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = el('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}

function renderCard(item: UxImprovement, checked: boolean): HTMLElement {
  const card = el('label', { class: `card impact-${item.impact}`, 'data-id': item.id });
  const box = el('input', { type: 'checkbox', value: item.id, 'aria-describedby': `${item.id}-problem` });
  box.checked = checked;
  card.classList.toggle('is-selected', checked);

  const head = el('div', { class: 'card-head' });
  head.append(
    box,
    el('span', { class: 'card-title' }, item.title),
  );
  const meta = el('div', { class: 'card-meta' });
  meta.append(
    el('span', { class: `chip impact` }, `${item.impact} impact`),
    el('span', { class: 'chip' }, `effort ${item.effort}`),
    el('span', { class: 'chip' }, CATEGORY_LABELS[item.category]),
    el('span', { class: 'chip' }, `👤 ${item.audience}`),
  );
  const problem = el('p', { class: 'card-problem', id: `${item.id}-problem` }, item.problem);
  const proposal = el('p', { class: 'card-proposal' });
  proposal.append(el('strong', {}, 'Fix: '), document.createTextNode(item.proposal));
  const files = el('div', { class: 'card-files' });
  for (const e of item.evidence) {
    files.append(el('code', {}, e.lines ? `${e.file}:${e.lines}` : e.file));
  }
  card.append(head, meta, problem, proposal, files);
  return card;
}

export function mountPicker(root: HTMLElement) {
  const state = loadState();
  let categoryFilter: UxCategory | 'all' = 'all';
  let impactFilter: string = 'all';

  const list = root.querySelector<HTMLElement>('#ux-list')!;
  const output = root.querySelector<HTMLTextAreaElement>('#ux-prompt')!;
  const counter = root.querySelector<HTMLElement>('#ux-count')!;
  const copyBtn = root.querySelector<HTMLButtonElement>('#ux-copy')!;
  const status = root.querySelector<HTMLElement>('#ux-status')!;
  const notes = root.querySelector<HTMLTextAreaElement>('#ux-notes')!;
  const guard = root.querySelector<HTMLInputElement>('#ux-guardrails')!;
  const catSelect = root.querySelector<HTMLSelectElement>('#ux-filter-category')!;
  const impactSelect = root.querySelector<HTMLSelectElement>('#ux-filter-impact')!;

  for (const [value, label] of Object.entries(CATEGORY_LABELS)) {
    catSelect.append(el('option', { value }, label));
  }
  notes.value = state.notes;
  guard.checked = state.guardrails;

  const visible = () =>
    UX_IMPROVEMENTS.filter(
      (i) =>
        (categoryFilter === 'all' || i.category === categoryFilter) &&
        (impactFilter === 'all' || i.impact === impactFilter),
    );

  const refresh = () => {
    const selectedItems = UX_IMPROVEMENTS.filter((i) => state.selected.includes(i.id));
    output.value = buildImplementationPrompt(selectedItems, {
      notes: state.notes,
      includeGuardrails: state.guardrails,
    });
    counter.textContent = `${selectedItems.length} of ${UX_IMPROVEMENTS.length} selected`;
    copyBtn.disabled = selectedItems.length === 0;
    output.placeholder = 'Tick at least one improvement to build the prompt…';
    saveState(state);
  };

  const renderList = () => {
    list.replaceChildren(...visible().map((i) => renderCard(i, state.selected.includes(i.id))));
    if (!list.children.length) list.append(el('p', { class: 'empty' }, 'No improvements match these filters.'));
  };

  list.addEventListener('change', (e) => {
    const box = e.target as HTMLInputElement;
    if (box.type !== 'checkbox') return;
    state.selected = box.checked
      ? Array.from(new Set([...state.selected, box.value]))
      : state.selected.filter((id) => id !== box.value);
    box.closest('.card')?.classList.toggle('is-selected', box.checked);
    refresh();
  });

  const setSelection = (ids: string[]) => {
    state.selected = ids;
    renderList();
    refresh();
  };
  root.querySelector('#ux-select-visible')!.addEventListener('click', () =>
    setSelection(Array.from(new Set([...state.selected, ...visible().map((i) => i.id)]))),
  );
  root.querySelector('#ux-select-quick')!.addEventListener('click', () =>
    setSelection(UX_IMPROVEMENTS.filter((i) => i.effort === 'S' && i.impact !== 'low').map((i) => i.id)),
  );
  root.querySelector('#ux-select-none')!.addEventListener('click', () => setSelection([]));

  catSelect.addEventListener('change', () => {
    categoryFilter = catSelect.value as UxCategory | 'all';
    renderList();
  });
  impactSelect.addEventListener('change', () => {
    impactFilter = impactSelect.value;
    renderList();
  });
  notes.addEventListener('input', () => {
    state.notes = notes.value;
    refresh();
  });
  guard.addEventListener('change', () => {
    state.guardrails = guard.checked;
    refresh();
  });

  copyBtn.addEventListener('click', async () => {
    const ok = await copyText(output.value);
    status.textContent = ok ? '✅ Prompt copied to clipboard' : '⚠️ Copy failed — select the text and copy manually';
    copyBtn.textContent = ok ? '✅ Copied!' : '📋 Copy all';
    window.setTimeout(() => {
      copyBtn.textContent = '📋 Copy all';
      status.textContent = '';
    }, 2500);
  });

  renderList();
  refresh();
}

if (typeof document !== 'undefined' && document.getElementById('ux-app')) {
  mountPicker(document.getElementById('ux-app')!);
}
