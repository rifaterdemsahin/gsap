import { Layers, X, ArrowRight } from 'lucide-react';
import type { SlideNode } from '../schema/presentationSchema';

interface SlideNavigatorDrawerProps {
  open: boolean;
  slides: SlideNode[];
  activeSlideIndex: number;
  onSelectSlide: (slideIndex: number) => void;
  onClose: () => void;
}

export function SlideNavigatorDrawer({
  open,
  slides,
  activeSlideIndex,
  onSelectSlide,
  onClose,
}: SlideNavigatorDrawerProps) {
  if (!open) return null;

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <aside className="drawer-panel" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-header">
          <div className="drawer-title">
            <Layers size={18} color="#22d3ee" />
            🗂️ Jump to Slide ({slides.length})
          </div>
          <button type="button" className="btn" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        <div className="drawer-body">
          <p style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
            🎯 Click any slide below to jump straight to that position (shortcut:{' '}
            <code>L</code>).
          </p>

          <div className="slide-nav-list">
            {slides.map((slide, index) => {
              const isActive = index === activeSlideIndex;
              return (
                <button
                  key={slide.id}
                  type="button"
                  className={`slide-nav-card ${isActive ? 'active' : ''}`}
                  onClick={() => {
                    onSelectSlide(index);
                    onClose();
                  }}
                >
                  <div className="slide-nav-top">
                    <span className="slide-nav-index">
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <span className="slide-nav-section">{slide.section}</span>
                    {isActive && (
                      <span className="status-pill ready">CURRENT</span>
                    )}
                  </div>
                  <div className="slide-nav-title">{slide.narrative.title}</div>
                  <div className="slide-nav-summary">
                    {slide.narrative.summary}
                  </div>
                  <div className="slide-nav-meta">
                    <span>
                      🧩 {slide.blocks.length} blocks · ⚡ {slide.reveals.length}{' '}
                      reveals · ⏱️ {slide.pacing.targetDurationSec}s
                    </span>
                    <ArrowRight size={14} />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </aside>
    </div>
  );
}
