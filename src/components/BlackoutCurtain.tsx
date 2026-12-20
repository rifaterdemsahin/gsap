import { useEffect, useRef, useState } from 'react';
import { animateBlackoutCurtain } from '../engine/gsapOrchestrator';
import { EyeOff } from 'lucide-react';

interface BlackoutCurtainProps {
  active: boolean;
  onDismiss: () => void;
}

/**
 * GSAP-animated theatrical blackout curtain (triggered by 'C', '.', or HUD button).
 * Animates down smoothly on activate and lifts up smoothly before unmounting.
 */
export function BlackoutCurtain({ active, onDismiss }: BlackoutCurtainProps) {
  const [rendered, setRendered] = useState(active);
  const curtainRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (active) {
      setRendered(true);
    }
  }, [active]);

  useEffect(() => {
    if (!rendered || !curtainRef.current) return;

    const curtain = curtainRef.current;
    const content = contentRef.current;

    return animateBlackoutCurtain(curtain, content, active, () => setRendered(false));
  }, [active, rendered]);

  if (!rendered) return null;

  return (
    <div ref={curtainRef} className="blackout-curtain" onClick={onDismiss}>
      <div
        ref={contentRef}
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 14,
        }}
      >
        <EyeOff size={32} />
        <span>🎭 STAGE BLACKOUT CURTAIN — Press C, Period (.), or Click to Lift</span>
      </div>
    </div>
  );
}
