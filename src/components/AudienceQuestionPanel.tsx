import { useState } from 'react';
import { Check, Copy, QrCode, Smartphone } from 'lucide-react';
import type { AudienceQuestion } from '../engine/audienceQuestion';
import { QrCodeBadge } from './QrCodeBadge';

const QUIZ_TIME_URL = 'https://ahaslides-question-time-mobile.fly.dev/quiz.html';

interface AudienceQuestionPanelProps {
  question: AudienceQuestion;
  slideId: string;
  deckUrl: string;
}

export function AudienceQuestionPanel({
  question,
}: AudienceQuestionPanelProps) {
  const [copied, setCopied] = useState(false);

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
    <section className="audience-question-panel" data-audience-question>
      <div className="audience-question-copy">
        <span className="audience-question-eyebrow">
          <QrCode size={13} /> 🧠 Quiz Time
        </span>
        <p className="audience-question-prompt">
          Quiz Time! Scan the QR code on your mobile phone, register with your name, and answer live.
        </p>
        <p style={{ fontSize: 13, color: 'var(--text-secondary)', margin: 0 }}>
          {question.prompt}
        </p>
        <div className="audience-question-link-row">
          <Smartphone size={13} />
          <a
            href={QUIZ_TIME_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="audience-question-link"
            style={{ color: '#67e8f9', textDecoration: 'underline' }}
          >
            {QUIZ_TIME_URL}
          </a>
          <button
            type="button"
            className="btn audience-question-copy-btn"
            onClick={() => void handleCopy()}
            title="Copy the Quiz Time link"
          >
            {copied ? <Check size={13} /> : <Copy size={13} />}
            <span>{copied ? 'Copied' : 'Copy link'}</span>
          </button>
        </div>
      </div>
      <QrCodeBadge
        payload={QUIZ_TIME_URL}
        label="🧠 Quiz Time"
        caption="Scan on phone & register name"
      />
    </section>
  );
}
