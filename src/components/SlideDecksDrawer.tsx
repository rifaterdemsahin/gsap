import { BookOpen, X, ArrowRight } from 'lucide-react';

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

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <aside className="drawer-panel" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-header">
          <div className="drawer-title">
            <BookOpen size={18} color="#22d3ee" />
            📚 Slide Decks ({decks.length})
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
