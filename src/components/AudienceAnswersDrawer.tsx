import { useCallback, useEffect, useRef, useState } from 'react';
import { useTwoStepConfirm } from '../hooks/useTwoStepConfirm';
import { findNewAnswerIds, formatRefreshAge } from '../engine/answersFeed';
import {
  AlertTriangle,
  Loader2,
  MessageSquareText,
  Play,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import type { SlideNode } from '../schema/presentationSchema';
import {
  fetchAudienceAnswers,
  clearAudienceAnswers,
  type AudienceAnswerRecord,
} from '../services/audienceAnswersApi';
import { GsapOrchestrator } from '../engine/gsapOrchestrator';
import { DrawerPanel } from './DrawerPanel';

interface AudienceAnswersDrawerProps {
  open: boolean;
  deckId: string;
  deckTitle: string;
  slide: SlideNode;
  onClose: () => void;
}

function formatAnswerTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function AudienceAnswersDrawer({
  open,
  deckId,
  deckTitle,
  slide,
  onClose,
}: AudienceAnswersDrawerProps) {
  const question = slide.audienceQuestion;
  const [answers, setAnswers] = useState<AudienceAnswerRecord[]>([]);
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>(
    'idle',
  );
  const [error, setError] = useState<string | null>(null);
  const [configured, setConfigured] = useState(true);
  const [clearing, setClearing] = useState(false);
  const listRef = useRef<HTMLDivElement | null>(null);
  // ux-answers-live-indicator
  const [lastRefreshMs, setLastRefreshMs] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [newIds, setNewIds] = useState<string[]>([]);
  const seenIdsRef = useRef<Set<string> | null>(null);
  const newIdsRef = useRef<string[]>([]);

  // The "+N new" badge fades out 15s after the last batch arrived.
  useEffect(() => {
    if (newIds.length === 0) return;
    const t = window.setTimeout(() => {
      newIdsRef.current = [];
      setNewIds([]);
    }, 15000);
    return () => window.clearTimeout(t);
  }, [newIds]);
  const orchestratorRef = useRef<GsapOrchestrator | null>(null);

  const load = useCallback(
    async (options?: { silent?: boolean; signal?: AbortSignal }) => {
      if (!question) return;
      if (!options?.silent) {
        setStatus('loading');
        setError(null);
      }
      try {
        const result = await fetchAudienceAnswers(
          deckId,
          slide.id,
          options?.signal,
        );
        const fresh = findNewAnswerIds(seenIdsRef.current, result.answers);
        seenIdsRef.current = new Set(result.answers.map((a) => a.id));
        if (fresh.length > 0) {
          newIdsRef.current = fresh;
          setNewIds(fresh);
        }
        setLastRefreshMs(Date.now());
        setAnswers(result.answers);
        setConfigured(result.configured);
        setStatus('ready');
        setError(null);
      } catch (err) {
        if (options?.signal?.aborted) return;
        setError(err instanceof Error ? err.message : String(err));
        setStatus('error');
      }
    },
    [deckId, question, slide.id],
  );

  useEffect(() => {
    if (!open) return;
    const tick = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(tick);
  }, [open]);

  // Reset the "new" baseline when the drawer closes or the slide changes.
  useEffect(() => {
    if (open) return;
    seenIdsRef.current = null;
    newIdsRef.current = [];
    setNewIds([]);
    setLastRefreshMs(null);
  }, [open, slide.id]);

  useEffect(() => {
    if (!open || !question) return;
    const controller = new AbortController();
    void load({ signal: controller.signal });
    const timer = window.setInterval(() => {
      if (!controller.signal.aborted) {
        void load({ silent: true, signal: controller.signal });
      }
    }, 8000);
    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, [open, question, load]);

  // Animate the answer cards whenever the count changes or the drawer opens.
  useEffect(() => {
    const el = listRef.current;
    if (!open || !el) return;

    if (!orchestratorRef.current) {
      orchestratorRef.current = new GsapOrchestrator();
    }
    orchestratorRef.current.bindContainer(el);
    // Only the new cards animate once the drawer is already showing answers.
    orchestratorRef.current.playAnswerCascade(
      el,
      newIdsRef.current.length > 0
        ? '[data-answer-card][data-new-answer]'
        : '[data-answer-card]',
    );

    return () => {
      orchestratorRef.current?.dispose();
      orchestratorRef.current = null;
    };
  }, [open, answers.length, slide.id]);

  const replayReveal = () => {
    const el = listRef.current;
    if (!el) return;
    if (!orchestratorRef.current) {
      orchestratorRef.current = new GsapOrchestrator();
      orchestratorRef.current.bindContainer(el);
    }
    orchestratorRef.current.playAnswerCascade(el);
  };

  const handleClear = async () => {
    setClearing(true);
    try {
      await clearAudienceAnswers(deckId, slide.id);
      setAnswers([]);
      setStatus('ready');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setClearing(false);
    }
  };

  // ux-native-confirm: inline two-step instead of a blocking window.confirm()
  const clearConfirm = useTwoStepConfirm(() => void handleClear());

  if (!open) return null;

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <DrawerPanel className="drawer-panel" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-header">
          <div className="drawer-title">
            <MessageSquareText size={18} color="#34d399" />
            Audience Answers
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className="btn"
              onClick={replayReveal}
              disabled={answers.length === 0}
              title="Replay the GSAP answer reveal animation"
            >
              <Play size={14} /> Reveal
            </button>
            <button
              type="button"
              className={`btn btn-danger ${clearConfirm.armed ? 'tone-warning is-armed' : ''}`}
              onClick={clearConfirm.press}
              disabled={answers.length === 0 || clearing}
              title="Clear all answers for this slide from Azure storage"
              style={{ color: '#fb7185', borderColor: 'rgba(251, 113, 133, 0.4)' }}
            >
              <Trash2 size={14} />{' '}
              {clearing
                ? 'Clearing...'
                : clearConfirm.armed
                  ? `Really clear ${answers.length} answer${answers.length === 1 ? '' : 's'}?`
                  : 'Clear'}
            </button>
            <button type="button" className="btn" onClick={() => void load()}>
              <RefreshCw size={14} />
            </button>
            <button type="button" className="btn" onClick={onClose}>
              <X size={15} />
            </button>
          </div>
        </div>

        <div className="drawer-body">
          <div className="answer-question-summary">
            <span className="field-label" style={{ marginBottom: 0 }}>
              {deckTitle}
            </span>
            <p className="answer-question-prompt">
              {question
                ? question.prompt
                : 'This slide does not have an audience question yet.'}
            </p>
            <div className="answer-meta-row">
              <span className="badge">{slide.id}</span>
              <span className="badge">{answers.length} response{answers.length === 1 ? '' : 's'}</span>
              {question && (
                <span
                  className={`badge live-chip ${status === 'error' ? 'is-offline' : ''}`}
                  role="status"
                  aria-live="polite"
                >
                  <span className="live-dot" aria-hidden="true" />
                  {status === 'error' ? 'Offline' : 'Live'} · {formatRefreshAge(lastRefreshMs, nowMs)}
                </span>
              )}
              {newIds.length > 0 && (
                <span className="badge new-answers-badge">+{newIds.length} new</span>
              )}
              {status === 'loading' && (
                <span className="badge">
                  <Loader2 size={11} className="spin" /> loading
                </span>
              )}
              {!configured && (
                <span className="badge badge-warning">Azure not configured</span>
              )}
            </div>
          </div>

          {error && (
            <div className="callout-card tone-warning">
              <div className="callout-title">
                <AlertTriangle size={14} /> Could not load answers
              </div>
              <p className="callout-body">{error}</p>
            </div>
          )}

          {!question && (
            <p className="answer-empty">
              Add an <code>audienceQuestion</code> to this slide in the YAML deck
              to collect answers.
            </p>
          )}

          {question && answers.length === 0 && status !== 'error' && (
            <p className="answer-empty">
              No answers yet. Point the audience at the QR code on this slide —
              responses appear here automatically.
            </p>
          )}

          <div className="answer-list" ref={listRef}>
            {answers.map((answer) => (
              <article
                key={answer.id}
                className={`answer-card ${newIds.includes(answer.id) ? 'is-new' : ''}`}
                data-answer-card
                data-new-answer={newIds.includes(answer.id) ? '' : undefined}
              >
                <div className="answer-card-head">
                  <span className="answer-author">{answer.name}</span>
                  <span className="answer-time">
                    {formatAnswerTime(answer.createdAtIso)}
                  </span>
                </div>
                <p className="answer-text">{answer.answer}</p>
              </article>
            ))}
          </div>
        </div>
      </DrawerPanel>
    </div>
  );
}
