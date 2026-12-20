import { History, X, ExternalLink, ArrowRight, Sparkles } from 'lucide-react';
import type { SlideNode } from '../schema/presentationSchema';
import { DrawerPanel } from './DrawerPanel';

export interface ChangelogItem {
  hash: string;
  author: string;
  date: string;
  subject: string;
}

interface ChangelogDrawerProps {
  open: boolean;
  entries: ChangelogItem[];
  slides: SlideNode[];
  onSelectSlide: (slideIndex: number) => void;
  onClose: () => void;
}

/**
 * Infers a slide index target from the commit message keywords or explicit slide references.
 */
function inferSlideTarget(subject: string, slides: SlideNode[]): { index: number; label: string } | null {
  const lower = subject.toLowerCase();

  // Explicit slide numbers e.g. "slide-3", "slide 3", "slide 7"
  const slideNumMatch = lower.match(/slide[- ]?(\d+)/);
  if (slideNumMatch) {
    const num = parseInt(slideNumMatch[1], 10);
    if (num >= 1 && num <= slides.length) {
      return { index: num - 1, label: `Slide ${num}: ${slides[num - 1].narrative.title}` };
    }
  }

  // Slide slug or subject match
  if (lower.includes('interactive') || lower.includes('answer-board') || lower.includes('qr-pos')) {
    const idx = slides.findIndex((s) => s.id.includes('interactive') || s.slug.includes('interactive'));
    if (idx >= 0) return { index: idx, label: `Slide ${idx + 1}: ${slides[idx].narrative.title}` };
  }

  if (lower.includes('skool') || lower.includes('delivery pilot') || lower.includes('fsm') || lower.includes('slide-03')) {
    const idx = slides.findIndex((s) => s.id.includes('03') || s.slug.includes('skool') || s.slug.includes('delivery'));
    if (idx >= 0) return { index: idx, label: `Slide ${idx + 1}: ${slides[idx].narrative.title}` };
  }

  if (lower.includes('introductions') || lower.includes('slide-02') || lower.includes('meet the room')) {
    const idx = slides.findIndex((s) => s.id.includes('02') || s.slug.includes('intro'));
    if (idx >= 0) return { index: idx, label: `Slide ${idx + 1}: ${slides[idx].narrative.title}` };
  }

  if (lower.includes('raise') || lower.includes('skills expectations')) {
    const idx = slides.findIndex((s) => s.id.includes('04') || s.slug.includes('raise'));
    if (idx >= 0) return { index: idx, label: `Slide ${idx + 1}: ${slides[idx].narrative.title}` };
  }

  if (lower.includes('10-section') || lower.includes('ai age') || lower.includes('evolution')) {
    const idx = slides.findIndex((s) => s.id.includes('05') || s.id.includes('06'));
    if (idx >= 0) return { index: idx, label: `Slide ${idx + 1}: ${slides[idx].narrative.title}` };
  }

  if (lower.includes('welcome') || lower.includes('opening') || lower.includes('slide-01')) {
    return { index: 0, label: `Slide 1: ${slides[0]?.narrative.title || 'Welcome'}` };
  }

  return null;
}

export function ChangelogDrawer({
  open,
  entries,
  slides,
  onSelectSlide,
  onClose,
}: ChangelogDrawerProps) {
  if (!open) return null;

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <DrawerPanel className="drawer-panel" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-header">
          <div className="drawer-title">
            <History size={18} color="#38bdf8" />
            <span>📜 Changes Log ({entries.length} Updates)</span>
          </div>
          <button type="button" className="btn" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        <div className="drawer-body">
          <div className="changelog-intro">
            <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)' }}>
              🎯 Live presentation change ledger. Click any <strong>Jump to Slide</strong> button to navigate directly to the changed slide on stage.
            </p>
          </div>

          <div className="changelog-list">
            {entries.map((entry) => {
              const target = inferSlideTarget(entry.subject, slides);
              const commitUrl = `https://github.com/rifaterdemsahin/gsap/commit/${entry.hash}`;

              return (
                <div key={entry.hash} className="changelog-card">
                  <div className="changelog-top">
                    <span className="changelog-hash">
                      <code>{entry.hash}</code>
                    </span>
                    <span className="changelog-date">{entry.date}</span>
                    <a
                      href={commitUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="changelog-external-link"
                      title="View commit on GitHub"
                    >
                      <ExternalLink size={12} /> GitHub
                    </a>
                  </div>

                  <div className="changelog-subject">{entry.subject}</div>

                  <div className="changelog-footer">
                    {target ? (
                      <button
                        type="button"
                        className="btn btn-primary changelog-jump-btn"
                        onClick={() => {
                          onSelectSlide(target.index);
                          onClose();
                        }}
                      >
                        <ArrowRight size={13} /> Jump to {target.label}
                      </button>
                    ) : (
                      <span className="changelog-global-tag">
                        <Sparkles size={12} /> Global Deck Engine / Tooling
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </DrawerPanel>
    </div>
  );
}
