import { useState } from 'react';
import {
  Layers,
  X,
  ArrowRight,
  ArrowUp,
  ArrowDown,
  RotateCcw,
  GripVertical,
  Cloud,
} from 'lucide-react';
import type { SlideNode } from '../schema/presentationSchema';
import { DrawerPanel } from './DrawerPanel';

interface SlideNavigatorDrawerProps {
  open: boolean;
  slides: SlideNode[];
  activeSlideIndex: number;
  orderStatus?: string | null;
  onSelectSlide: (slideIndex: number) => void;
  onReorderSlides: (nextOrderIds: string[]) => void;
  onResetOrder: () => void;
  onClose: () => void;
}

export function SlideNavigatorDrawer({
  open,
  slides,
  activeSlideIndex,
  orderStatus,
  onSelectSlide,
  onReorderSlides,
  onResetOrder,
  onClose,
}: SlideNavigatorDrawerProps) {
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);

  if (!open) return null;

  const moveSlide = (from: number, to: number) => {
    if (to < 0 || to >= slides.length || from === to) return;
    const ids = slides.map((s) => s.id);
    const [moved] = ids.splice(from, 1);
    ids.splice(to, 0, moved);
    onReorderSlides(ids);
  };

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <DrawerPanel className="drawer-panel" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-header">
          <div className="drawer-title" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Layers size={18} color="#22d3ee" />
            <span>🗂️ Slides ({slides.length})</span>
            <button
              type="button"
              className="btn"
              style={{ padding: '5px 9px', fontSize: 11.5 }}
              onClick={onResetOrder}
              title="Reset slide order to original deck YAML order (updates Azure)"
            >
              <RotateCcw size={13} /> Reset Order
            </button>
          </div>
          <button type="button" className="btn" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        <div className="drawer-body">
          <p style={{ fontSize: 12.5, color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <span>
              Drag or use <strong>▲ / ▼</strong> to reorder slides — saves straight to <strong>Azure</strong> (not GitHub). Shortcut: <code>L</code>.
            </span>
            {orderStatus && (
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  padding: '3px 8px',
                  borderRadius: 999,
                  fontSize: 11,
                  fontWeight: 600,
                  background: 'rgba(34,211,238,0.14)',
                  border: '1px solid rgba(34,211,238,0.4)',
                  color: '#67e8f9',
                }}
              >
                <Cloud size={12} /> {orderStatus}
              </span>
            )}
          </p>

          <div className="slide-nav-list">
            {slides.map((slide, index) => {
              const isActive = index === activeSlideIndex;
              const isOver = overIndex === index && dragIndex !== null && dragIndex !== index;
              return (
                <div
                  key={slide.id}
                  draggable
                  onDragStart={() => setDragIndex(index)}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setOverIndex(index);
                  }}
                  onDragLeave={() => {
                    if (overIndex === index) setOverIndex(null);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (dragIndex !== null && dragIndex !== index) {
                      moveSlide(dragIndex, index);
                    }
                    setDragIndex(null);
                    setOverIndex(null);
                  }}
                  onDragEnd={() => {
                    setDragIndex(null);
                    setOverIndex(null);
                  }}
                  className={`slide-nav-card ${isActive ? 'active' : ''}`}
                  style={{
                    cursor: 'pointer',
                    borderColor: isOver ? '#22d3ee' : undefined,
                    transform: isOver ? 'translateY(-1px)' : undefined,
                  }}
                  onClick={() => {
                    onSelectSlide(index);
                    onClose();
                  }}
                >
                  <div className="slide-nav-top">
                    <GripVertical size={13} style={{ color: '#64748b', cursor: 'grab' }} />
                    <span className="slide-nav-index">
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <span className="slide-nav-section">{slide.section}</span>
                    {isActive && (
                      <span className="status-pill ready">CURRENT</span>
                    )}
                    <div
                      style={{ marginLeft: 'auto', display: 'inline-flex', gap: 4 }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        className="btn"
                        disabled={index === 0}
                        style={{ padding: '3px 6px', opacity: index === 0 ? 0.35 : 1 }}
                        title="Move slide up"
                        aria-label="Move slide up"
                        onClick={() => moveSlide(index, index - 1)}
                      >
                        <ArrowUp size={12} />
                      </button>
                      <button
                        type="button"
                        className="btn"
                        disabled={index === slides.length - 1}
                        style={{
                          padding: '3px 6px',
                          opacity: index === slides.length - 1 ? 0.35 : 1,
                        }}
                        title="Move slide down"
                        aria-label="Move slide down"
                        onClick={() => moveSlide(index, index + 1)}
                      >
                        <ArrowDown size={12} />
                      </button>
                    </div>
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
                </div>
              );
            })}
          </div>
        </div>
      </DrawerPanel>
    </div>
  );
}
