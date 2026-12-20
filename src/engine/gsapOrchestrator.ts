import gsap from 'gsap';
import type {
  RevealTrigger,
  SlideNode,
} from '../schema/presentationSchema';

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

    const run = () => {
      reveals.forEach((reveal, index) => {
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
                    : 1,
            });
          }
        }
      });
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
          tl.fromTo(container, { autoAlpha: 0 }, { autoAlpha: 1 });
          break;

        case 'slide-left':
          tl.fromTo(
            container,
            { autoAlpha: 0, x: direction * 72 },
            { autoAlpha: 1, x: 0 },
          );
          break;

        case 'slide-up':
          tl.fromTo(
            container,
            { autoAlpha: 0, y: direction * 54 },
            { autoAlpha: 1, y: 0 },
          );
          break;

        case 'zoom-depth':
          tl.fromTo(
            container,
            { autoAlpha: 0, scale: direction > 0 ? 0.94 : 1.06 },
            { autoAlpha: 1, scale: 1 },
          );
          break;

        case 'morph-cut':
          tl.fromTo(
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
          tl.to(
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

        // Step 2: Fade in incoming blocks into center stage cleanly
        if (incomingTargets.length > 0 && incomingReveal) {
          tl.fromTo(
            incomingTargets,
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
          tl.fromTo(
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
          tl.fromTo(
            animTargets,
            { autoAlpha: 0, y: 22, scale: 0.97 },
            { autoAlpha: 1, y: 0, scale: 1, stagger: reveal.stagger || 0.1 },
          );
          break;
        }

        case 'scale-pop':
          tl.fromTo(
            targets,
            { autoAlpha: 0, scale: 0.88, y: 12 },
            { autoAlpha: 1, scale: 1, y: 0, stagger: reveal.stagger },
          );
          break;

        case 'slide-in-right':
          tl.fromTo(
            targets,
            { autoAlpha: 0, x: 42 },
            { autoAlpha: 1, x: 0, stagger: reveal.stagger },
          );
          break;

        case 'highlight-pulse':
          tl.fromTo(
            targets,
            { autoAlpha: 0, scale: 0.96 },
            { autoAlpha: 1, scale: 1 },
          ).to(targets, {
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
          tl.to(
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
          tl.fromTo(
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
          tl.fromTo(
            targets,
            { autoAlpha: 0, y: 18, scale: 0.95 },
            { autoAlpha: 1, y: 0, scale: 1, stagger: reveal.stagger },
          );
          break;

        case 'ken-burns':
          tl.fromTo(
            targets,
            { autoAlpha: 0, scale: 1.06, y: 10, filter: 'blur(2px)' },
            { autoAlpha: 1, scale: 1, y: 0, filter: 'blur(0px)' },
          );
          break;

        case 'fade-in-out':
          tl.fromTo(
            targets,
            { autoAlpha: 0, y: 12 },
            { autoAlpha: 1, y: 0 },
          ).to(targets, {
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
      tl.to(targets, {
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
      tl.fromTo(
        container,
        { autoAlpha: 0, y: 40, scale: 0.94 },
        { autoAlpha: 1, y: 0, scale: 1, duration: 0.6, ease: 'back.out(1.4)' },
      );
      if (items.length > 0) {
        tl.fromTo(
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
      tl.fromTo(
        container,
        { autoAlpha: 0, y: 36, scale: 0.95 },
        { autoAlpha: 1, y: 0, scale: 1, duration: 0.6, ease: 'back.out(1.4)' },
      );
      if (items.length > 0) {
        tl.fromTo(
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
      tl.fromTo(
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
  public playAnswerCascade(container: HTMLElement): void {
    const targets = Array.from(
      container.querySelectorAll<HTMLElement>('[data-answer-card]'),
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
      tl.to(targets, {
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
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }

    this.waveTimeline?.kill();

    const tl = gsap.timeline({ delay });
    const execute = () => {
      gsap.set(targets, { transformOrigin: '70% 85%', rotation: 0 });
      tl.to(targets, {
        rotation: 18,
        duration: 0.18,
        ease: 'sine.inOut',
        yoyo: true,
        repeat: 5,
      }).to(targets, {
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
    gsap.fromTo(root, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.2, ease: 'power2.out' });
    const items = root.querySelectorAll<HTMLElement>('[data-overlay-item]');
    if (items.length > 0) {
      gsap.fromTo(
        items,
        { autoAlpha: 0, y: 12 },
        { autoAlpha: 1, y: 0, duration: 0.3, stagger: 0.05, ease: 'power3.out' },
      );
    }
  }, root);
  return () => ctx.revert();
}
