import { useEffect, useRef, useState } from 'react';
import { Coffee, X } from 'lucide-react';
import { GsapOrchestrator } from '../engine/gsapOrchestrator';

interface BreakCountdownOverlayProps {
  active: boolean;
  durationSec?: number;
  onDismiss: () => void;
}

const RING_RADIUS = 84;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

/**
 * Five-minute break "slide" shown with W (typically right after the
 * blackout curtain with C). Includes a live countdown + GSAP entrance.
 */
export function BreakCountdownOverlay({
  active,
  durationSec = 300,
  onDismiss,
}: BreakCountdownOverlayProps) {
  const [remainingSec, setRemainingSec] = useState(durationSec);
  const [endsAt, setEndsAt] = useState<Date | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!active) return;

    const deadline = Date.now() + durationSec * 1000;
    setEndsAt(new Date(deadline));
    setRemainingSec(durationSec);

    const tick = () => {
      setRemainingSec(
        Math.max(0, Math.ceil((deadline - Date.now()) / 1000)),
      );
    };
    tick();
    const timer = window.setInterval(tick, 250);
    return () => window.clearInterval(timer);
  }, [active, durationSec]);

  useEffect(() => {
    if (!active || !cardRef.current) return;

    const orchestrator = new GsapOrchestrator();
    orchestrator.bindContainer(cardRef.current);
    orchestrator.playBreakEntrance(cardRef.current);

    return () => {
      orchestrator.dispose();
    };
  }, [active]);

  if (!active) return null;

  const minutes = Math.floor(remainingSec / 60);
  const seconds = remainingSec % 60;
  const clock = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  const progress = Math.max(0, Math.min(1, remainingSec / durationSec));
  const endLabel = endsAt
    ? endsAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : '';

  return (
    <div
      className="break-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Five minute break"
      onClick={onDismiss}
    >
      <div
        ref={cardRef}
        className="break-card"
        data-break-card
        onClick={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          className="break-close"
          onClick={onDismiss}
          title="Return to the session (W or Escape)"
        >
          <X size={16} />
        </button>

        <span className="break-eyebrow">
          <Coffee size={14} /> Break time · only 5 minutes
        </span>
        <h2>☕ Five-Minute Break</h2>
        <p className="break-copy">
          Stretch, grab a drink, and be back at <strong>{endLabel}</strong>.
          It is only <strong>5 minutes</strong> — we restart right on time.
        </p>

        <div className="break-ring" data-break-item>
          <svg viewBox="0 0 200 200" width="200" height="200" aria-hidden="true">
            <circle
              className="break-ring-track"
              cx="100"
              cy="100"
              r={RING_RADIUS}
            />
            <circle
              className="break-ring-fill"
              cx="100"
              cy="100"
              r={RING_RADIUS}
              style={{
                strokeDasharray: RING_CIRCUMFERENCE,
                strokeDashoffset: RING_CIRCUMFERENCE * (1 - progress),
              }}
            />
          </svg>
          <div className="break-clock-wrap">
            <span className="break-clock">{clock}</span>
            <span className="break-clock-label">
              {remainingSec === 0 ? "Time's up — welcome back!" : 'remaining'}
            </span>
          </div>
        </div>

        <div className="break-rules" data-break-item>
          <span>⏱️ Only 5 minutes</span>
          <span>☕ Grab a drink</span>
          <span>🚀 Back to the session</span>
        </div>

        <button
          type="button"
          className="btn btn-emerald"
          onClick={onDismiss}
          data-break-item
        >
          Back early · W
        </button>
      </div>
    </div>
  );
}
