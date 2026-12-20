import { useEffect, useRef, useState } from 'react';
import { animateQuestionSpotlight } from '../engine/gsapOrchestrator';
import { Sparkles, X, Send } from 'lucide-react';

interface QuestionSpotlightOverlayProps {
  open: boolean;
  currentSlideTitle: string;
  onAskAndShow: (questionText: string, askedBy: string) => Promise<void>;
  onClose: () => void;
}

/**
 * Dramatic GSAP-animated Big Question Mark overlay triggered by pressing 'X'
 * (instructor question).
 * Displays a stage-readable giant ❓ emblem and lets the presenter type a live
 * question for discussion or immediately synthesize & inject an LLM 'Show' detour.
 */
export function QuestionSpotlightOverlay({
  open,
  currentSlideTitle,
  onAskAndShow,
  onClose,
}: QuestionSpotlightOverlayProps) {
  const [questionText, setQuestionText] = useState('');
  const [askedBy, setAskedBy] = useState('Audience');
  const [generating, setGenerating] = useState(false);

  const backdropRef = useRef<HTMLDivElement | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const markRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!open) return;

    const cleanupAnimation = animateQuestionSpotlight(
      backdropRef.current,
      cardRef.current,
      markRef.current,
    );

    const focusTimer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 120);

    return () => {
      window.clearTimeout(focusTimer);
      cleanupAnimation();
    };
  }, [open]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = questionText.trim();
    if (!trimmed || generating) return;
    setGenerating(true);
    try {
      await onAskAndShow(trimmed, askedBy.trim() || 'Audience');
      setQuestionText('');
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div
      ref={backdropRef}
      className="question-spotlight-overlay"
      onClick={onClose}
    >
      <div
        ref={cardRef}
        className="question-spotlight-card"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          className="btn question-spotlight-close"
          onClick={onClose}
          title="Close Question Spotlight (X or Esc)"
        >
          <X size={16} /> Close
        </button>

        <div ref={markRef} className="question-giant-mark" aria-hidden="true">
          ?
        </div>

        <div className="question-spotlight-eyebrow">
          🎤 LIVE AUDIENCE QUESTION · GROUNDED ON “{currentSlideTitle}”
        </div>

        <form onSubmit={handleSubmit} className="question-spotlight-form">
          <textarea
            ref={inputRef}
            className="question-spotlight-input"
            rows={2}
            value={questionText}
            onChange={(e) => setQuestionText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
              }
              if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                e.preventDefault();
                void handleSubmit(e);
              }
            }}
            placeholder="❓ Type your question for the room..."
          />

          <div className="question-spotlight-footer">
            <input
              className="text-input"
              style={{ maxWidth: 220 }}
              value={askedBy}
              onChange={(e) => setAskedBy(e.target.value)}
              placeholder="Asked by (optional)"
            />

            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <button
                type="submit"
                className="btn btn-amber"
                disabled={!questionText.trim() || generating}
                style={{ padding: '10px 18px', fontSize: 14 }}
              >
                {generating ? (
                  <>
                    <Sparkles size={15} /> Synthesizing Live Show...
                  </>
                ) : (
                  <>
                    <Send size={15} /> 🚀 Synthesize & Show Live Answer
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
