import gsap from 'gsap';
import type {
  RevealTrigger,
  SlideNode,
} from '../schema/presentationSchema';

/* ───────── ux-reduced-motion ─────────
 * One switch for every GSAP timeline. When the OS asks for reduced motion
 * (or the presenter forces it in Settings), transform-based transitions
 * become short opacity fades (≤0.2s) and decorative loops are skipped.
 */
let forcedReducedMotion = false;

export const REDUCED_MOTION_MAX_DURATION = 0.2;

/** Presenter override from the Settings drawer (true = always reduce). */
export function setForcedReducedMotion(forced: boolean): void {
  forcedReducedMotion = forced;
}

export function isReducedMotion(): boolean {
  if (forcedReducedMotion) return true;
  return (
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
  );
}

const TRANSFORM_KEYS = new Set([
  'x',
  'y',
  'xPercent',
  'yPercent',
  'scale',
  'scaleX',
  'scaleY',
  'rotation',
  'rotate',
  'rotateX',
  'rotateY',
  'skewX',
  'skewY',
  'filter',
]);

type TweenVars = Record<string, unknown>;

/** Splits tween vars into transform props and everything else. */
export function splitTransformVars(vars: TweenVars): {
  transforms: TweenVars;
  rest: TweenVars;
} {
  const transforms: TweenVars = {};
  const rest: TweenVars = {};
  for (const [key, value] of Object.entries(vars)) {
    if (TRANSFORM_KEYS.has(key)) transforms[key] = value;
    else rest[key] = value;
  }
  return { transforms, rest };
}

/** Reduced-motion version of a tween's "to" vars: opacity-only, ≤0.2s, no loops. */
export function reduceTweenVars(vars: TweenVars, defaultDuration = 0.5): TweenVars {
  const { rest } = splitTransformVars(vars);
  const duration =
    typeof vars.duration === 'number' ? vars.duration : defaultDuration;
  const reduced: TweenVars = {
    ...rest,
    duration: Math.min(duration, REDUCED_MOTION_MAX_DURATION),
  };
  delete reduced.repeat;
  delete reduced.yoyo;
  delete reduced.repeatDelay;
  if (typeof reduced.stagger === 'number') {
    reduced.stagger = Math.min(reduced.stagger as number, 0.03);
  }
  return reduced;
}

interface TweenHost {
  to: (targets: gsap.TweenTarget, vars: gsap.TweenVars, position?: gsap.Position) => unknown;
  fromTo: (
    targets: gsap.TweenTarget,
    from: gsap.TweenVars,
    to: gsap.TweenVars,
    position?: gsap.Position,
  ) => unknown;
  set: (targets: gsap.TweenTarget, vars: gsap.TweenVars, position?: gsap.Position) => unknown;
  vars?: { defaults?: { duration?: unknown } };
}

function hostDefaultDuration(host: TweenHost): number {
  const d = host.vars?.defaults?.duration;
  return typeof d === 'number' ? d : 0.5;
}

/** Motion-aware `to` (works on a timeline or on `gsap` itself). */
export function mTo(
  host: TweenHost,
  targets: gsap.TweenTarget,
  vars: gsap.TweenVars,
  position?: gsap.Position,
): void {
  if (!isReducedMotion()) {
    host.to(targets, vars, position);
    return;
  }
  // Decorative loops / yoyo pulses end where they started: skip them.
  if (vars.repeat === -1 || vars.yoyo) return;
  const { transforms } = splitTransformVars(vars as TweenVars);
  const hasTransforms = Object.keys(transforms).length > 0;
  // Fading out: keep the element's transform until it is invisible, then snap.
  const endsHidden = vars.autoAlpha === 0 || vars.opacity === 0;
  if (hasTransforms && !endsHidden) {
    host.set(targets, transforms as gsap.TweenVars, position);
  }
  const reduced = reduceTweenVars(vars as TweenVars, hostDefaultDuration(host));
  const animated = Object.keys(reduced).filter(
    (k) => !['duration', 'ease', 'delay', 'stagger', 'onComplete'].includes(k),
  );
  if (animated.length > 0 || typeof vars.onComplete === 'function') {
    host.to(targets, reduced as gsap.TweenVars, position);
  }
  if (hasTransforms && endsHidden) {
    host.set(targets, transforms as gsap.TweenVars, '>');
  }
}

/** Motion-aware `fromTo`: from-transforms are dropped, to-transforms applied instantly. */
export function mFromTo(
  host: TweenHost,
  targets: gsap.TweenTarget,
  from: gsap.TweenVars,
  to: gsap.TweenVars,
  position?: gsap.Position,
): void {
  if (!isReducedMotion()) {
    host.fromTo(targets, from, to, position);
    return;
  }
  if (to.repeat === -1 || to.yoyo) return;
  const { transforms } = splitTransformVars(to as TweenVars);
  if (Object.keys(transforms).length > 0) {
    host.set(targets, transforms as gsap.TweenVars, position);
  }
  const fromRest = splitTransformVars(from as TweenVars).rest;
  host.fromTo(
    targets,
    fromRest as gsap.TweenVars,
    reduceTweenVars(to as TweenVars, hostDefaultDuration(host)) as gsap.TweenVars,
    position,
  );
}


/**
 * GSAP Choreography Orchestrator
 *
 * Strictly decoupled from presentation content. Consumes declarative
 * transition and reveal tokens from the YAML/JSON schema and compiles
 * them into GPU-accelerated, interrupt-safe GSAP timelines.
 */
export class GsapOrchestrator {
  private activeTimeline: gsap.core.Timeline | null = null;
  private waveTimeline: gsap.core.Timeline | null = null;
  private ctx: gsap.Context | null = null;

  /**
   * Binds a GSAP context to the current slide stage container so all tweens
   * are cleanly reverted on slide unmount or React StrictMode re-mount.
   */
  public bindContainer(container: HTMLElement): void {
    this.dispose();
    this.ctx = gsap.context(() => {}, container);
  }

  /**
   * Interrupt-safe fast-forward: if the presenter clicks mid-animation,
   * snap the in-flight timeline to completion rather than leaving orphaned opacity states.
   */
  public fastForwardActive(): void {
    if (this.activeTimeline && this.activeTimeline.isActive()) {
      this.activeTimeline.progress(1);
    }
  }

  /**
   * Pre-hides all reveal target blocks on a newly mounted slide based on
   * which reveal index is currently active (supports jumping forward or backward).
   */
  public syncInitialRevealVisibility(
    container: HTMLElement,
    reveals: RevealTrigger[],
    activeRevealIndex: number,
    isCenterStage = false,
  ): void {
    const isSequentialStage =
      isCenterStage ||
      reveals.some(
        (r) =>
          r.preset === 'focus-dim-others' ||
          r.preset === 'slide-in-right' ||
          r.preset === 'fade-in-out',
      );

    const isShown = (index: number) =>
      isSequentialStage ? index === activeRevealIndex : index <= activeRevealIndex;

    const run = () => {
      // A block can be the target of more than one reveal (e.g. a picture shown alone,
      // then again beside its caption). Hide pass first, show pass second, so a later
      // reveal that is still pending never hides a block the active step shows.
      const order = reveals
        .map((reveal, index) => ({ reveal, index }))
        .sort((a, b) => Number(isShown(a.index)) - Number(isShown(b.index)));

      order.forEach(({ reveal, index }) => {
        const targets = this.resolveTargets(container, reveal.targetIds);
        if (targets.length === 0) return;

        if (isSequentialStage) {
          // On sequential center-stage slides, ONLY the active reveal target is visible
          if (index === activeRevealIndex) {
            gsap.set(targets, {
              autoAlpha: 1,
              x: 0,
              y: 0,
              scale: 1,
              pointerEvents: 'auto',
              clearProps: 'filter',
            });
          } else {
            gsap.set(targets, {
              autoAlpha: 0,
              scale: 0.94,
              pointerEvents: 'none',
            });
          }
        } else {
          // Normal additive progressive disclosure (e.g. bullet lists, grids)
          if (index <= activeRevealIndex) {
            gsap.set(targets, {
              autoAlpha: 1,
              x: 0,
              y: 0,
              scale: 1,
              pointerEvents: 'auto',
              clearProps: 'filter',
            });
          } else {
            gsap.set(targets, {
              autoAlpha: 0,
              pointerEvents: 'none',
              y:
                reveal.preset === 'fade-up'
                  ? 28
                  : reveal.preset === 'fade-in-out'
                    ? 12
                    : 0,
              x: reveal.preset === 'slide-in-right' ? 36 : 0,
              scale:
                reveal.preset === 'scale-pop'
                  ? 0.92
                  : reveal.preset === 'ken-burns'
                    ? 1.06
                    : reveal.preset === 'bam-stomp'
                      ? 2.2
                      : 1,
              rotation: reveal.preset === 'bam-stomp' ? -3 : 0,
            });
          }
        }
      });

      const active = reveals[activeRevealIndex];
      if (active?.visibleItems !== undefined) {
        const { shown, hidden } = this.splitItems(
          this.resolveTargets(container, active.targetIds),
          active.visibleItems,
        );
        gsap.set(shown, { autoAlpha: 1, y: 0 });
        gsap.set(hidden, { autoAlpha: 0, y: 14 });
      }
    };

    if (this.ctx) {
      this.ctx.add(run);
    } else {
      run();
    }
  }

  /**
   * Executes the slide-level entrance transition.
   */
  public playSlideEntrance(
    container: HTMLElement,
    transition: SlideNode['transition'],
    direction: 1 | -1,
  ): gsap.core.Timeline {
    this.fastForwardActive();

    const tl = gsap.timeline({
      defaults: {
        duration: transition.duration,
        ease: transition.ease,
      },
    });

    const execute = () => {
      switch (transition.preset) {
        case 'fade':
          mFromTo(tl, container, { autoAlpha: 0 }, { autoAlpha: 1 });
          break;

        case 'slide-left':
          mFromTo(
            tl,
            container,
            { autoAlpha: 0, x: direction * 72 },
            { autoAlpha: 1, x: 0 },
          );
          break;

        case 'slide-up':
          mFromTo(
            tl,
            container,
            { autoAlpha: 0, y: direction * 54 },
            { autoAlpha: 1, y: 0 },
          );
          break;

        case 'zoom-depth':
          mFromTo(
            tl,
            container,
            { autoAlpha: 0, scale: direction > 0 ? 0.94 : 1.06 },
            { autoAlpha: 1, scale: 1 },
          );
          break;

        case 'morph-cut':
          mFromTo(
            tl,
            container,
            { autoAlpha: 0, scale: 0.97, filter: 'blur(6px)' },
            { autoAlpha: 1, scale: 1, filter: 'blur(0px)' },
          );
          break;
      }
    };

    if (this.ctx) {
      this.ctx.add(execute);
    } else {
      execute();
    }

    this.activeTimeline = tl;
    return tl;
  }

  /**
   * Orchestrates a single deterministic step transition:
   * Cross-fades the previous reveal step out and transitions the incoming reveal step in.
   * Completely eliminates stranded opacities and overlapping text/cards/badges.
   */
  public transitionStep(
    container: HTMLElement,
    slide: SlideNode,
    fromRevealIndex: number,
    toRevealIndex: number,
    direction: 1 | -1,
  ): gsap.core.Timeline {
    this.fastForwardActive();

    const isCenterStage = slide.layout === 'center-stage';
    const isSequential =
      isCenterStage ||
      slide.reveals.some(
        (r) =>
          r.preset === 'focus-dim-others' ||
          r.preset === 'slide-in-right' ||
          r.preset === 'fade-in-out',
      );

    const tl = gsap.timeline();
    const execute = () => {
      // 1. Identify incoming targets
      const incomingReveal = slide.reveals[toRevealIndex];
      const incomingTargets = incomingReveal
        ? this.resolveTargets(container, incomingReveal.targetIds)
        : [];
      const incomingTargetSet = new Set(incomingTargets);

      if (isSequential) {
        // Query ONLY outer block wrappers so GSAP never writes autoAlpha:0 onto inner duplicate [data-block-id] nodes
        const allBlocks = Array.from(
          container.querySelectorAll<HTMLElement>('.block-wrapper[data-block-id]'),
        );

        // Outgoing elements: all block wrappers that are NOT part of the incoming target
        const outgoingBlocks = allBlocks.filter(
          (el) =>
            !incomingTargetSet.has(el) &&
            !incomingTargets.some((t) => t.contains(el) || el.contains(t)),
        );

        // Ensure any inner duplicate [data-block-id] inside incoming targets stays visible
        incomingTargets.forEach((target) => {
          const nested = target.querySelectorAll<HTMLElement>('[data-block-id]');
          if (nested.length > 0) {
            gsap.set(nested, { clearProps: 'opacity,visibility,transform' });
          }
        });

        // Step 1: Fade out previous blocks immediately and disable pointer events
        if (outgoingBlocks.length > 0) {
          mTo(tl,
            outgoingBlocks,
            {
              autoAlpha: 0,
              scale: 0.94,
              duration: 0.28,
              ease: 'power2.in',
              pointerEvents: 'none',
              overwrite: 'auto',
            },
            0,
          );
        }

        // Item-by-item build: a block already on screen stays put and only its items change.
        let enteringTargets = incomingTargets;
        if (incomingReveal?.visibleItems !== undefined) {
          const previousReveal = slide.reveals[fromRevealIndex];
          const onScreen = new Set(
            previousReveal
              ? this.resolveTargets(container, previousReveal.targetIds)
              : [],
          );
          const staying = incomingTargets.filter((t) => onScreen.has(t));
          enteringTargets = incomingTargets.filter((t) => !onScreen.has(t));

          const items = this.splitItems(staying, incomingReveal.visibleItems);
          const itemTween = {
            duration: Math.max(0.4, incomingReveal.duration),
            ease: incomingReveal.ease,
            overwrite: 'auto' as const,
          };
          if (items.shown.length > 0) {
            mTo(tl, items.shown, { autoAlpha: 1, y: 0, ...itemTween }, 0);
          }
          if (items.hidden.length > 0) {
            mTo(tl, items.hidden, { autoAlpha: 0, y: 14, ...itemTween }, 0);
          }

          const entering = this.splitItems(
            enteringTargets,
            incomingReveal.visibleItems,
          );
          gsap.set(entering.shown, { autoAlpha: 1, y: 0 });
          gsap.set(entering.hidden, { autoAlpha: 0, y: 14 });
        }

        // Step 2: Fade in incoming blocks into center stage cleanly
        if (enteringTargets.length > 0 && incomingReveal) {
          mFromTo(
            tl,
            enteringTargets,
            {
              autoAlpha: 0,
              scale: 0.94,
              y: direction > 0 ? 14 : -14,
            },
            {
              autoAlpha: 1,
              scale: 1,
              y: 0,
              duration: Math.max(0.4, incomingReveal.duration || 0.5),
              ease: incomingReveal.ease || 'power3.out',
              pointerEvents: 'auto',
              overwrite: 'auto',
            },
            outgoingBlocks.length > 0 ? 0.16 : 0,
          );
        }
      } else {
        // Additive mode: when stepping forward, reveal the incoming step
        if (direction > 0 && incomingReveal) {
          this.playRevealStep(container, incomingReveal);
        } else if (direction < 0) {
          // When stepping backward in additive mode, hide the undone steps
          for (let i = fromRevealIndex; i > toRevealIndex; i -= 1) {
            const stepToUndo = slide.reveals[i];
            if (stepToUndo) {
              this.reverseRevealStep(container, stepToUndo);
            }
          }
        }
      }
    };

    if (this.ctx) {
      this.ctx.add(execute);
    } else {
      execute();
    }

    this.activeTimeline = tl;
    return tl;
  }

  /**
   * Plays a single declarative progressive reveal trigger on the current slide.
   */
  public playRevealStep(
    container: HTMLElement,
    reveal: RevealTrigger,
  ): gsap.core.Timeline {
    this.fastForwardActive();

    const targets = this.resolveTargets(container, reveal.targetIds);
    const tl = gsap.timeline({
      defaults: {
        duration: reveal.duration,
        ease: reveal.ease,
        delay: reveal.delay,
      },
    });

    if (targets.length === 0) {
      return tl;
    }

    const execute = () => {
      switch (reveal.preset) {
        case 'fade-up':
          mFromTo(
            tl,
            targets,
            { autoAlpha: 0, y: 28 },
            { autoAlpha: 1, y: 0, stagger: reveal.stagger },
          );
          break;

        case 'stagger-children': {
          // Reveal parent wrapper immediately, then stagger `[data-stagger-item]` children
          gsap.set(targets, { autoAlpha: 1, x: 0, y: 0, scale: 1 });
          const children = targets.flatMap((el) =>
            Array.from(el.querySelectorAll<HTMLElement>('[data-stagger-item]')),
          );
          const animTargets = children.length > 0 ? children : targets;
          mFromTo(
            tl,
            animTargets,
            { autoAlpha: 0, y: 22, scale: 0.97 },
            { autoAlpha: 1, y: 0, scale: 1, stagger: reveal.stagger || 0.1 },
          );
          break;
        }

        case 'scale-pop':
          mFromTo(
            tl,
            targets,
            { autoAlpha: 0, scale: 0.88, y: 12 },
            { autoAlpha: 1, scale: 1, y: 0, stagger: reveal.stagger },
          );
          break;

        case 'bam-stomp':
          mFromTo(
            tl,
            targets,
            { autoAlpha: 0, scale: 2.35, rotation: -3, y: -24 },
            {
              autoAlpha: 1,
              scale: 0.94,
              rotation: 1,
              y: 4,
              duration: Math.max(0.2, reveal.duration * 0.42),
              ease: 'power4.in',
              stagger: reveal.stagger,
            },
          );
          tl.to(targets, {
            x: -8,
            y: 6,
            rotation: -1.5,
            scale: 0.97,
            duration: 0.055,
            ease: 'power2.out',
          })
            .to(targets, {
              x: 7,
              y: -3,
              rotation: 1,
              scale: 1.03,
              duration: 0.055,
              ease: 'power2.out',
            })
            .to(targets, {
              x: -3,
              y: 2,
              rotation: -0.4,
              scale: 0.99,
              duration: 0.05,
              ease: 'power2.out',
            })
            .to(targets, {
              x: 0,
              y: 0,
              rotation: 0,
              scale: 1,
              duration: 0.14,
              ease: 'elastic.out(1, 0.5)',
            });
          break;

        case 'slide-in-right':
          mFromTo(
            tl,
            targets,
            { autoAlpha: 0, x: 42 },
            { autoAlpha: 1, x: 0, stagger: reveal.stagger },
          );
          break;

        case 'highlight-pulse':
          mFromTo(
            tl,
            targets,
            { autoAlpha: 0, scale: 0.96 },
            { autoAlpha: 1, scale: 1 },
          );
          mTo(tl, targets, {
            boxShadow: '0 0 0 2px rgba(245, 158, 11, 0.7), 0 0 32px rgba(245, 158, 11, 0.25)',
            duration: 0.35,
            yoyo: true,
            repeat: 1,
          });
          break;

        case 'focus-dim-others': {
          const allBlocks = Array.from(
            container.querySelectorAll<HTMLElement>('[data-block-id]'),
          );
          const targetSet = new Set(targets);
          // Find any container element for targets or others
          const others = allBlocks.filter((el) => {
            // Must not be in targetSet nor contain a target nor be inside a target
            return !targetSet.has(el) && !targets.some((t) => t.contains(el) || el.contains(t));
          });

          // Stage 1: Previous step fades out and scales down smoothly
          mTo(tl,
            others,
            {
              autoAlpha: 0,
              scale: 0.94,
              duration: Math.max(0.24, reveal.duration * 0.45),
              ease: 'power2.in',
              pointerEvents: 'none',
              overwrite: 'auto',
            },
            0,
          );

          // Stage 2: New active step fades in and scales to 1 in center stage
          mFromTo(
            tl,
            targets,
            { autoAlpha: 0, scale: 0.94, y: 12 },
            {
              autoAlpha: 1,
              scale: 1,
              y: 0,
              duration: reveal.duration,
              ease: reveal.ease || 'power3.out',
              pointerEvents: 'auto',
              overwrite: 'auto',
            },
            Math.max(0.12, reveal.duration * 0.35),
          );
          break;
        }

        case 'counter-roll':
          mFromTo(
            tl,
            targets,
            { autoAlpha: 0, y: 18, scale: 0.95 },
            { autoAlpha: 1, y: 0, scale: 1, stagger: reveal.stagger },
          );
          break;

        case 'ken-burns':
          mFromTo(
            tl,
            targets,
            { autoAlpha: 0, scale: 1.06, y: 10, filter: 'blur(2px)' },
            { autoAlpha: 1, scale: 1, y: 0, filter: 'blur(0px)' },
          );
          break;

        case 'fade-in-out':
          mFromTo(
            tl,
            targets,
            { autoAlpha: 0, y: 12 },
            { autoAlpha: 1, y: 0 },
          );
          mTo(tl, targets, {
            autoAlpha: 0.4,
            duration: 0.7,
            ease: 'sine.inOut',
            yoyo: true,
            repeat: 3,
          });
          break;
      }
    };

    if (this.ctx) {
      this.ctx.add(execute);
    } else {
      execute();
    }

    this.activeTimeline = tl;
    return tl;
  }

  /**
   * Smoothly hides a reveal step when stepping backward with PageUp/ArrowLeft.
   */
  public reverseRevealStep(
    container: HTMLElement,
    reveal: RevealTrigger,
  ): gsap.core.Timeline {
    this.fastForwardActive();
    const targets = this.resolveTargets(container, reveal.targetIds);
    const tl = gsap.timeline();

    if (targets.length === 0) return tl;

    const execute = () => {
      mTo(tl, targets, {
        autoAlpha: 0,
        y: 16,
        duration: Math.min(0.32, reveal.duration * 0.6),
        ease: 'power2.in',
      });
    };

    if (this.ctx) {
      this.ctx.add(execute);
    } else {
      execute();
    }

    this.activeTimeline = tl;
    return tl;
  }

  /**
   * Cinematic entrance for the 5-minute break overlay.
   */
  public playBreakEntrance(container: HTMLElement): void {
    const items = Array.from(
      container.querySelectorAll<HTMLElement>('[data-break-item]'),
    );

    this.activeTimeline?.kill();
    const tl = gsap.timeline();
    const execute = () => {
      mFromTo(
            tl,
        container,
        { autoAlpha: 0, y: 40, scale: 0.94 },
        { autoAlpha: 1, y: 0, scale: 1, duration: 0.6, ease: 'back.out(1.4)' },
      );
      if (items.length > 0) {
        mFromTo(
            tl,
          items,
          { autoAlpha: 0, y: 16 },
          {
            autoAlpha: 1,
            y: 0,
            stagger: 0.08,
            duration: 0.4,
            ease: 'power3.out',
          },
          0.2,
        );
      }
    };

    if (this.ctx) {
      this.ctx.add(execute);
    } else {
      execute();
    }

    this.activeTimeline = tl;
  }

  /**
   * Cinematic entrance for the networking prompt overlay (H).
   */
  public playNetworkingEntrance(container: HTMLElement): void {
    const items = Array.from(
      container.querySelectorAll<HTMLElement>('[data-network-item]'),
    );

    this.activeTimeline?.kill();
    const tl = gsap.timeline();
    const execute = () => {
      mFromTo(
            tl,
        container,
        { autoAlpha: 0, y: 36, scale: 0.95 },
        { autoAlpha: 1, y: 0, scale: 1, duration: 0.6, ease: 'back.out(1.4)' },
      );
      if (items.length > 0) {
        mFromTo(
            tl,
          items,
          { autoAlpha: 0, y: 16 },
          {
            autoAlpha: 1,
            y: 0,
            stagger: 0.08,
            duration: 0.4,
            ease: 'power3.out',
          },
          0.2,
        );
      }
    };

    if (this.ctx) {
      this.ctx.add(execute);
    } else {
      execute();
    }

    this.activeTimeline = tl;
  }

  /**
   * Reveals the slide's audience-question panel after the slide entrance.
   */
  public playAudienceQuestion(container: HTMLElement, delay = 0.25): void {
    const target = container.querySelector<HTMLElement>(
      '[data-audience-question]',
    );
    if (!target) return;

    const tl = gsap.timeline({ delay });
    const execute = () => {
      mFromTo(
            tl,
        target,
        { autoAlpha: 0, y: 18 },
        { autoAlpha: 1, y: 0, duration: 0.55, ease: 'power3.out' },
      );
    };

    if (this.ctx) {
      this.ctx.add(execute);
    } else {
      execute();
    }
  }

  /**
   * Presenter reveal: cascades audience answers into view with depth.
   */
  public playAnswerCascade(
    container: HTMLElement,
    selector = '[data-answer-card]',
  ): void {
    const targets = Array.from(
      container.querySelectorAll<HTMLElement>(selector),
    );
    if (targets.length === 0) return;

    this.activeTimeline?.kill();
    const tl = gsap.timeline();
    const execute = () => {
      gsap.set(targets, {
        autoAlpha: 0,
        y: 26,
        scale: 0.97,
        rotateX: -14,
        transformPerspective: 900,
        transformOrigin: '50% 0%',
      });
      mTo(tl, targets, {
        autoAlpha: 1,
        y: 0,
        scale: 1,
        rotateX: 0,
        duration: 0.5,
        stagger: 0.08,
        ease: 'power3.out',
      });
    };

    if (this.ctx) {
      this.ctx.add(execute);
    } else {
      execute();
    }

    this.activeTimeline = tl;
  }

  /**
   * Waves the 👋 glyph wrapped by SlideStage with `data-hand-wave`.
   * Playful, short, and skipped when the user prefers reduced motion.
   */
  public playHandWave(container: HTMLElement, delay = 0.2): void {
    const targets = Array.from(
      container.querySelectorAll<HTMLElement>('[data-hand-wave]'),
    );
    if (targets.length === 0) return;
    if (isReducedMotion()) {
      return;
    }

    this.waveTimeline?.kill();

    const tl = gsap.timeline({ delay });
    const execute = () => {
      gsap.set(targets, { transformOrigin: '70% 85%', rotation: 0 });
      mTo(tl, targets, {
        rotation: 18,
        duration: 0.18,
        ease: 'sine.inOut',
        yoyo: true,
        repeat: 5,
      });
      mTo(tl, targets, {
        rotation: 0,
        duration: 0.24,
        ease: 'power2.out',
      });
    };

    if (this.ctx) {
      this.ctx.add(execute);
    } else {
      execute();
    }

    this.waveTimeline = tl;
  }

  public dispose(): void {
    if (this.waveTimeline) {
      this.waveTimeline.kill();
      this.waveTimeline = null;
    }
    if (this.activeTimeline) {
      this.activeTimeline.kill();
      this.activeTimeline = null;
    }
    if (this.ctx) {
      this.ctx.revert();
      this.ctx = null;
    }
  }

  /** Splits the `[data-stagger-item]` children of each block at `visibleItems`. */
  private splitItems(
    blocks: HTMLElement[],
    visibleItems: number,
  ): { shown: HTMLElement[]; hidden: HTMLElement[] } {
    const shown: HTMLElement[] = [];
    const hidden: HTMLElement[] = [];
    for (const block of blocks) {
      block
        .querySelectorAll<HTMLElement>('[data-stagger-item]')
        .forEach((item, index) => {
          (index < visibleItems ? shown : hidden).push(item);
        });
    }
    return { shown, hidden };
  }

  private resolveTargets(
    container: HTMLElement,
    targetIds: string[],
  ): HTMLElement[] {
    const resolved: HTMLElement[] = [];
    for (const id of targetIds) {
      const el =
        container.querySelector<HTMLElement>(`.block-wrapper[data-block-id="${id}"]`) ??
        container.querySelector<HTMLElement>(`[data-block-id="${id}"]`);
      if (el) resolved.push(el);
    }
    return resolved;
  }
}

/**
 * Generic overlay entrance (cheat-sheet, toasts, chips): fades the root in
 * and staggers any `[data-overlay-item]` children. Returns a cleanup that
 * reverts the scoped context (call it on unmount).
 */
export function animateOverlayIn(root: HTMLElement): () => void {
  const ctx = gsap.context(() => {
    mFromTo(gsap, root, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.2, ease: 'power2.out' });
    const items = root.querySelectorAll<HTMLElement>('[data-overlay-item]');
    if (items.length > 0) {
      mFromTo(gsap,
        items,
        { autoAlpha: 0, y: 12 },
        { autoAlpha: 1, y: 0, duration: 0.3, stagger: 0.05, ease: 'power3.out' },
      );
    }
  }, root);
  return () => ctx.revert();
}

/**
 * Blackout curtain drop / lift (moved from BlackoutCurtain.tsx so all GSAP
 * lives here). Returns a cleanup that kills the timeline.
 */
export function animateBlackoutCurtain(
  curtain: HTMLElement,
  content: HTMLElement | null,
  active: boolean,
  onLifted: () => void,
): () => void {
  if (active) {
    const tl = gsap.timeline();
    mFromTo(
      tl,
      curtain,
      { yPercent: -100, autoAlpha: 0.4 },
      { yPercent: 0, autoAlpha: 1, duration: 0.55, ease: 'power4.out' },
    );
    if (content) {
      mFromTo(
        tl,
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
  const tl = gsap.timeline({ onComplete: onLifted });
  if (content) {
    mTo(tl, content, { autoAlpha: 0, y: -12, duration: 0.18, ease: 'power2.in' });
  }
  mTo(
    tl,
    curtain,
    { yPercent: -100, autoAlpha: 0.3, duration: 0.45, ease: 'power3.inOut' },
    '-=0.08',
  );
  return () => {
    tl.kill();
  };
}

/**
 * Big question spotlight entrance (moved from QuestionSpotlightOverlay.tsx).
 * Returns a cleanup that reverts the scoped context.
 */
export function animateQuestionSpotlight(
  backdrop: HTMLElement | null,
  card: HTMLElement | null,
  mark: HTMLElement | null,
): () => void {
  const ctx = gsap.context(() => {
    if (backdrop) {
      mFromTo(gsap, backdrop, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.28, ease: 'power2.out' });
    }
    if (card) {
      mFromTo(
        gsap,
        card,
        { autoAlpha: 0, scale: 0.9, y: 24 },
        { autoAlpha: 1, scale: 1, y: 0, duration: 0.45, ease: 'power3.out' },
      );
    }
    if (mark) {
      mFromTo(
        gsap,
        mark,
        { scale: 0.3, rotation: -18, autoAlpha: 0 },
        { scale: 1, rotation: 0, autoAlpha: 1, duration: 0.65, ease: 'back.out(1.7)' },
      );
      mTo(gsap, mark, {
        y: -10,
        duration: 1.8,
        repeat: -1,
        yoyo: true,
        ease: 'sine.inOut',
        delay: 0.65,
      });
    }
  });
  return () => ctx.revert();
}
