import { useEffect, useMemo, useState } from 'react';
import type { PresentationDeck } from '../schema/presentationSchema';

export interface SlideNoteItem {
  id: string;
  deckId: string;
  slideId: string;
  slideIndex: number;
  slideTitle: string;
  tag: 'Action' | 'Question' | 'Follow-up' | 'Idea' | '';
  text: string;
  createdAt: string;
}

const STORAGE_KEY = 'kineticdeck_slide_notes_v1';
const DRAFT_PREFIX = 'kineticdeck_slide_note_draft_v1:';
const TAGS: Array<SlideNoteItem['tag']> = ['Action', 'Question', 'Follow-up', 'Idea'];

export function loadSlideNotes(): SlideNoteItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveSlideNotes(items: SlideNoteItem[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    // ignore storage quota errors
  }
}

export function formatNotesMarkdown(
  deck: PresentationDeck,
  notes: SlideNoteItem[],
): string {
  const deckNotes = notes.filter((n) => n.deckId === deck.meta.id);
  const lines: string[] = [
    `# 📝 ${deck.meta.title} — Collected Slide Notes`,
    '',
    `${deckNotes.length} note${deckNotes.length === 1 ? '' : 's'} collected on ${new Date().toISOString()}.`,
    '',
  ];

  const bySlide = new Map<string, { index: number; title: string; items: SlideNoteItem[] }>();
  for (const n of deckNotes) {
    const liveIdx = deck.slides.findIndex((s) => s.id === n.slideId);
    const index = liveIdx >= 0 ? liveIdx : n.slideIndex;
    const title = liveIdx >= 0 ? deck.slides[liveIdx].narrative.title : n.slideTitle;
    const group = bySlide.get(n.slideId) ?? { index, title, items: [] };
    group.items.push(n);
    bySlide.set(n.slideId, group);
  }

  const ordered = Array.from(bySlide.values()).sort((a, b) => a.index - b.index);
  for (const group of ordered) {
    lines.push(`## Slide ${group.index + 1} · ${group.title}`);
    group.items.forEach((item, idx) => {
      const tagPart = item.tag ? `[${item.tag}] ` : '';
      const time = item.createdAt.slice(11, 16);
      lines.push(`${idx + 1}. ${tagPart}${item.text} _(${time} UTC)_`);
    });
    lines.push('');
  }

  return lines.join('\n');
}

interface SlideNotesPanelProps {
  open: boolean;
  deck: PresentationDeck;
  slideId: string;
  slideIndex: number;
  slideTitle: string;
  notes: SlideNoteItem[];
  onChangeNotes: (next: SlideNoteItem[]) => void;
  onJumpToSlide: (slideIndex: number) => void;
  onClose: () => void;
}

export function SlideNotesPanel({
  open,
  deck,
  slideId,
  slideIndex,
  slideTitle,
  notes,
  onChangeNotes,
  onJumpToSlide,
  onClose,
}: SlideNotesPanelProps) {
  const [tab, setTab] = useState<'current' | 'all'>('current');
  const [tag, setTag] = useState<SlideNoteItem['tag']>('');
  const [copied, setCopied] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  const draftKey = `${DRAFT_PREFIX}${deck.meta.id}:${slideId}`;
  const [draft, setDraft] = useState('');

  useEffect(() => {
    try {
      setDraft(window.localStorage.getItem(draftKey) || '');
    } catch {
      setDraft('');
    }
  }, [draftKey]);

  const updateDraft = (val: string) => {
    setDraft(val);
    try {
      if (val) window.localStorage.setItem(draftKey, val);
      else window.localStorage.removeItem(draftKey);
    } catch {
      // ignore
    }
  };

  const deckNotes = useMemo(
    () => notes.filter((n) => n.deckId === deck.meta.id),
    [notes, deck.meta.id],
  );

  const currentNotes = useMemo(
    () => deckNotes.filter((n) => n.slideId === slideId),
    [deckNotes, slideId],
  );

  const groupedNotes = useMemo(() => {
    const map = new Map<string, { slideId: string; index: number; title: string; items: SlideNoteItem[] }>();
    for (const n of deckNotes) {
      const liveIdx = deck.slides.findIndex((s) => s.id === n.slideId);
      const index = liveIdx >= 0 ? liveIdx : n.slideIndex;
      const title = liveIdx >= 0 ? deck.slides[liveIdx].narrative.title : n.slideTitle;
      const group = map.get(n.slideId) ?? { slideId: n.slideId, index, title, items: [] };
      group.items.push(n);
      map.set(n.slideId, group);
    }
    return Array.from(map.values()).sort((a, b) => a.index - b.index);
  }, [deckNotes, deck.slides]);

  if (!open) return null;

  const handleAdd = () => {
    const text = draft.trim();
    if (!text) return;
    const item: SlideNoteItem = {
      id: typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      deckId: deck.meta.id,
      slideId,
      slideIndex,
      slideTitle,
      tag,
      text,
      createdAt: new Date().toISOString(),
    };
    const next = [...notes, item];
    onChangeNotes(next);
    updateDraft('');
    setTag('');
  };

  const handleDelete = (id: string) => {
    onChangeNotes(notes.filter((n) => n.id !== id));
  };

  const handleCopyAll = async () => {
    const md = formatNotesMarkdown(deck, notes);
    try {
      await navigator.clipboard.writeText(md);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      handleDownloadMd();
    }
  };

  const handleDownloadMd = () => {
    const md = formatNotesMarkdown(deck, notes);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${deck.meta.id}-notes.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleClearDeck = () => {
    if (!deckNotes.length) return;
    if (!confirmClear) {
      setConfirmClear(true);
      setTimeout(() => setConfirmClear(false), 3500);
      return;
    }
    setConfirmClear(false);
    onChangeNotes(notes.filter((n) => n.deckId !== deck.meta.id));
  };

  return (
    <aside
      className="slide-notes-panel"
      aria-label="Slide Notes"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="slide-notes-header">
        <div>
          <div className="slide-notes-title">📝 Slide Notes</div>
          <div className="slide-notes-sub">
            Slide {slideIndex + 1} · {slideTitle}
          </div>
        </div>
        <button
          type="button"
          className="slide-notes-close"
          onClick={onClose}
          title="Close notes (T or Esc)"
        >
          ✕
        </button>
      </div>

      <div className="slide-notes-tabs">
        <button
          type="button"
          className={`slide-notes-tab ${tab === 'current' ? 'active' : ''}`}
          onClick={() => setTab('current')}
        >
          This Slide ({currentNotes.length})
        </button>
        <button
          type="button"
          className={`slide-notes-tab ${tab === 'all' ? 'active' : ''}`}
          onClick={() => setTab('all')}
        >
          Collect All ({deckNotes.length})
        </button>
      </div>

      {tab === 'current' ? (
        <div className="slide-notes-body">
          <div className="slide-notes-tags">
            {TAGS.map((t) => (
              <button
                key={t}
                type="button"
                className={`slide-notes-tag-btn ${tag === t ? 'active' : ''}`}
                onClick={() => setTag((cur) => (cur === t ? '' : t))}
              >
                {t}
              </button>
            ))}
          </div>

          <textarea
            className="slide-notes-textarea"
            rows={3}
            placeholder="Jot down a takeaway, question, or follow-up… (⌘/Ctrl+Enter to save)"
            value={draft}
            onChange={(e) => updateDraft(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                e.preventDefault();
                handleAdd();
              } else if (e.key === 'Escape') {
                onClose();
              }
            }}
          />

          <button
            type="button"
            className="slide-notes-save-btn"
            disabled={!draft.trim()}
            onClick={handleAdd}
          >
            + Save Note to Slide {slideIndex + 1}
          </button>

          <div className="slide-notes-list">
            {currentNotes.length === 0 ? (
              <div className="slide-notes-empty">
                No notes on this slide yet. Press <b>T</b> anytime to toggle notes!
              </div>
            ) : (
              currentNotes.map((item) => (
                <div key={item.id} className="slide-notes-item">
                  <div className="slide-notes-item-top">
                    <span className="slide-notes-item-meta">
                      {item.tag && <span className="slide-notes-pill">{item.tag}</span>}
                      <span>{item.createdAt.slice(11, 16)} UTC</span>
                    </span>
                    <button
                      type="button"
                      className="slide-notes-del"
                      title="Delete note"
                      onClick={() => handleDelete(item.id)}
                    >
                      🗑
                    </button>
                  </div>
                  <div className="slide-notes-item-text">{item.text}</div>
                </div>
              ))
            )}
          </div>
        </div>
      ) : (
        <div className="slide-notes-body">
          <div className="slide-notes-collect-actions">
            <button
              type="button"
              className="slide-notes-save-btn"
              disabled={deckNotes.length === 0}
              onClick={handleCopyAll}
            >
              {copied ? '✓ Copied!' : '📋 Copy All (.md)'}
            </button>
            <button
              type="button"
              className="slide-notes-sec-btn"
              disabled={deckNotes.length === 0}
              onClick={handleDownloadMd}
            >
              ⬇️ Download
            </button>
            <button
              type="button"
              className="slide-notes-sec-btn danger"
              disabled={deckNotes.length === 0}
              onClick={handleClearDeck}
              title={confirmClear ? 'Click again to clear all notes for this deck' : 'Clear all notes for this deck'}
            >
              {confirmClear ? 'Clear?' : '🗑'}
            </button>
          </div>

          <div className="slide-notes-list">
            {groupedNotes.length === 0 ? (
              <div className="slide-notes-empty">
                No notes collected for this deck yet. Add notes on any slide and collect them all here at the end!
              </div>
            ) : (
              groupedNotes.map((group) => (
                <div key={group.slideId} className="slide-notes-group">
                  <button
                    type="button"
                    className="slide-notes-group-head"
                    onClick={() => onJumpToSlide(group.index)}
                  >
                    Slide {group.index + 1} · {group.title}
                  </button>
                  {group.items.map((item) => (
                    <div key={item.id} className="slide-notes-item">
                      <div className="slide-notes-item-top">
                        <span className="slide-notes-item-meta">
                          {item.tag && <span className="slide-notes-pill">{item.tag}</span>}
                          <span>{item.createdAt.slice(11, 16)} UTC</span>
                        </span>
                        <button
                          type="button"
                          className="slide-notes-del"
                          title="Delete note"
                          onClick={() => handleDelete(item.id)}
                        >
                          🗑
                        </button>
                      </div>
                      <div className="slide-notes-item-text">{item.text}</div>
                    </div>
                  ))}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </aside>
  );
}
