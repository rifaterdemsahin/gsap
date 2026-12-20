import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  MessageSquareText,
  Send,
} from 'lucide-react';
import type {
  PresentationDeck,
  SlideNode,
} from '../schema/presentationSchema';
import { loadPresentationFromUrl } from '../engine/schemaLoader';
import {
  normalizeAudienceAnswer,
  readAudienceMode,
} from '../engine/audienceQuestion';
import { submitAudienceAnswer } from '../services/audienceAnswersApi';
import {
  audienceDraftKey,
  loadAudienceDraft,
  saveAudienceDraft,
  withRetry,
} from '../engine/audienceDraft';

function safeLocalStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

type PageStatus =
  | 'loading'
  | 'ready'
  | 'submitting'
  | 'submitted'
  | 'error';

export function AudienceAnswerPage() {
  const params = useMemo(() => readAudienceMode(window.location.search), []);
  const [deck, setDeck] = useState<PresentationDeck | null>(null);
  const [slide, setSlide] = useState<SlideNode | null>(null);
  const [status, setStatus] = useState<PageStatus>(
    params ? 'loading' : 'error',
  );
  const [error, setError] = useState<string | null>(
    params
      ? null
      : 'This answer link is missing its deck or slide target. Please rescan the QR code.',
  );
  const [formError, setFormError] = useState<string | null>(null);
  const [name, setName] = useState(() => {
    try {
      return window.localStorage.getItem('kineticdeck_answer_name') || '';
    } catch {
      return '';
    }
  });
  const draftKey = params ? audienceDraftKey(params.deckUrl, params.slideId) : null;
  // ux-audience-answer-feedback: unsent drafts survive a reload
  const [answer, setAnswer] = useState(() =>
    draftKey ? loadAudienceDraft(safeLocalStorage(), draftKey) : '',
  );
  const [retrying, setRetrying] = useState(false);
  useEffect(() => {
    if (draftKey) saveAudienceDraft(safeLocalStorage(), draftKey, answer);
  }, [draftKey, answer]);
  const [submitted, setSubmitted] = useState<{
    name: string;
    answer: string;
  } | null>(null);

  useEffect(() => {
    if (!params) return;
    let active = true;

    loadPresentationFromUrl(params.deckUrl)
      .then((result) => {
        if (!active) return;
        const found = result.deck.slides.find(
          (candidate) => candidate.id === params.slideId,
        );
        if (!found) {
          setError(`Question not found for slide "${params.slideId}".`);
          setStatus('error');
          return;
        }
        if (!found.audienceQuestion) {
          setError('This slide does not have an audience question yet.');
          setStatus('error');
          return;
        }
        setDeck(result.deck);
        setSlide(found);
        setStatus('ready');
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : String(err));
        setStatus('error');
      });

    return () => {
      active = false;
    };
  }, [params]);

  const question = slide?.audienceQuestion;
  const maxLength = question?.maxLength ?? 600;

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!deck || !slide || !question) return;

    const normalized = normalizeAudienceAnswer({ name, answer }, maxLength);
    if (!normalized.ok) {
      setFormError(normalized.error);
      return;
    }

    setStatus('submitting');
    setFormError(null);

    try {
      await withRetry(
        () =>
          submitAudienceAnswer({
        deckId: deck.meta.id,
        deckTitle: deck.meta.title,
        slideId: slide.id,
        slideTitle: slide.narrative.title,
        questionId: question.id,
        question: question.prompt,
        name: normalized.value.name,
        answer: normalized.value.answer,
          }),
        { retries: 1, baseDelayMs: 900, onRetry: () => setRetrying(true) },
      );
      setRetrying(false);
      if (draftKey) saveAudienceDraft(safeLocalStorage(), draftKey, '');
      try {
        navigator.vibrate?.(40);
      } catch {
        // Haptics are optional
      }
      try {
        window.localStorage.setItem(
          'kineticdeck_answer_name',
          normalized.value.name,
        );
      } catch {
        // Private mode / storage quota — the submission still succeeded.
      }
      setSubmitted(normalized.value);
      setStatus('submitted');
    } catch (err) {
      setRetrying(false);
      setFormError(
        `${err instanceof Error ? err.message : String(err)} — your answer is saved on this phone, tap Send again.`,
      );
      setStatus('ready');
    }
  };

  const resetForm = () => {
    setSubmitted(null);
    setAnswer('');
    setFormError(null);
    setStatus('ready');
  };

  return (
    <div className="audience-shell" data-accent={slide?.accent ?? 'cyan'}>
      <main className="audience-page">
        <header className="audience-hero">
          <span className="audience-brand">
            <MessageSquareText size={14} /> Cambridge AI Academy · Live Answer
          </span>
          <h1>{deck?.meta.title ?? 'Answer the question'}</h1>
          {slide && <p className="audience-slide-title">{slide.narrative.title}</p>}
        </header>

        {status === 'loading' && (
          <div className="audience-card audience-state">
            <Loader2 size={20} className="spin" />
            <span>Loading the question…</span>
          </div>
        )}

        {status === 'error' && (
          <div className="audience-card audience-state audience-state-error">
            <AlertTriangle size={22} />
            <strong>This link cannot open a question</strong>
            <p>{error}</p>
          </div>
        )}

        {question && (status === 'ready' || status === 'submitting') && (
          <section className="audience-card">
            <span className="audience-kicker">Your turn ✨</span>
            <h2 className="audience-question">{question.prompt}</h2>

            <form className="audience-form" onSubmit={handleSubmit}>
              <label className="field-label" htmlFor="audience-name">
                Your name
              </label>
              <input
                id="audience-name"
                className="text-input"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="e.g. Alex from Cambridge"
                maxLength={80}
                autoComplete="name"
                required
              />

              <label className="field-label" htmlFor="audience-answer">
                Your answer
              </label>
              <textarea
                id="audience-answer"
                className="text-area"
                value={answer}
                onChange={(event) => setAnswer(event.target.value)}
                placeholder={question.placeholder}
                maxLength={maxLength}
                rows={5}
                required
              />
              <div className="audience-char-count">
                {answer.length}/{maxLength}
              </div>

              {formError && (
                <p className="audience-form-error">{formError}</p>
              )}

              <button
                type="submit"
                className="btn btn-primary audience-submit"
                disabled={status === 'submitting'}
              >
                {status === 'submitting' ? (
                  <Loader2 size={16} className="spin" />
                ) : (
                  <Send size={16} />
                )}
                {status === 'submitting'
                  ? retrying
                    ? 'Wi-Fi hiccup, retrying…'
                    : 'Sending…'
                  : 'Send my answer'}
              </button>
            </form>
          </section>
        )}

        {status === 'submitted' && submitted && (
          <section className="audience-card audience-success">
            <CheckCircle2 size={34} />
            <h2 role="status">Sent ✓ Look up at the screen!</h2>
            <p>Thank you, {submitted.name}! 🎉 Your answer will appear on the presenter's screen shortly.</p>
            <blockquote>{submitted.answer}</blockquote>
            <button
              type="button"
              className="btn"
              onClick={resetForm}
            >
              Submit another answer
            </button>
          </section>
        )}

        <footer className="audience-footer">
          Answers are saved securely to Azure Blob Storage · KineticDeck
        </footer>
      </main>
    </div>
  );
}
