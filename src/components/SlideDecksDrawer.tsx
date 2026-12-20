import { BookOpen, X, ArrowRight, FileDown } from 'lucide-react';
import { loadPresentationFromUrl } from '../engine/schemaLoader';

export interface DeckCatalogEntry {
  id: string;
  code: string;
  category: 'intro' | 'session' | 'outro';
  title: string;
  subtitle: string;
  url: string;
  accent: 'cyan' | 'violet' | 'emerald' | 'amber' | 'rose';
}

interface SlideDecksDrawerProps {
  open: boolean;
  decks: DeckCatalogEntry[];
  activeDeckUrl: string;
  onSelectDeck: (entry: DeckCatalogEntry) => void;
  onClose: () => void;
}

export function SlideDecksDrawer({
  open,
  decks,
  activeDeckUrl,
  onSelectDeck,
  onClose,
}: SlideDecksDrawerProps) {
  if (!open) return null;

  const introDecks = decks.filter((d) => d.category === 'intro');
  const sessionDecks = decks.filter((d) => d.category === 'session');
  const outroDecks = decks.filter((d) => d.category === 'outro');

  const renderGroup = (heading: string, list: DeckCatalogEntry[]) => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div className="block-heading">{heading}</div>
      {list.map((deck) => {
        const isActive = deck.url === activeDeckUrl;
        return (
          <button
            key={deck.id}
            type="button"
            className={`slide-nav-card ${isActive ? 'active' : ''}`}
            onClick={() => {
              onSelectDeck(deck);
              onClose();
            }}
          >
            <div className="slide-nav-top">
              <span className="slide-nav-index">{deck.code}</span>
              <span className="slide-nav-section">
                {deck.category.toUpperCase()} DECK
              </span>
              {isActive && <span className="status-pill ready">ACTIVE</span>}
            </div>
            <div className="slide-nav-title">{deck.title}</div>
            <div className="slide-nav-summary">{deck.subtitle}</div>
            <div className="slide-nav-meta">
              <span>📜 {deck.url.replace('./presentations/', '')}</span>
              <ArrowRight size={14} />
            </div>
          </button>
        );
      })}
    </div>
  );

  const handleDownloadPdf = async () => {
    const { deck } = await loadPresentationFromUrl(activeDeckUrl);
    const esc = (s: string) =>
      String(s || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
    const slidesHtml = deck.slides
      .map((s, idx) => {
        const blocksHtml = s.blocks
          .map((b) => {
            if (b.type === 'hero') {
              return `<h3>${esc(b.headline)}</h3><p>${esc(b.subheadline || '')}</p>`;
            }
            if (b.type === 'callout') {
              return `<div class="box"><strong>${esc(b.title)}</strong><p>${esc(b.body).replace(/\n/g, '<br/>')}</p></div>`;
            }
            if (b.type === 'architecture-flow') {
              return `<div class="box"><strong>${esc(b.heading || '')}</strong><ul>${b.nodes
                .map((n) => `<li><strong>${esc(n.label)}:</strong> ${esc(n.role)}</li>`)
                .join('')}</ul></div>`;
            }
            if (b.type === 'bullet-list') {
              return `<div class="box"><strong>${esc(b.heading || '')}</strong><ul>${b.items
                .map((i) => `<li><strong>${esc(i.title)}:</strong> ${esc(i.detail)}</li>`)
                .join('')}</ul></div>`;
            }
            if (b.type === 'metric-grid') {
              return `<div class="box"><strong>${esc(b.heading || '')}</strong><div class="metrics">${b.metrics
                .map((m) => `<span><b>${esc(m.value)}</b> ${esc(m.label)}</span>`)
                .join(' · ')}</div></div>`;
            }
            if (b.type === 'image') {
              const absSrc = b.src.startsWith('./')
                ? `${window.location.origin}/${b.src.slice(2)}`
                : b.src;
              return `<figure><img src="${esc(absSrc)}" alt="${esc(b.alt)}"/><figcaption>${esc(b.caption || '')}</figcaption></figure>`;
            }
            return '';
          })
          .join('');
        return `<section class="slide"><div class="meta">Slide ${idx + 1}/${deck.slides.length} · ${esc(s.section)}</div><h2>${esc(s.narrative.title)}</h2><p class="sum">${esc(s.narrative.summary)}</p>${blocksHtml}</section>`;
      })
      .join('');

    const win = window.open('', '_blank');
    if (!win) return;
    win.document.write(
      `<!doctype html><html><head><meta charset="utf-8"/><title>${esc(deck.meta.title)} — PDF</title><style>
        @page { size: landscape; margin: 14mm; }
        body { font-family: Inter, system-ui, sans-serif; color: #0f172a; margin: 0; }
        .slide { page-break-after: always; padding: 12px 0; }
        .slide:last-child { page-break-after: auto; }
        .meta { font-size: 11px; color: #64748b; text-transform: uppercase; letter-spacing: 0.05em; }
        h2 { margin: 6px 0; font-size: 24px; }
        h3 { margin: 10px 0 4px; font-size: 20px; }
        .sum { color: #334155; font-size: 14px; margin-bottom: 12px; }
        .box { border: 1px solid #cbd5e1; border-radius: 10px; padding: 10px 14px; margin: 8px 0; background: #f8fafc; }
        ul { margin: 6px 0 0; padding-left: 18px; }
        li { margin: 4px 0; font-size: 13px; }
        figure { margin: 10px 0; text-align: center; }
        img { max-width: 100%; max-height: 360px; object-fit: contain; border-radius: 8px; }
        figcaption { font-size: 11px; color: #64748b; margin-top: 4px; }
      </style></head><body><h1>${esc(deck.meta.title)}</h1>${slidesHtml}<script>window.onload=()=>setTimeout(()=>window.print(),350);<\/script></body></html>`,
    );
    win.document.close();
  };

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <aside className="drawer-panel" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-header">
          <div className="drawer-title" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <BookOpen size={18} color="#22d3ee" />
            <span>📚 Slide Decks ({decks.length})</span>
            <button
              type="button"
              className="btn btn-primary"
              style={{ padding: '5px 10px', fontSize: 12 }}
              onClick={() => void handleDownloadPdf()}
              title="Open print-ready PDF export of the active deck"
            >
              <FileDown size={14} /> Download PDF
            </button>
          </div>
          <button type="button" className="btn" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        <div className="drawer-body">
          <p style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
            🚀 Switch between the <strong>Intro Slide Deck</strong>, all{' '}
            <strong>10 Series Session Decks</strong>, and the{' '}
            <strong>Outro Slide Deck</strong> in 1 click (shortcut:{' '}
            <code>V</code> or <code>D</code>).
          </p>

          {renderGroup('👋 Intro Slide Deck', introDecks)}
          {renderGroup('🎓 10-Part Series Slide Decks (01–10)', sessionDecks)}
          {renderGroup('🎬 Outro Slide Deck (Wrap-Up & Next Session)', outroDecks)}
        </div>
      </aside>
    </div>
  );
}
