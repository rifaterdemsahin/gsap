import { useEffect, useState } from 'react';

interface StartCountdownProps {
  label: string;
  seconds: number;
  startedLabel: string;
}

/**
 * Simplified session-start countdown: label + mm:ss + a thin progress line.
 * Starts as soon as the opening slide mounts.
 */
export function StartCountdown({
  label,
  seconds,
  startedLabel,
}: StartCountdownProps) {
  const [remainingSec, setRemainingSec] = useState(seconds);

  useEffect(() => {
    const deadline = Date.now() + seconds * 1000;
    setRemainingSec(seconds);

    const tick = () => {
      setRemainingSec(
        Math.max(0, Math.ceil((deadline - Date.now()) / 1000)),
      );
    };
    tick();
    const timer = window.setInterval(tick, 250);
    return () => window.clearInterval(timer);
  }, [seconds]);

  const isLive = remainingSec === 0;
  const minutes = Math.floor(remainingSec / 60);
  const secondsPart = remainingSec % 60;
  const clock = `${String(minutes).padStart(2, '0')}:${String(secondsPart).padStart(2, '0')}`;
  const progress = Math.max(0, Math.min(1, remainingSec / seconds)) * 100;

  return (
    <div
      className={`start-countdown ${isLive ? 'is-live' : ''}`}
      data-start-countdown
    >
      <span className="start-countdown-label">
        {isLive ? startedLabel : label}
      </span>
      {!isLive && <span className="start-countdown-clock">{clock}</span>}
      <div className="start-countdown-track" aria-hidden="true">
        <div
          className="start-countdown-fill"
          style={{ width: `${progress}%` }}
        />
      </div>
    </div>
  );
}
