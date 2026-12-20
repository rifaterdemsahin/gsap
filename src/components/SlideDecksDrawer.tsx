import { BookOpen, X, ArrowRight, FileDown } from 'lucide-react';
import { loadPresentationFromUrl } from '../engine/schemaLoader';
import { DrawerPanel } from './DrawerPanel';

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

  const escHtml = (s: string) =>
    String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

  const renderDeckSectionHtml = (
    deck: Awaited<ReturnType<typeof loadPresentationFromUrl>>['deck'],
    includeDeckCover: boolean,
  ) => {
    const coverHtml = includeDeckCover
      ? `<section class="slide deck-cover"><div class="meta">${escHtml(deck.meta.id)} · v${escHtml(deck.meta.version)}</div><h1>${escHtml(deck.meta.title)}</h1><p class="sum">${escHtml(deck.meta.subtitle || '')}</p><p class="meta">${deck.slides.length} slides</p></section>`
      : '';
    const slidesHtml = deck.slides
      .map((s, idx) => {
        const blocksHtml = s.blocks
          .map((b) => {
            if (b.type === 'hero') {
              return `<h3>${escHtml(b.headline)}</h3><p>${escHtml(b.subheadline || '')}</p>`;
            }
            if (b.type === 'callout') {
              return `<div class="box"><strong>${escHtml(b.title)}</strong><p>${escHtml(b.body).replace(/\n/g, '<br/>')}</p></div>`;
            }
            if (b.type === 'architecture-flow') {
              return `<div class="box"><strong>${escHtml(b.heading || '')}</strong><ul>${b.nodes
                .map((n) => `<li><strong>${escHtml(n.label)}:</strong> ${escHtml(n.role)}</li>`)
                .join('')}</ul></div>`;
            }
            if (b.type === 'bullet-list') {
              return `<div class="box"><strong>${escHtml(b.heading || '')}</strong><ul>${b.items
                .map((i) => `<li><strong>${escHtml(i.title)}:</strong> ${escHtml(i.detail)}</li>`)
                .join('')}</ul></div>`;
            }
            if (b.type === 'metric-grid') {
              return `<div class="box"><strong>${escHtml(b.heading || '')}</strong><div class="metrics">${b.metrics
                .map((m) => `<span><b>${escHtml(m.value)}</b> ${escHtml(m.label)}</span>`)
                .join(' · ')}</div></div>`;
            }
            if (b.type === 'image') {
              const absSrc = b.src.startsWith('./')
                ? `${window.location.origin}/${b.src.slice(2)}`
                : b.src;
              return `<figure><img src="${escHtml(absSrc)}" alt="${escHtml(b.alt)}"/><figcaption>${escHtml(b.caption || '')}</figcaption></figure>`;
            }
            return '';
          })
          .join('');
        return `<section class="slide"><div class="meta">${escHtml(deck.meta.title)} · Slide ${idx + 1}/${deck.slides.length} · ${escHtml(s.section)}</div><h2>${escHtml(s.narrative.title)}</h2><p class="sum">${escHtml(s.narrative.summary)}</p>${blocksHtml}</section>`;
      })
      .join('');
    return coverHtml + slidesHtml;
  };

  const openPrintWindow = (title: string, bodyHtml: string) => {
    const win = window.open('', '_blank');
    if (!win) return;
    win.document.write(
      `<!doctype html><html><head><meta charset="utf-8"/><title>${escHtml(title)} — PDF</title><style>
        @page { size: landscape; margin: 14mm; }
        body { font-family: Inter, system-ui, sans-serif; color: #0f172a; margin: 0; }
        .slide { page-break-after: always; padding: 12px 0; }
        .slide:last-child { page-break-after: auto; }
        .deck-cover { display: flex; flex-direction: column; justify-content: center; min-height: 75vh; }
        .meta { font-size: 11px; color: #64748b; text-transform: uppercase; letter-spacing: 0.05em; }
        h1 { margin: 8px 0; font-size: 32px; }
        h2 { margin: 6px 0; font-size: 24px; }
        h3 { margin: 10px 0 4px; font-size: 20px; }
        .sum { color: #334155; font-size: 14px; margin-bottom: 12px; }
        .box { border: 1px solid #cbd5e1; border-radius: 10px; padding: 10px 14px; margin: 8px 0; background: #f8fafc; }
        ul { margin: 6px 0 0; padding-left: 18px; }
        li { margin: 4px 0; font-size: 13px; }
        figure { margin: 10px 0; text-align: center; }
        img { max-width: 100%; max-height: 360px; object-fit: contain; border-radius: 8px; }
        figcaption { font-size: 11px; color: #64748b; margin-top: 4px; }
      </style></head><body>${bodyHtml}<script>window.onload=()=>setTimeout(()=>window.print(),400);<\/script></body></html>`,
    );
    win.document.close();
  };

  const handleDownloadPdf = async () => {
    const { deck } = await loadPresentationFromUrl(activeDeckUrl);
    openPrintWindow(deck.meta.title, renderDeckSectionHtml(deck, true));
  };

  const handleDownloadAllPdf = async () => {
    const sections: string[] = [];
    for (const entry of decks) {
      const { deck } = await loadPresentationFromUrl(entry.url);
      sections.push(renderDeckSectionHtml(deck, true));
    }
    openPrintWindow(
      `KineticDeck — All ${decks.length} Decks`,
      sections.join(''),
    );
  };

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <DrawerPanel className="drawer-panel" onClick={(e) => e.stopPropagation()}>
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
            <button
              type="button"
              className="btn"
              style={{ padding: '5px 10px', fontSize: 12 }}
              onClick={() => void handleDownloadAllPdf()}
              title={`Combine all ${decks.length} decks into one print-ready PDF`}
            >
              <FileDown size={14} /> All Decks PDF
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
      </DrawerPanel>
    </div>
  );
}
