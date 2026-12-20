import { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, QrCode, Smartphone, X } from 'lucide-react';
import type { AudienceQuestion } from '../engine/audienceQuestion';
import { QrCodeBadge } from './QrCodeBadge';

const QUIZ_TIME_URL = 'https://ahaslides-question-time-mobile.fly.dev/quiz.html';
const CURRENT_QUESTION_URL =
  'https://ahaslides-question-time-mobile.fly.dev/currentquestion.html';

interface AudienceQuestionPanelProps {
  question?: AudienceQuestion;
  slideId?: string;
  deckUrl?: string;
  onClose?: () => void;
}

export function AudienceQuestionPanel({
  onClose,
}: AudienceQuestionPanelProps) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!onClose) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(QUIZ_TIME_URL);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Quiz Time — Live Question"
      onClick={() => onClose?.()}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9200,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 20,
        background: 'rgba(2, 6, 23, 0.82)',
        backdropFilter: 'blur(8px)',
        WebkitBackdropFilter: 'blur(8px)',
      }}
    >
      <section
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 'min(1160px, 96vw)',
          height: 'min(820px, 90vh)',
          borderRadius: 18,
          background: 'rgba(10, 15, 28, 0.97)',
          border: '1px solid rgba(34, 211, 238, 0.38)',
          boxShadow: '0 28px 80px rgba(0, 0, 0, 0.65)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            padding: '14px 18px',
            borderBottom: '1px solid rgba(148, 163, 184, 0.18)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <QrCode size={18} color="#22d3ee" />
            <strong style={{ fontSize: 16, color: '#f8fafc' }}>
              🧠 Quiz Time — Live Question
            </strong>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <a
              href={CURRENT_QUESTION_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="btn"
              style={{ textDecoration: 'none', fontSize: 12 }}
            >
              <ExternalLink size={13} /> Open Question
            </a>
            {onClose && (
              <button
                type="button"
                className="btn"
                onClick={onClose}
                aria-label="Close Quiz Time modal"
              >
                <X size={16} />
              </button>
            )}
          </div>
        </div>

        <div
          style={{
            flex: 1,
            display: 'grid',
            gridTemplateColumns: 'minmax(260px, 320px) 1fr',
            gap: 0,
            minHeight: 0,
          }}
        >
          <div
            style={{
              padding: 22,
              borderRight: '1px solid rgba(148, 163, 184, 0.16)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 14,
              textAlign: 'center',
              background: 'rgba(2, 6, 23, 0.45)',
            }}
          >
            <QrCodeBadge
              payload={QUIZ_TIME_URL}
              label="🧠 Scan to Join"
              caption="Use your phone & register name"
            />
            <p style={{ margin: 0, fontSize: 13.5, color: '#e2e8f0', lineHeight: 1.45 }}>
              Quiz Time! Scan the QR code on your mobile phone, register with your name, and answer live.
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, width: '100%' }}>
              <a
                href={QUIZ_TIME_URL}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  fontSize: 11.5,
                  color: '#67e8f9',
                  wordBreak: 'break-all',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 5,
                }}
              >
                <Smartphone size={13} /> {QUIZ_TIME_URL}
              </a>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void handleCopy()}
              >
                {copied ? <Check size={14} /> : <Copy size={14} />}
                <span>{copied ? 'Link Copied!' : 'Copy Quiz Link'}</span>
              </button>
            </div>
          </div>

          <div style={{ position: 'relative', background: '#050914', minHeight: 0 }}>
            <iframe
              src={CURRENT_QUESTION_URL}
              title="Live Current Question"
              style={{
                width: '100%',
                height: '100%',
                border: 'none',
                background: '#050914',
              }}
              allow="clipboard-write; fullscreen"
            />
          </div>
        </div>
      </section>
    </div>
  );
}
