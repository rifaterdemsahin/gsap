import { useEffect, useState } from 'react';
import { Star, MessageSquareQuote, ChevronUp, ChevronDown, Copy, Check, Sparkles } from 'lucide-react';
import {
  STANDARD_REVIEW_TAGS,
  type ReviewTag,
  type SlideReview,
} from '../engine/reviewStore';

interface QuickReviewBarProps {
  deckId: string;
  deckTitle: string;
  slideId: string;
  slideIndex: number;
  slideTitle: string;
  totalSlides: number;
  currentReview?: SlideReview;
  reviewedCount: number;
  onSaveReview: (review: SlideReview) => void;
  onOpenFullDrawer: () => void;
  onCopyForAi: () => Promise<void>;
  copiedForAi: boolean;
}

export function QuickReviewBar({
  deckId,
  deckTitle,
  slideId,
  slideIndex,
  slideTitle,
  totalSlides,
  currentReview,
  reviewedCount,
  onSaveReview,
  onOpenFullDrawer,
  onCopyForAi,
  copiedForAi,
}: QuickReviewBarProps) {
  const [expanded, setExpanded] = useState(false);
  const [rating, setRating] = useState<number>(currentReview?.rating || 0);
  const [tags, setTags] = useState<ReviewTag[]>(currentReview?.tags || []);
  const [notes, setNotes] = useState<string>(currentReview?.notes || '');

  // Synchronize internal state whenever presenter changes slide
  useEffect(() => {
    setRating(currentReview?.rating || 0);
    setTags(currentReview?.tags || []);
    setNotes(currentReview?.notes || '');
  }, [slideId, currentReview]);

  const handleUpdate = (
    newRating: number,
    newTags: ReviewTag[],
    newNotes: string,
  ) => {
    setRating(newRating);
    setTags(newTags);
    setNotes(newNotes);

    onSaveReview({
      deckId,
      deckTitle,
      slideId,
      slideIndex,
      slideTitle,
      rating: newRating,
      tags: newTags,
      notes: newNotes,
      updatedAtIso: new Date().toISOString(),
    });
  };

  const handleToggleTag = (tag: ReviewTag) => {
    const nextTags = tags.includes(tag)
      ? tags.filter((t) => t !== tag)
      : [...tags, tag];
    handleUpdate(rating, nextTags, notes);
  };

  const handleRatingChange = (newRating: number) => {
    const targetRating = rating === newRating ? 0 : newRating;
    handleUpdate(targetRating, tags, notes);
  };

  return (
    <aside
      className={`quick-review-bar ${expanded ? 'is-expanded' : 'is-collapsed'}`}
      aria-label="Presentation Slide Review"
    >
      {!expanded ? (
        <button
          type="button"
          className="quick-review-pill"
          onClick={() => setExpanded(true)}
          title="Open slide review bar (Shortcut: F)"
        >
          <span className="pill-icon">
            <Star
              size={14}
              className={rating > 0 ? 'star-filled' : 'star-outline'}
            />
          </span>
          <span className="pill-text">
            Review Slide {slideIndex + 1}/{totalSlides}
          </span>
          {reviewedCount > 0 && (
            <span className="pill-badge">{reviewedCount} reviewed</span>
          )}
          <ChevronUp size={14} />
        </button>
      ) : (
        <div className="quick-review-panel">
          <div className="review-panel-top">
            <div className="review-slide-info">
              <span className="review-slide-badge">
                Slide {slideIndex + 1}/{totalSlides}
              </span>
              <span className="review-slide-title" title={slideTitle}>
                {slideTitle}
              </span>
            </div>

            <div className="review-panel-actions">
              <button
                type="button"
                className="btn btn-sm btn-subtle"
                onClick={() => void onCopyForAi()}
                title="Copy full presentation review for AI"
              >
                {copiedForAi ? <Check size={12} /> : <Copy size={12} />}
                {copiedForAi ? 'Copied for AI!' : 'Copy for AI'}
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={onOpenFullDrawer}
                title="Open full review ledger drawer (F)"
              >
                <MessageSquareQuote size={12} />
                Review Hub (F)
              </button>
              <button
                type="button"
                className="btn btn-sm btn-icon"
                onClick={() => setExpanded(false)}
                title="Minimize review bar"
              >
                <ChevronDown size={14} />
              </button>
            </div>
          </div>

          <div className="review-panel-controls">
            {/* 5-Star Rating */}
            <div className="rating-selector">
              <span className="control-label">Rating:</span>
              <div className="star-row">
                {[1, 2, 3, 4, 5].map((starNum) => (
                  <button
                    key={starNum}
                    type="button"
                    className={`star-btn ${starNum <= rating ? 'active' : ''}`}
                    onClick={() => handleRatingChange(starNum)}
                    aria-label={`Rate ${starNum} star`}
                  >
                    ★
                  </button>
                ))}
                {rating > 0 && (
                  <span className="rating-desc">
                    {rating === 5
                      ? 'Exceptional'
                      : rating === 4
                        ? 'Solid'
                        : rating === 3
                          ? 'Needs Polish'
                          : rating === 2
                            ? 'Problematic'
                            : 'Rework'}
                  </span>
                )}
              </div>
            </div>

            {/* Quick Tag Chips */}
            <div className="tag-chips-row">
              {STANDARD_REVIEW_TAGS.slice(0, 6).map((tag) => (
                <button
                  key={tag}
                  type="button"
                  className={`tag-chip ${tags.includes(tag) ? 'selected' : ''}`}
                  onClick={() => handleToggleTag(tag)}
                >
                  {tags.includes(tag) ? '✓ ' : '+ '}
                  {tag}
                </button>
              ))}
            </div>
          </div>

          {/* Review note input */}
          <div className="review-input-row">
            <input
              type="text"
              className="review-note-input"
              placeholder="Critique or fix for AI (e.g. 'Too dense, make into 2 columns with diagram')..."
              value={notes}
              onChange={(e) => handleUpdate(rating, tags, e.target.value)}
              onKeyDown={(e) => e.stopPropagation()} // Prevent slide advance when typing space/enter
            />
            {notes.trim() && (
              <span className="save-status">
                <Sparkles size={11} color="#34d399" /> Saved
              </span>
            )}
          </div>
        </div>
      )}
    </aside>
  );
}
