import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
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

    if (active) {
      const tl = gsap.timeline();
      tl.fromTo(
        curtain,
        { yPercent: -100, autoAlpha: 0.4 },
        { yPercent: 0, autoAlpha: 1, duration: 0.55, ease: 'power4.out' },
      );
      if (content) {
        tl.fromTo(
          content,
          { autoAlpha: 0, y: 18, scale: 0.96 },
          { autoAlpha: 1, y: 0, scale: 1, duration: 0.35, ease: 'power3.out' },
          '-=0.2',
        );
      }
      return () => {
        tl.kill();
      };
    }

    const tl = gsap.timeline({
      onComplete: () => setRendered(false),
    });
    if (content) {
      tl.to(content, { autoAlpha: 0, y: -12, duration: 0.18, ease: 'power2.in' });
    }
    tl.to(
      curtain,
      { yPercent: -100, autoAlpha: 0.3, duration: 0.45, ease: 'power3.inOut' },
      '-=0.08',
    );

    return () => {
      tl.kill();
    };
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
