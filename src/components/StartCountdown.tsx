import { useEffect, useState } from 'react';

interface StartCountdownProps {
  label: string;
  seconds: number;
  startedLabel: string;
}

/**
 * Simplified session-start countdown with presenter controls to adjust the
 * start duration (defaults to the schema value, typically 5 minutes).
 */
export function StartCountdown({
  label,
  seconds,
  startedLabel,
}: StartCountdownProps) {
  const [durationSec, setDurationSec] = useState(seconds);
  const [remainingSec, setRemainingSec] = useState(seconds);
  const [resetEpoch, setResetEpoch] = useState(0);

  useEffect(() => {
    setDurationSec(seconds);
    setRemainingSec(seconds);
  }, [seconds]);

  useEffect(() => {
    const deadline = Date.now() + durationSec * 1000;
    setRemainingSec(durationSec);

    const tick = () => {
      setRemainingSec(
        Math.max(0, Math.ceil((deadline - Date.now()) / 1000)),
      );
    };
    tick();
    const timer = window.setInterval(tick, 250);
    return () => window.clearInterval(timer);
  }, [durationSec, resetEpoch]);

  const setMinutes = (mins: number) => {
    const clamped = Math.max(1, Math.min(60, Math.round(mins)));
    setDurationSec(clamped * 60);
    setResetEpoch((n) => n + 1);
  };

  const adjustMinutes = (delta: number) => {
    const nextMins = Math.max(1, Math.min(60, Math.round(durationSec / 60) + delta));
    setDurationSec(nextMins * 60);
    setResetEpoch((n) => n + 1);
  };

  const isLive = remainingSec === 0;
  const minutes = Math.floor(remainingSec / 60);
  const secondsPart = remainingSec % 60;
  const clock = `${String(minutes).padStart(2, '0')}:${String(secondsPart).padStart(2, '0')}`;
  const progress = Math.max(0, Math.min(1, durationSec > 0 ? remainingSec / durationSec : 0)) * 100;
  const activeMins = Math.round(durationSec / 60);

  return (
    <div
      className={`start-countdown ${isLive ? 'is-live' : ''}`}
      data-start-countdown
    >
      <div className="start-countdown-row">
        <span className="start-countdown-label">
          {isLive ? startedLabel : label}
        </span>
        {!isLive && <span className="start-countdown-clock">{clock}</span>}
      </div>

      <div className="start-countdown-track" aria-hidden="true">
        <div
          className="start-countdown-fill"
          style={{ width: `${progress}%` }}
        />
      </div>

      <div
        className="start-countdown-controls"
        onClick={(e) => e.stopPropagation()}
        role="group"
        aria-label="Adjust session start countdown"
      >
        <button
          type="button"
          className="start-cd-btn"
          onClick={() => adjustMinutes(-1)}
          title="Decrease by 1 minute"
        >
          -1m
        </button>
        {[2, 5, 10].map((m) => (
          <button
            key={m}
            type="button"
            className={`start-cd-btn ${activeMins === m ? 'active' : ''}`}
            onClick={() => setMinutes(m)}
          >
            {m}m
          </button>
        ))}
        <button
          type="button"
          className="start-cd-btn"
          onClick={() => adjustMinutes(1)}
          title="Increase by 1 minute"
        >
          +1m
        </button>
        <input
          type="number"
          min={1}
          max={60}
          value={activeMins}
          aria-label="Custom start minutes"
          className="start-cd-input"
          onChange={(e) => {
            const val = Number(e.target.value);
            if (Number.isFinite(val) && val >= 1 && val <= 60) {
              setMinutes(val);
            }
          }}
        />
        <span className="start-cd-unit">min</span>
        <button
          type="button"
          className="start-cd-btn"
          onClick={() => setResetEpoch((n) => n + 1)}
          title="Restart countdown"
        >
          ↻
        </button>
      </div>
    </div>
  );
}
