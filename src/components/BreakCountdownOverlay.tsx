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
 * Configurable break "slide" shown with W (typically right after the
 * blackout curtain with C). Includes a live countdown, +/- minute controls,
 * and GSAP entrance.
 */
export function BreakCountdownOverlay({
  active,
  durationSec = 300,
  onDismiss,
}: BreakCountdownOverlayProps) {
  const [totalSec, setTotalSec] = useState(durationSec);
  const [deadlineMs, setDeadlineMs] = useState<number>(0);
  const [remainingSec, setRemainingSec] = useState(durationSec);
  const cardRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!active) return;
    const nextTotal = durationSec;
    const deadline = Date.now() + nextTotal * 1000;
    setTotalSec(nextTotal);
    setDeadlineMs(deadline);
    setRemainingSec(nextTotal);
  }, [active, durationSec]);

  useEffect(() => {
    if (!active || !deadlineMs) return;

    const tick = () => {
      setRemainingSec(
        Math.max(0, Math.ceil((deadlineMs - Date.now()) / 1000)),
      );
    };
    tick();
    const timer = window.setInterval(tick, 250);
    return () => window.clearInterval(timer);
  }, [active, deadlineMs]);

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

  const adjustMinutes = (deltaMin: number) => {
    const deltaMs = deltaMin * 60 * 1000;
    const now = Date.now();
    const base = Math.max(now, deadlineMs);
    const nextDeadline = Math.max(now + 10_000, base + deltaMs);
    const nextRemaining = Math.max(0, Math.ceil((nextDeadline - now) / 1000));
    setDeadlineMs(nextDeadline);
    setRemainingSec(nextRemaining);
    setTotalSec((prev) => Math.max(nextRemaining, prev + deltaMin * 60));
  };

  const setMinutesPreset = (mins: number) => {
    const secs = mins * 60;
    setTotalSec(secs);
    setDeadlineMs(Date.now() + secs * 1000);
    setRemainingSec(secs);
  };

  const minutes = Math.floor(remainingSec / 60);
  const seconds = remainingSec % 60;
  const clock = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  const progress = Math.max(0, Math.min(1, totalSec > 0 ? remainingSec / totalSec : 0));
  const endLabel = deadlineMs
    ? new Date(deadlineMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : '';
  const activeMins = Math.max(1, Math.round(totalSec / 60));

  return (
    <div
      className="break-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Break countdown timer"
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
          <Coffee size={14} /> Break time · {activeMins} minute{activeMins === 1 ? '' : 's'}
        </span>
        <h2>☕ Break Countdown</h2>
        <p className="break-copy">
          Stretch, grab a drink, and be back at <strong>{endLabel}</strong>.
          We restart right on time.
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

        <div
          className="start-countdown-controls"
          data-break-item
          role="group"
          aria-label="Adjust break duration"
          style={{ justifyContent: 'center', marginBottom: 14 }}
        >
          <button
            type="button"
            className="start-cd-btn"
            onClick={() => adjustMinutes(-1)}
            title="Remove 1 minute"
          >
            −1m
          </button>
          {[2, 5, 10, 15].map((m) => (
            <button
              key={m}
              type="button"
              className={`start-cd-btn ${activeMins === m ? 'active' : ''}`}
              onClick={() => setMinutesPreset(m)}
            >
              {m}m
            </button>
          ))}
          <button
            type="button"
            className="start-cd-btn"
            onClick={() => adjustMinutes(1)}
            title="Add 1 minute"
          >
            +1m
          </button>
          <button
            type="button"
            className="start-cd-btn"
            onClick={() => setMinutesPreset(activeMins)}
            title="Restart timer"
          >
            ↻
          </button>
        </div>

        <div className="break-rules" data-break-item>
          <span>⏱️ Back at {endLabel}</span>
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
