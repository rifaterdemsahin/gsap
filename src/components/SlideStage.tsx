import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Sparkles, CornerDownLeft, Copy, Check, MapPin, MessageSquarePlus } from 'lucide-react';
import type { SlideNode, VisualBlock } from '../schema/presentationSchema';
import { GsapOrchestrator } from '../engine/gsapOrchestrator';
import { QrCodeBadge } from './QrCodeBadge';
import { AudienceQuestionPanel } from './AudienceQuestionPanel';
import { StartCountdown } from './StartCountdown';
import { CalloutLink } from './CalloutLink';
import { Tooltip } from './Tooltip';

interface SlideStageProps {
  slide: SlideNode;
  slideIndex: number;
  deckSourcePath: string;
  deckUrl: string;
  audienceQuestionVisible: boolean;
  revealIndex: number;
  direction: 1 | -1;
  navigationEpoch: number;
  isDynamicShow: boolean;
  showCopyButtons: boolean;
  showUniqueIds: boolean;
  onExitDetour?: () => void;
  onBlockAction?: (action: 'open-send-email') => void;
}

const WAVE_EMOJI = '👋';

function renderHeroHeadline(headline: string, waveEmoji: boolean) {
  if (!waveEmoji || !headline.includes(WAVE_EMOJI)) {
    return headline;
  }

  const parts = headline.split(WAVE_EMOJI);
  return parts.flatMap((part, index) => {
    const nodes = [<Fragment key={`text-${index}`}>{part}</Fragment>];
    if (index < parts.length - 1) {
      nodes.push(
        <span key={`wave-${index}`} className="emoji-wave" data-hand-wave>
          {WAVE_EMOJI}
        </span>,
      );
    }
    return nodes;
  });
}

function collectWaveHeroIds(blocks: VisualBlock[]): string[] {
  return blocks
    .filter(
      (block): block is Extract<VisualBlock, { type: 'hero' }> =>
        block.type === 'hero' && block.waveEmoji,
    )
    .map((block) => block.id);
}

function revealTouchesHero(
  targetIds: string[],
  waveHeroIds: string[],
): boolean {
  return targetIds.some((id) => waveHeroIds.includes(id));
}

function ImageRevealBlock({
  block,
}: {
  block: Extract<VisualBlock, { type: 'image' }>;
}) {
  const totalStages = block.verticalRevealStages ?? 4;
  const hasReveal = Boolean(block.verticalRevealStages);
  const direction = block.revealDirection ?? 'top-to-bottom';
  const [revealPct, setRevealPct] = useState(
    hasReveal ? Math.round((1 / totalStages) * 100) : 100,
  );
  const [isDragging, setIsDragging] = useState(false);
  const frameRef = useRef<HTMLDivElement | null>(null);
  const dragMovedRef = useRef(false);

  const stage = Math.max(
    1,
    Math.min(totalStages, Math.round((revealPct / 100) * totalStages) || 1),
  );
  const pct = Math.max(0, Math.min(100, Math.round(revealPct)));

  const clipInset =
    direction === 'right-to-left'
      ? `inset(0 0 0 ${100 - pct}%)`
      : direction === 'left-to-right'
        ? `inset(0 ${100 - pct}% 0 0)`
        : `inset(0 0 ${100 - pct}% 0)`;

  const updatePctFromPointer = (clientX: number, clientY: number) => {
    const el = frameRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    let ratio = 1;
    if (direction === 'left-to-right') {
      ratio = rect.width > 0 ? (clientX - rect.left) / rect.width : 1;
    } else if (direction === 'right-to-left') {
      ratio = rect.width > 0 ? (rect.right - clientX) / rect.width : 1;
    } else {
      ratio = rect.height > 0 ? (clientY - rect.top) / rect.height : 1;
    }
    const clamped = Math.max(0, Math.min(100, Math.round(ratio * 100)));
    setRevealPct(clamped);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!hasReveal) return;
    e.stopPropagation();
    e.preventDefault();
    dragMovedRef.current = true;
    setIsDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
    updatePctFromPointer(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    e.stopPropagation();
    updatePctFromPointer(e.clientX, e.clientY);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    e.stopPropagation();
    setIsDragging(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handleStageSelect = (s: number) => {
    setRevealPct(Math.min(100, Math.round((s / totalStages) * 100)));
  };

  const handleAdvance = () => {
    const nextStage = stage < totalStages ? stage + 1 : 1;
    handleStageSelect(nextStage);
  };

  const handlePosStyle: React.CSSProperties =
    direction === 'left-to-right'
      ? { left: `${pct}%` }
      : direction === 'right-to-left'
        ? { right: `${pct}%` }
        : { top: `${pct}%` };

  const directionArrow =
    direction === 'left-to-right'
      ? '↔'
      : direction === 'right-to-left'
        ? '↔'
        : '↕';

  return (
    <figure
      key={block.id}
      data-block-id={block.id}
      className={`image-block-card align-${block.align}`}
    >
      <div className="image-reveal-frame">
        <div
          ref={frameRef}
          className="image-reveal-inner"
          onClick={(e) => {
            if (!hasReveal) return;
            if (dragMovedRef.current) {
              dragMovedRef.current = false;
              return;
            }
            e.stopPropagation();
            handleAdvance();
          }}
          title={
            hasReveal
              ? `Drag handle to adjust reveal (${pct}%) or click to advance`
              : undefined
          }
          style={{ cursor: hasReveal ? 'pointer' : undefined }}
        >
          <img
            src={block.src}
            alt={block.alt}
            className="image-block-img"
            draggable={false}
            style={{
              maxHeight: block.maxHeightPx,
              clipPath: pct < 100 ? clipInset : 'inset(0 0 0% 0)',
              transition: isDragging
                ? 'none'
                : 'clip-path 0.45s cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          />
          {hasReveal && (
            <div
              role="slider"
              aria-label="Drag to adjust image reveal"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={pct}
              tabIndex={0}
              className={`image-reveal-handle dir-${direction} ${isDragging ? 'dragging' : ''}`}
              style={handlePosStyle}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              onClick={(e) => e.stopPropagation()}
              onKeyDown={(e) => {
                if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
                  e.preventDefault();
                  setRevealPct((p) => Math.min(100, p + 5));
                } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
                  e.preventDefault();
                  setRevealPct((p) => Math.max(0, p - 5));
                }
              }}
            >
              <span className="image-reveal-handle-pill">
                {directionArrow} {pct}%
              </span>
            </div>
          )}
        </div>
      </div>
      {block.caption && (
        <figcaption className="image-block-caption">{block.caption}</figcaption>
      )}
      {hasReveal && (
        <div
          className="image-reveal-controls"
          onClick={(e) => e.stopPropagation()}
          role="group"
          aria-label="Image reveal controls"
        >
          {Array.from({ length: totalStages }, (_, idx) => {
            const s = idx + 1;
            const stageTargetPct = Math.min(
              100,
              Math.round((s / totalStages) * 100),
            );
            return (
              <button
                key={s}
                type="button"
                className={`image-reveal-btn ${Math.abs(pct - stageTargetPct) <= 2 ? 'active' : ''}`}
                onClick={() => handleStageSelect(s)}
              >
                {s}/{totalStages}
              </button>
            );
          })}
          <label className="image-reveal-slider-wrap" title="Drag to adjust image reveal percentage">
            <input
              type="range"
              min={0}
              max={100}
              value={pct}
              className="image-reveal-slider"
              aria-label="Image reveal percentage"
              onChange={(e) => {
                setIsDragging(true);
                setRevealPct(Number(e.target.value));
              }}
              onPointerUp={() => setIsDragging(false)}
              onBlur={() => setIsDragging(false)}
            />
            <span className="image-reveal-pct">{pct}%</span>
          </label>
          <button
            type="button"
            className="image-reveal-btn"
            onClick={handleAdvance}
          >
            {pct < 100 ? 'Reveal Next ↓' : 'Restart ↻'}
          </button>
        </div>
      )}
    </figure>
  );
}

const TIME_PATTERN = /\b(\d{1,2}:\d{2})\b/;

function HeroBlock({
  block,
}: {
  block: Extract<VisualBlock, { type: 'hero' }>;
}) {
  const storageKey = `kineticdeck_hero_time_v1:${block.id}`;
  const defaultTime =
    block.subheadline?.match(TIME_PATTERN)?.[1] ??
    block.badges.find((b) => TIME_PATTERN.test(b))?.match(TIME_PATTERN)?.[1] ??
    null;

  const [customTime, setCustomTime] = useState<string | null>(() => {
    if (!defaultTime || typeof window === 'undefined') return null;
    try {
      return window.localStorage.getItem(storageKey);
    } catch {
      return null;
    }
  });
  const [editing, setEditing] = useState(false);
  const [draftTime, setDraftTime] = useState(customTime || defaultTime || '18:45');

  const activeTime = customTime || defaultTime;
  const applyTime = (text: string) =>
    activeTime && defaultTime && TIME_PATTERN.test(text)
      ? text.replace(TIME_PATTERN, activeTime)
      : text;

  const saveTime = (next: string) => {
    const trimmed = next.trim();
    if (!trimmed) return;
    setCustomTime(trimmed);
    setEditing(false);
    try {
      window.localStorage.setItem(storageKey, trimmed);
    } catch {
      // ignore storage errors
    }
  };

  const resetTime = () => {
    setCustomTime(null);
    setDraftTime(defaultTime || '18:45');
    setEditing(false);
    try {
      window.localStorage.removeItem(storageKey);
    } catch {
      // ignore storage errors
    }
  };

  return (
    <div key={block.id} data-block-id={block.id} className="block-hero">
      {block.eyebrow && <span className="hero-eyebrow">{block.eyebrow}</span>}
      <h1 className="hero-headline">
        {renderHeroHeadline(block.headline, block.waveEmoji)}
      </h1>
      {block.subheadline && (
        <p className="hero-subheadline">{applyTime(block.subheadline)}</p>
      )}
      {block.badges.length > 0 && (
        <div className="hero-badges">
          {block.badges.map((badge) => {
            const hasTime = Boolean(defaultTime) && TIME_PATTERN.test(badge);
            const displayBadge = applyTime(badge);
            if (!hasTime) {
              return (
                <span key={badge} data-stagger-item className="hero-badge">
                  {displayBadge}
                </span>
              );
            }
            return (
              <span
                key={badge}
                data-stagger-item
                className="hero-badge hero-badge-editable"
                title="Click to update time"
                onClick={(e) => {
                  e.stopPropagation();
                  setDraftTime(activeTime || '18:45');
                  setEditing(true);
                }}
              >
                {displayBadge}{' '}
                <span className="hero-badge-edit-icon" aria-hidden="true">
                  ✎
                </span>
              </span>
            );
          })}
        </div>
      )}
      {editing && defaultTime && (
        <div
          className="hero-time-editor"
          onClick={(e) => e.stopPropagation()}
          role="group"
          aria-label="Update session time"
        >
          <input
            type="time"
            className="hero-time-input"
            value={draftTime}
            autoFocus
            onChange={(e) => setDraftTime(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') saveTime(draftTime);
              if (e.key === 'Escape') setEditing(false);
            }}
          />
          <button
            type="button"
            className="hero-time-btn save"
            onClick={() => saveTime(draftTime)}
          >
            Save
          </button>
          <button
            type="button"
            className="hero-time-btn"
            onClick={resetTime}
          >
            Reset
          </button>
          <button
            type="button"
            className="hero-time-btn"
            onClick={() => setEditing(false)}
          >
            Cancel
          </button>
        </div>
      )}
    </div>
  );
}

function renderVisualBlock(
  block: VisualBlock,
  onBlockAction?: (action: 'open-send-email') => void,
) {
  switch (block.type) {
    case 'hero':
      return <HeroBlock block={block} />;

    case 'architecture-flow':
      return (
        <div key={block.id} data-block-id={block.id} className="block-card">
          {block.heading && <div className="block-heading">{block.heading}</div>}
          <div className="flow-grid">
            {block.nodes.map((node) => (
              <div
                key={node.id}
                data-stagger-item
                className={`flow-node ${node.emphasis ? 'emphasis' : ''} ${node.qrCode ? 'has-qr' : ''}`}
              >
                <div className="flow-node-title">
                  {node.icon === 'github' && (
                    <svg
                      viewBox="0 0 24 24"
                      width="18"
                      height="18"
                      fill="currentColor"
                      aria-label="GitHub"
                      style={{ flexShrink: 0 }}
                    >
                      <path d="M12 0.5C5.65 0.5 0.5 5.65 0.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.56 0-.28-.01-1.02-.02-2-3.2.7-3.88-1.54-3.88-1.54-.52-1.33-1.28-1.69-1.28-1.69-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.71 1.26 3.37.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.68 0-1.25.45-2.28 1.19-3.08-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.18 1.18a11.1 11.1 0 0 1 5.8 0c2.21-1.49 3.18-1.18 3.18-1.18.63 1.59.23 2.76.11 3.05.74.8 1.19 1.83 1.19 3.08 0 4.41-2.69 5.39-5.25 5.67.41.36.78 1.06.78 2.14 0 1.55-.01 2.8-.01 3.18 0 .31.21.67.8.56A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35 0.5 12 0.5z" />
                    </svg>
                  )}
                  <span>{node.label}</span>
                </div>
                <div className="flow-node-role">{node.role}</div>
                {node.qrCode && (
                  <div className="flow-node-qr">
                    <QrCodeBadge
                      payload={node.qrCode.payload}
                      label={node.qrCode.label}
                      caption={node.qrCode.caption}
                    />
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      );

    case 'bullet-list':
      return (
        <div key={block.id} data-block-id={block.id} className="block-card">
          {block.heading && <div className="block-heading">{block.heading}</div>}
          <div className="bullet-items">
            {block.items.map((item) => (
              <div
                key={item.title}
                data-stagger-item
                className={`bullet-item ${item.qrCode ? 'has-qr' : ''}`}
              >
                <div className="bullet-body">
                  <div className="bullet-top">
                    <span className="bullet-title">{item.title}</span>
                    {item.tag && <span className="bullet-tag">{item.tag}</span>}
                  </div>
                  <p className="bullet-detail">{item.detail}</p>
                  {item.actionButton && onBlockAction && (
                    <div style={{ marginTop: 8 }}>
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={(e) => {
                          e.stopPropagation();
                          onBlockAction(item.actionButton!.action);
                        }}
                      >
                        {item.actionButton.label}
                      </button>
                    </div>
                  )}
                </div>
                {item.qrCode && (
                  <QrCodeBadge
                    payload={item.qrCode.payload}
                    label={item.qrCode.label}
                    caption={item.qrCode.caption}
                  />
                )}
              </div>
            ))}
          </div>
        </div>
      );

    case 'metric-grid':
      return (
        <div key={block.id} data-block-id={block.id} className="block-card">
          {block.heading && <div className="block-heading">{block.heading}</div>}
          <div className="metrics-grid">
            {block.metrics.map((metric) => (
              <div key={metric.label} data-stagger-item className="metric-card">
                <span className="metric-label">{metric.label}</span>
                <span className="metric-value">{metric.value}</span>
                {metric.delta && (
                  <span className="metric-delta">{metric.delta}</span>
                )}
              </div>
            ))}
          </div>
        </div>
      );

    case 'code-snippet':
      return (
        <div key={block.id} data-block-id={block.id} className="code-card">
          <div className="code-header">
            <span>{block.filename}</span>
            <span>{block.language}</span>
          </div>
          <pre className="code-pre">
            <code>{block.code}</code>
          </pre>
          {block.caption && <div className="code-caption">{block.caption}</div>}
        </div>
      );

    case 'callout':
      return (
        <div
          key={block.id}
          data-block-id={block.id}
          className={`callout-card tone-${block.tone} qr-pos-${block.qrPosition ?? 'side'}`}
        >
          <div className="callout-content">
            <div className="callout-title">{block.title}</div>
            <p className="callout-body">{block.body}</p>
            {block.link && <CalloutLink {...block.link} />}
            {block.countdown && <StartCountdown {...block.countdown} />}
          </div>
          {block.qrCode && (
            <div className="callout-qr-wrapper">
              <QrCodeBadge
                payload={block.qrCode.payload}
                label={block.qrCode.label}
                caption={block.qrCode.caption}
              />
            </div>
          )}
        </div>
      );

    case 'image':
      return <ImageRevealBlock key={block.id} block={block} />;
  }
}

export function SlideStage({
  slide,
  slideIndex,
  deckSourcePath,
  deckUrl,
  audienceQuestionVisible,
  revealIndex,
  direction,
  navigationEpoch,
  isDynamicShow,
  showCopyButtons,
  showUniqueIds,
  onExitDetour,
  onBlockAction,
}: SlideStageProps) {
  const openObjectFeedback = (uid: string, section: string, label?: string) => {
    const api = (
      window as unknown as {
        KineticFeedback?: {
          openComposer?: (opts: { quote: string; section: string }) => void;
        };
      }
    ).KineticFeedback;
    const quote = label ? `[${uid}] ${label}` : `[${uid}]`;
    api?.openComposer?.({ quote, section });
  };
  const containerRef = useRef<HTMLDivElement | null>(null);
  const fitRef = useRef<HTMLDivElement | null>(null);
  const scaleRef = useRef<HTMLDivElement | null>(null);
  const orchestratorRef = useRef<GsapOrchestrator | null>(null);
  const prevRevealRef = useRef<number>(-1);
  const prevEpochRef = useRef<number>(0);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const copyTextWithFeedback = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopiedKey(key);
    window.setTimeout(() => {
      setCopiedKey((current) => (current === key ? null : current));
    }, 1800);
  };

  const buildLocationPayload = (block: VisualBlock, blockIndex: number) => {
    const el = containerRef.current?.querySelector<HTMLElement>(
      `[data-block-id="${block.id}"]`,
    );
    const rect = el?.getBoundingClientRect();
    const vw = window.innerWidth || 1;
    const vh = window.innerHeight || 1;

    return {
      file: isDynamicShow ? 'runtime://dynamic-show-buffer' : deckSourcePath,
      schemaPath: isDynamicShow
        ? `activeDetour.blocks[${blockIndex}]`
        : `slides[${slideIndex}].blocks[${blockIndex}]`,
      slideId: slide.id,
      slideTitle: slide.narrative.title,
      blockId: block.id,
      blockType: block.type,
      stageRect: rect
        ? {
            x: Math.round(rect.x),
            y: Math.round(rect.y),
            width: Math.round(rect.width),
            height: Math.round(rect.height),
            viewportPct: {
              left: `${((rect.x / vw) * 100).toFixed(1)}%`,
              top: `${((rect.y / vh) * 100).toFixed(1)}%`,
              width: `${((rect.width / vw) * 100).toFixed(1)}%`,
              height: `${((rect.height / vh) * 100).toFixed(1)}%`,
            },
          }
        : null,
    };
  };

  const handleCopyLocation = async (block: VisualBlock, blockIndex: number) => {
    const location = buildLocationPayload(block, blockIndex);
    await copyTextWithFeedback(
      JSON.stringify(location, null, 2),
      `loc:${block.id}`,
    );
  };

  const handleCopyBlock = async (block: VisualBlock, blockIndex: number) => {
    const payload = {
      location: buildLocationPayload(block, blockIndex),
      block,
    };
    await copyTextWithFeedback(
      JSON.stringify(payload, null, 2),
      `json:${block.id}`,
    );
  };

  const buildHeaderLocationPayload = () => {
    const el = containerRef.current?.querySelector<HTMLElement>('.slide-header');
    const rect = el?.getBoundingClientRect();
    const vw = window.innerWidth || 1;
    const vh = window.innerHeight || 1;

    return {
      file: isDynamicShow ? 'runtime://dynamic-show-buffer' : deckSourcePath,
      schemaPath: isDynamicShow
        ? 'activeDetour.narrative'
        : `slides[${slideIndex}].narrative`,
      slideId: slide.id,
      section: slide.section,
      stageRect: rect
        ? {
            x: Math.round(rect.x),
            y: Math.round(rect.y),
            width: Math.round(rect.width),
            height: Math.round(rect.height),
            viewportPct: {
              left: `${((rect.x / vw) * 100).toFixed(1)}%`,
              top: `${((rect.y / vh) * 100).toFixed(1)}%`,
              width: `${((rect.width / vw) * 100).toFixed(1)}%`,
              height: `${((rect.height / vh) * 100).toFixed(1)}%`,
            },
          }
        : null,
    };
  };

  const handleCopyHeaderLocation = async () => {
    await copyTextWithFeedback(
      JSON.stringify(buildHeaderLocationPayload(), null, 2),
      'loc:slide-header',
    );
  };

  const handleCopyHeader = async () => {
    const payload = {
      location: buildHeaderLocationPayload(),
      section: slide.section,
      narrative: slide.narrative,
    };
    await copyTextWithFeedback(
      JSON.stringify(payload, null, 2),
      'json:slide-header',
    );
  };

  if (!orchestratorRef.current) {
    orchestratorRef.current = new GsapOrchestrator();
  }

  // Slide entrance + initial reveal synchronization
  useLayoutEffect(() => {
    const el = containerRef.current;
    const orchestrator = orchestratorRef.current;
    if (!el || !orchestrator) return;

    orchestrator.bindContainer(el);
    orchestrator.syncInitialRevealVisibility(
      el,
      slide.reveals,
      revealIndex,
      slide.layout === 'center-stage',
    );
    orchestrator.playSlideEntrance(el, slide.transition, direction);

    // If entering a slide at step 0 via auto-reveals on initial mount, animate that active reveal
    const isSequential =
      slide.layout === 'center-stage' ||
      slide.reveals.some((r) => r.preset === 'focus-dim-others');

    if (!isSequential && revealIndex >= 0 && slide.reveals[revealIndex]) {
      orchestrator.playRevealStep(el, slide.reveals[revealIndex]);
    }

    // Wave the hero 👋 only once its reveal has made it visible.
    const waveHeroIds = collectWaveHeroIds(slide.blocks);
    const heroRevealed =
      revealIndex >= 0 &&
      slide.reveals
        .slice(0, revealIndex + 1)
        .some((reveal) => revealTouchesHero(reveal.targetIds, waveHeroIds));
    if (heroRevealed) {
      orchestrator.playHandWave(el, 0.35);
    }

    prevRevealRef.current = revealIndex;
    prevEpochRef.current = navigationEpoch;

    return () => {
      orchestrator.dispose();
    };
    // Intentionally keyed on navigationEpoch so progressive reveals don't re-trigger slide entrance
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigationEpoch, slide.id]);

  // Progressive reveal forward / reverse choreography within the current slide
  useEffect(() => {
    const el = containerRef.current;
    const orchestrator = orchestratorRef.current;
    if (!el || !orchestrator) return;

    // Skip if this render was the initial slide mount already handled in useLayoutEffect
    if (prevEpochRef.current !== navigationEpoch) {
      return;
    }

    const waveHeroIds = collectWaveHeroIds(slide.blocks);
    let shouldWave = false;

    const prev = prevRevealRef.current;
    if (revealIndex !== prev) {
      const stepDirection: 1 | -1 = revealIndex > prev ? 1 : -1;
      orchestrator.transitionStep(
        el,
        slide,
        prev,
        revealIndex,
        stepDirection,
      );

      const activeReveal = slide.reveals[revealIndex];
      if (
        activeReveal &&
        revealTouchesHero(activeReveal.targetIds, waveHeroIds)
      ) {
        shouldWave = true;
      }
    }

    if (shouldWave) {
      orchestrator.playHandWave(el, 0.2);
    }

    prevRevealRef.current = revealIndex;
  }, [revealIndex, navigationEpoch, slide]);

  // X shows the slide's audience question + QR on demand.
  useEffect(() => {
    if (!audienceQuestionVisible) return;
    const el = containerRef.current;
    const orchestrator = orchestratorRef.current;
    if (!el || !orchestrator || !slide.audienceQuestion) return;
    orchestrator.playAudienceQuestion(el, 0);
  }, [audienceQuestionVisible, slide.audienceQuestion, slide.id]);

  // Scale the whole slide to fit the stage so every step stays centered.
  useLayoutEffect(() => {
    const fitEl = fitRef.current;
    const scaleEl = scaleRef.current;
    const parent = fitEl?.parentElement;
    if (!fitEl || !scaleEl || !parent) return;

    const applyFit = () => {
      scaleEl.style.transform = 'none';
      fitEl.style.height = 'auto';
      const natural = scaleEl.scrollHeight;
      const styles = window.getComputedStyle(parent);
      const available =
        parent.clientHeight -
        parseFloat(styles.paddingTop || '0') -
        parseFloat(styles.paddingBottom || '0');
      const scale = Math.min(1, available / Math.max(1, natural));
      scaleEl.style.transformOrigin = 'top center';
      scaleEl.style.transform = `scale(${scale})`;
      fitEl.style.height = `${Math.ceil(natural * scale)}px`;
    };

    applyFit();
    const observer = new ResizeObserver(applyFit);
    observer.observe(parent);
    observer.observe(scaleEl);
    window.addEventListener('resize', applyFit);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', applyFit);
    };
  }, [slide.id, navigationEpoch, revealIndex, audienceQuestionVisible]);

  const showHeader = !slide.blocks.some((b) => b.type === 'hero');

  return (
    <div className="slide-fit" ref={fitRef}>
      <div className="slide-fit-scale" ref={scaleRef}>
        <div
          ref={containerRef}
          className={`slide-container layout-${slide.layout}`}
        >
      {isDynamicShow && (
        <div className="detour-banner">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <Sparkles size={16} />
            <strong>LIVE DYNAMIC SHOW DETOUR</strong> — Grounded on slide{' '}
            <code>{slide.dynamicOrigin?.groundedSlideId}</code> (
            {slide.dynamicOrigin?.provider})
          </span>
          {onExitDetour && (
            <button
              type="button"
              className="btn btn-amber"
              onClick={onExitDetour}
            >
              <CornerDownLeft size={14} /> Return to Main Deck
            </button>
          )}
        </div>
      )}

      {showHeader && (
        <div
          className="block-wrapper"
          data-uid={`${slide.id}:header`}
        >
          {showUniqueIds && (
            <button
              type="button"
              className="unique-id-badge"
              title="Click to give feedback on this slide header"
              onClick={(e) => {
                e.stopPropagation();
                openObjectFeedback(
                  `${slide.id}:header`,
                  slide.narrative.title,
                  slide.narrative.title,
                );
              }}
            >
              #{slide.id}:header
            </button>
          )}
          {showCopyButtons && (
            <div className="block-actions">
              <Tooltip
                label="Give Slide Feedback"
                shortcut="Click"
                description={`Open feedback modal for "${slide.id}:header"`}
                placement="bottom"
              >
                <button
                  type="button"
                  className="block-copy-btn fb-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    openObjectFeedback(
                      `${slide.id}:header`,
                      slide.narrative.title,
                      slide.narrative.title,
                    );
                  }}
                >
                  <MessageSquarePlus size={12} />
                  <span>Feedback</span>
                </button>
              </Tooltip>

              <Tooltip
                label="Copy Header Coordinates"
                shortcut="Click"
                description="Copy file path, schema line & screen X/Y coordinates"
                placement="bottom"
              >
                <button
                  type="button"
                  className={`block-copy-btn loc-btn ${copiedKey === 'loc:slide-header' ? 'copied' : ''}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    void handleCopyHeaderLocation();
                  }}
                >
                  {copiedKey === 'loc:slide-header' ? (
                    <Check size={12} />
                  ) : (
                    <MapPin size={12} />
                  )}
                  <span>
                    {copiedKey === 'loc:slide-header' ? 'Loc Copied!' : 'Location'}
                  </span>
                </button>
              </Tooltip>

              <Tooltip
                label="Copy Header Schema"
                shortcut="Click"
                description="Copy narrative title & summary JSON snippet"
                placement="bottom"
              >
                <button
                  type="button"
                  className={`block-copy-btn ${copiedKey === 'json:slide-header' ? 'copied' : ''}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    void handleCopyHeader();
                  }}
                >
                  {copiedKey === 'json:slide-header' ? (
                    <Check size={12} />
                  ) : (
                    <Copy size={12} />
                  )}
                  <span>
                    {copiedKey === 'json:slide-header'
                      ? 'Copied header'
                      : 'slide-header'}
                  </span>
                </button>
              </Tooltip>
            </div>
          )}
          <header className="slide-header">
            <span className="slide-section-tag">{slide.section}</span>
            <h2 className="slide-title">{slide.narrative.title}</h2>
            <p className="slide-summary">{slide.narrative.summary}</p>
          </header>
        </div>
      )}

      <div className="slide-blocks">
        {slide.blocks.map((block, blockIndex) => {
          const isLocCopied = copiedKey === `loc:${block.id}`;
          const isJsonCopied = copiedKey === `json:${block.id}`;
          return (
            <div
              key={block.id}
              className="block-wrapper"
              data-block-id={block.id}
              data-block-type={block.type}
              data-uid={`${slide.id}:${block.id}`}
            >
              {showUniqueIds && (
                <button
                  type="button"
                  className="unique-id-badge"
                  title="Click to give feedback on this object"
                  onClick={(e) => {
                    e.stopPropagation();
                    openObjectFeedback(
                      `${slide.id}:${block.id}`,
                      slide.narrative.title,
                      block.type,
                    );
                  }}
                >
                  #{slide.id}:{block.id}
                </button>
              )}
              {showCopyButtons && (
                <div className="block-actions">
                  <Tooltip
                    label={`Feedback on ${block.id}`}
                    shortcut="Click"
                    description={`Open feedback modal tagged with "${slide.id}:${block.id}"`}
                    placement="bottom"
                  >
                    <button
                      type="button"
                      className="block-copy-btn fb-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        openObjectFeedback(
                          `${slide.id}:${block.id}`,
                          slide.narrative.title,
                          block.type,
                        );
                      }}
                    >
                      <MessageSquarePlus size={12} />
                      <span>Feedback</span>
                    </button>
                  </Tooltip>

                  <Tooltip
                    label={`Copy ${block.id} Coordinates`}
                    shortcut="Click"
                    description={`Copy file path, YAML line & screen coordinates for "${block.id}"`}
                    placement="bottom"
                  >
                    <button
                      type="button"
                      className={`block-copy-btn loc-btn ${isLocCopied ? 'copied' : ''}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleCopyLocation(block, blockIndex);
                      }}
                    >
                      {isLocCopied ? <Check size={12} /> : <MapPin size={12} />}
                      <span>{isLocCopied ? 'Loc Copied!' : 'Location'}</span>
                    </button>
                  </Tooltip>

                  <Tooltip
                    label={`Copy ${block.id} JSON`}
                    shortcut="Click"
                    description={`Copy block schema JSON & type definition for "${block.type}"`}
                    placement="bottom"
                  >
                    <button
                      type="button"
                      className={`block-copy-btn ${isJsonCopied ? 'copied' : ''}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleCopyBlock(block, blockIndex);
                      }}
                    >
                      {isJsonCopied ? <Check size={12} /> : <Copy size={12} />}
                      <span>{isJsonCopied ? `Copied ${block.id}` : block.id}</span>
                    </button>
                  </Tooltip>
                </div>
              )}
              {renderVisualBlock(block, onBlockAction)}
            </div>
          );
        })}
      </div>

      {slide.audienceQuestion && audienceQuestionVisible && !isDynamicShow && (
        <AudienceQuestionPanel
          question={slide.audienceQuestion}
          slideId={slide.id}
          deckUrl={deckUrl}
        />
      )}
        </div>
      </div>
    </div>
  );
}
