import { useState } from 'react';
import { Check, Copy, QrCode, Smartphone } from 'lucide-react';
import type { AudienceQuestion } from '../engine/audienceQuestion';
import { buildAudienceAnswerUrl } from '../engine/audienceQuestion';
import { QrCodeBadge } from './QrCodeBadge';

interface AudienceQuestionPanelProps {
  question: AudienceQuestion;
  slideId: string;
  deckUrl: string;
}

function resolveAnswerUrl(deckUrl: string, slideId: string): string {
  const absoluteDeckUrl = new URL(deckUrl, window.location.href).toString();
  return buildAudienceAnswerUrl({
    origin: window.location.origin,
    pathname: window.location.pathname,
    deckUrl: absoluteDeckUrl,
    slideId,
  });
}

export function AudienceQuestionPanel({
  question,
  slideId,
  deckUrl,
}: AudienceQuestionPanelProps) {
  const [copied, setCopied] = useState(false);
  const answerUrl = resolveAnswerUrl(deckUrl, slideId);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(answerUrl);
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
          <QrCode size={13} /> Audience Question · {question.id}
        </span>
        <p className="audience-question-prompt">{question.prompt}</p>
        <div className="audience-question-link-row">
          <Smartphone size={13} />
          <span className="audience-question-link">{answerUrl}</span>
          <button
            type="button"
            className="btn audience-question-copy-btn"
            onClick={() => void handleCopy()}
            title="Copy the audience answer link"
          >
            {copied ? <Check size={13} /> : <Copy size={13} />}
            <span>{copied ? 'Copied' : 'Copy link'}</span>
          </button>
        </div>
      </div>
      <QrCodeBadge
        payload={answerUrl}
        label="📱 Scan to answer"
        caption="Name + your answer"
      />
    </section>
  );
}
