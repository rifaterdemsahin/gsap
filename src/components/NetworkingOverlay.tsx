import { useEffect, useRef } from 'react';
import { Handshake, Users, X } from 'lucide-react';
import { GsapOrchestrator } from '../engine/gsapOrchestrator';

interface NetworkingOverlayProps {
  active: boolean;
  onDismiss: () => void;
  endsAtLabel?: string;
}

/**
 * Networking prompt shown with H. Motivates the room to meet someone new
 * and states when the session ends (21:30 BST by default).
 */
export function NetworkingOverlay({
  active,
  onDismiss,
  endsAtLabel = '21:30 BST',
}: NetworkingOverlayProps) {
  const cardRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!active || !cardRef.current) return;

    const orchestrator = new GsapOrchestrator();
    orchestrator.bindContainer(cardRef.current);
    orchestrator.playNetworkingEntrance(cardRef.current);

    return () => {
      orchestrator.dispose();
    };
  }, [active]);

  if (!active) return null;

  return (
    <div
      className="networking-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Networking prompt"
      onClick={onDismiss}
    >
      <div
        ref={cardRef}
        className="networking-card"
        data-network-card
        onClick={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          className="break-close"
          onClick={onDismiss}
          title="Return to the slides (H or Escape)"
        >
          <X size={16} />
        </button>

        <span className="networking-eyebrow">
          <Handshake size={14} /> Networking time · meet someone new
        </span>
        <h2>🤝 Turn to the Person Next to You</h2>
        <p className="networking-copy">
          Stand up, introduce yourself, and swap one idea you want to build.
          Ask for their LinkedIn — the best collaborations start in this room.
        </p>

        <div className="networking-rules" data-network-item>
          <span>👋 Say hello</span>
          <span>🎯 Share one goal</span>
          <span>🔗 Swap LinkedIn</span>
          <span>🧠 Swap one idea</span>
        </div>

        <div className="networking-end" data-network-item>
          <Users size={16} />
          <span>
            Tonight&apos;s session ends at <strong>{endsAtLabel}</strong> — make
            the most of the room before then!
          </span>
        </div>

        <button
          type="button"
          className="btn btn-emerald"
          onClick={onDismiss}
          data-network-item
        >
          Back to the slides · H
        </button>
      </div>
    </div>
  );
}
