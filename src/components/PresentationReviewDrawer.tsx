import { useMemo, useState } from 'react';
import { useTwoStepConfirm } from '../hooks/useTwoStepConfirm';
import {
  Star,
  Copy,
  Check,
  Download,
  Trash2,
  X,
  ExternalLink,
  Sparkles,
  Filter,
} from 'lucide-react';
import type { PresentationDeck } from '../schema/presentationSchema';
import {
  formatReviewsForAiAgent,
  STANDARD_REVIEW_TAGS,
  type ReviewStorageMap,
  type ReviewTag,
  type SlideReview,
} from '../engine/reviewStore';
import { DrawerPanel } from './DrawerPanel';

interface PresentationReviewDrawerProps {
  open: boolean;
  deck: PresentationDeck;
  deckSourcePath?: string;
  reviews: ReviewStorageMap;
  activeSlideIndex: number;
  onSaveReview: (review: SlideReview) => void;
  onClearDeckReviews: () => void;
  onSelectSlide: (index: number) => void;
  onClose: () => void;
}

export function PresentationReviewDrawer({
  open,
  deck,
  deckSourcePath,
  reviews,
  activeSlideIndex,
  onSaveReview,
  onClearDeckReviews,
  onSelectSlide,
  onClose,
}: PresentationReviewDrawerProps) {
  const [filterMode, setFilterMode] = useState<'all' | 'reviewed' | 'unreviewed' | 'low-rating'>('all');
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [copiedJson, setCopiedJson] = useState(false);
  const [showPromptPreview, setShowPromptPreview] = useState(false);

  // ux-native-confirm: inline two-step instead of a blocking window.confirm()
  const clearConfirm = useTwoStepConfirm(onClearDeckReviews);

  const deckReviews = useMemo(() => {
    return Object.values(reviews).filter((r) => r.deckId === deck.meta.id);
  }, [reviews, deck.meta.id]);

  const reviewedMap = useMemo(() => {
    return new Map(deckReviews.map((r) => [r.slideId, r]));
  }, [deckReviews]);

  const ratedCount = deckReviews.filter((r) => r.rating > 0).length;
  const avgRating = ratedCount
    ? (
        deckReviews.reduce((sum, r) => sum + r.rating, 0) / ratedCount
      ).toFixed(1)
    : 'N/A';

  const aiPromptMarkdown = useMemo(() => {
    return formatReviewsForAiAgent(deck, reviews, deckSourcePath);
  }, [deck, reviews, deckSourcePath]);

  if (!open) return null;

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(aiPromptMarkdown);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = aiPromptMarkdown;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedPrompt(true);
    window.setTimeout(() => setCopiedPrompt(false), 2000);
  };

  const handleCopyJson = async () => {
    const payload = JSON.stringify(deckReviews, null, 2);
    try {
      await navigator.clipboard.writeText(payload);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = payload;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedJson(true);
    window.setTimeout(() => setCopiedJson(false), 2000);
  };

  const handleDownloadMarkdown = () => {
    const blob = new Blob([aiPromptMarkdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `review-${deck.meta.id}-${Date.now()}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const filteredSlides = deck.slides.filter((slide) => {
    const rev = reviewedMap.get(slide.id);
    const hasReview = rev && (rev.rating > 0 || rev.tags.length > 0 || rev.notes.trim().length > 0);

    if (filterMode === 'reviewed') return hasReview;
    if (filterMode === 'unreviewed') return !hasReview;
    if (filterMode === 'low-rating') return rev && rev.rating > 0 && rev.rating <= 3;
    return true;
  });

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <DrawerPanel
        className="drawer-panel review-drawer-panel"
        style={{ width: 'min(760px, 95vw)' }}
        onClick={(e) => e.stopPropagation()}
        aria-label="Presentation Review and Feedback Lab"
      >
        <div className="drawer-header">
          <div className="drawer-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Star size={18} color="#f59e0b" fill="#f59e0b" />
            <span>⭐️ Presentation Review & Feedback Lab</span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void handleCopyPrompt()}
              title="Copy aggregated bulk feedback formatted for AI agent"
            >
              {copiedPrompt ? <Check size={14} /> : <Sparkles size={14} />}
              {copiedPrompt ? 'Copied for AI!' : 'Copy for AI Agent'}
            </button>

            <button
              type="button"
              className="btn btn-icon"
              onClick={onClose}
              title="Close drawer (Esc)"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Sub-header status and bulk actions */}
        <div className="review-drawer-summary">
          <div className="summary-badges">
            <span className="badge">
              Deck: <strong>{deck.meta.title}</strong>
            </span>
            <span className="badge">
              Reviewed: <strong>{deckReviews.length} / {deck.slides.length}</strong> slides
            </span>
            <span className="badge">
              Avg Rating: <strong>{avgRating} ⭐</strong>
            </span>
          </div>

          <div className="summary-actions">
            <button
              type="button"
              className="btn btn-sm"
              onClick={handleDownloadMarkdown}
              title="Download review report as Markdown"
            >
              <Download size={13} /> Download .md
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => void handleCopyJson()}
              title="Copy review ledger as JSON"
            >
              {copiedJson ? <Check size={13} /> : <Copy size={13} />}
              {copiedJson ? 'JSON Copied' : 'Copy JSON'}
            </button>
            {deckReviews.length > 0 && (
              <button
                type="button"
                className={`btn btn-sm btn-danger ${clearConfirm.armed ? 'is-armed' : ''}`}
                onClick={clearConfirm.press}
                title="Clear all reviews for this deck"
              >
                <Trash2 size={13} />{' '}
                {clearConfirm.armed
                  ? `Really clear ${deckReviews.length} review${deckReviews.length === 1 ? '' : 's'}?`
                  : 'Clear'}
              </button>
            )}
          </div>
        </div>

        {/* AI Agent Hand-off Banner */}
        <div className="ai-handoff-banner">
          <div className="banner-left">
            <Sparkles size={16} color="#34d399" />
            <div>
              <div className="banner-title">1-Click Bulk Feedback for AI</div>
              <div className="banner-desc">
                Review slides while presenting, click <strong>"Copy for AI Agent"</strong>, and paste into chat. Antigravity will automatically update your presentation schemas!
              </div>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-sm btn-subtle"
            onClick={() => setShowPromptPreview((v) => !v)}
          >
            {showPromptPreview ? 'Hide Prompt' : 'View AI Prompt'}
          </button>
        </div>

        {/* Optional AI prompt preview */}
        {showPromptPreview && (
          <div className="prompt-preview-container">
            <div className="preview-header">
              <span>Formatted Prompt Output:</span>
              <button
                type="button"
                className="btn btn-xs"
                onClick={() => void handleCopyPrompt()}
              >
                {copiedPrompt ? 'Copied!' : 'Copy'}
              </button>
            </div>
            <pre className="prompt-preview-code">{aiPromptMarkdown}</pre>
          </div>
        )}

        {/* Filter Toolbar */}
        <div className="review-filters-bar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: '#94a3b8' }}>
            <Filter size={13} />
            <span>Filter:</span>
          </div>
          <div className="filter-pill-group">
            <button
              type="button"
              className={`filter-pill ${filterMode === 'all' ? 'active' : ''}`}
              onClick={() => setFilterMode('all')}
            >
              All ({deck.slides.length})
            </button>
            <button
              type="button"
              className={`filter-pill ${filterMode === 'reviewed' ? 'active' : ''}`}
              onClick={() => setFilterMode('reviewed')}
            >
              Reviewed ({deckReviews.length})
            </button>
            <button
              type="button"
              className={`filter-pill ${filterMode === 'unreviewed' ? 'active' : ''}`}
              onClick={() => setFilterMode('unreviewed')}
            >
              Unreviewed ({deck.slides.length - deckReviews.length})
            </button>
            <button
              type="button"
              className={`filter-pill ${filterMode === 'low-rating' ? 'active' : ''}`}
              onClick={() => setFilterMode('low-rating')}
            >
              Needs Work (≤ 3★)
            </button>
          </div>
        </div>

        {/* Slide-by-slide review list */}
        <div className="review-slides-list">
          {filteredSlides.map((slide) => {
            const slideIndex = deck.slides.findIndex((s) => s.id === slide.id);
            const slideNumber = slideIndex + 1;
            const rev = reviewedMap.get(slide.id);
            const rating = rev?.rating || 0;
            const tags = rev?.tags || [];
            const notes = rev?.notes || '';
            const isActive = slideIndex === activeSlideIndex;

            const handleUpdateSlide = (
              newRating: number,
              newTags: ReviewTag[],
              newNotes: string,
            ) => {
              onSaveReview({
                deckId: deck.meta.id,
                deckTitle: deck.meta.title,
                slideId: slide.id,
                slideIndex,
                slideTitle: slide.narrative.title,
                rating: newRating,
                tags: newTags,
                notes: newNotes,
                updatedAtIso: new Date().toISOString(),
              });
            };

            return (
              <div
                key={slide.id}
                className={`review-slide-card ${isActive ? 'is-active-slide' : ''}`}
              >
                <div className="slide-card-header">
                  <div className="slide-card-meta">
                    <span className="slide-number-badge">
                      Slide {slideNumber}
                    </span>
                    <h3 className="slide-card-title">{slide.narrative.title}</h3>
                    {isActive && (
                      <span className="current-badge">On Stage Now</span>
                    )}
                  </div>

                  <div className="slide-card-nav">
                    <button
                      type="button"
                      className="btn btn-xs"
                      onClick={() => onSelectSlide(slideIndex)}
                      title="Jump stage to this slide"
                    >
                      <ExternalLink size={12} /> Jump to slide
                    </button>
                  </div>
                </div>

                {/* Rating stars & quick tag chips */}
                <div className="slide-card-controls">
                  <div className="card-rating">
                    <span className="control-label">Rating:</span>
                    <div className="star-row">
                      {[1, 2, 3, 4, 5].map((starNum) => (
                        <button
                          key={starNum}
                          type="button"
                          className={`star-btn ${starNum <= rating ? 'active' : ''}`}
                          onClick={() =>
                            handleUpdateSlide(
                              rating === starNum ? 0 : starNum,
                              tags,
                              notes,
                            )
                          }
                        >
                          ★
                        </button>
                      ))}
                      {rating > 0 && (
                        <span className="rating-desc">
                          {rating === 5
                            ? '5/5 Excellent'
                            : rating === 4
                              ? '4/5 Good'
                              : rating === 3
                                ? '3/5 Needs Polish'
                                : rating === 2
                                  ? '2/5 Weak'
                                  : '1/5 Poor'}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="card-tags">
                    {STANDARD_REVIEW_TAGS.map((tag) => {
                      const isSelected = tags.includes(tag);
                      return (
                        <button
                          key={tag}
                          type="button"
                          className={`tag-chip ${isSelected ? 'selected' : ''}`}
                          onClick={() => {
                            const nextTags = isSelected
                              ? tags.filter((t) => t !== tag)
                              : [...tags, tag];
                            handleUpdateSlide(rating, nextTags, notes);
                          }}
                        >
                          {isSelected ? '✓ ' : '+ '}
                          {tag}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Free text notes & critique */}
                <div className="slide-card-notes">
                  <textarea
                    className="slide-notes-textarea"
                    rows={2}
                    placeholder="Enter critique, feedback, copy changes, or what to tell the AI..."
                    value={notes}
                    onChange={(e) =>
                      handleUpdateSlide(rating, tags, e.target.value)
                    }
                    onKeyDown={(e) => e.stopPropagation()}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </DrawerPanel>
    </div>
  );
}
