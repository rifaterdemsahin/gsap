import type { PresentationDeck, SlideNode } from '../schema/presentationSchema';

export type PresentationPhase =
  | 'PRESENTING'
  | 'DYNAMIC_SHOW_BUFFER'
  | 'BLACKOUT'
  | 'COMPLETED';

export interface ReturnCheckpoint {
  slideIndex: number;
  revealIndex: number;
}

export interface TelemetryEvent {
  id: string;
  timestampMs: number;
  elapsedSec: number;
  type:
    | 'SLIDE_ENTER'
    | 'REVEAL_TRIGGER'
    | 'DETOUR_ENTER'
    | 'DETOUR_EXIT'
    | 'BLACKOUT_TOGGLE'
    | 'PRESENTATION_COMPLETE';
  slideId: string;
  revealId?: string;
  isDynamicShow: boolean;
  meta?: Record<string, string | number | boolean>;
}

export interface PresentationState {
  deck: PresentationDeck;
  phase: PresentationPhase;
  previousPhaseBeforeBlackout: Exclude<PresentationPhase, 'BLACKOUT'>;
  slideIndex: number;
  /** Index of last triggered reveal on current slide (-1 = none yet). */
  revealIndex: number;
  /** Direction of last navigation for GSAP entrance polarity. */
  direction: 1 | -1;
  /** Non-destructive runtime LLM Show detour. */
  activeDetour: SlideNode | null;
  detourRevealIndex: number;
  returnCheckpoint: ReturnCheckpoint | null;
  /** Telemetry session tracking for post-delivery transcript alignment. */
  sessionStartMs: number;
  telemetry: TelemetryEvent[];
  /** Incremented whenever a slide mount or detour swap occurs. */
  navigationEpoch: number;
}

export type PresentationAction =
  | { type: 'NEXT'; nowMs?: number }
  | { type: 'PREV'; nowMs?: number }
  | { type: 'GOTO_SLIDE'; slideIndex: number; nowMs?: number }
  | { type: 'TOGGLE_BLACKOUT'; nowMs?: number }
  | { type: 'ENTER_DYNAMIC_SHOW'; showSlide: SlideNode; nowMs?: number }
  | { type: 'EXIT_DYNAMIC_SHOW'; nowMs?: number }
  | { type: 'RESET'; nowMs?: number }
  | {
      type: 'RESTORE_POSITION';
      slideIndex: number;
      revealIndex: number;
      nowMs?: number;
    }
  | { type: 'REPLACE_DECK'; deck: PresentationDeck; nowMs?: number }
  | {
      type: 'INSERT_BLOCK_ON_CURRENT_SLIDE';
      block: SlideNode['blocks'][number];
      nowMs?: number;
    };

let eventCounter = 0;

function createTelemetryEvent(
  sessionStartMs: number,
  nowMs: number,
  payload: Omit<TelemetryEvent, 'id' | 'timestampMs' | 'elapsedSec'>,
): TelemetryEvent {
  eventCounter += 1;
  return {
    id: `tel-${eventCounter}`,
    timestampMs: nowMs,
    elapsedSec: Number(((nowMs - sessionStartMs) / 1000).toFixed(2)),
    ...payload,
  };
}

/**
 * Computes the initial reveal index after entering a slide:
 * automatically advances through leading `auto-after-enter` / `auto-after-previous` triggers.
 */
export function computeAutoRevealIndex(slide: SlideNode): number {
  let idx = -1;
  for (let i = 0; i < slide.reveals.length; i += 1) {
    const rev = slide.reveals[i];
    if (
      (i === 0 && rev.trigger === 'auto-after-enter') ||
      (i > 0 && idx === i - 1 && rev.trigger === 'auto-after-previous')
    ) {
      idx = i;
    } else {
      break;
    }
  }
  return idx;
}

export function createInitialPresentationState(
  deck: PresentationDeck,
  nowMs: number = Date.now(),
): PresentationState {
  const firstSlide = deck.slides[0];
  const initialRevealIdx = computeAutoRevealIndex(firstSlide);

  const initialTelemetry: TelemetryEvent[] = [
    createTelemetryEvent(nowMs, nowMs, {
      type: 'SLIDE_ENTER',
      slideId: firstSlide.id,
      isDynamicShow: false,
      meta: { slideIndex: 0 },
    }),
  ];

  if (initialRevealIdx >= 0) {
    initialTelemetry.push(
      createTelemetryEvent(nowMs, nowMs, {
        type: 'REVEAL_TRIGGER',
        slideId: firstSlide.id,
        revealId: firstSlide.reveals[initialRevealIdx].id,
        isDynamicShow: false,
      }),
    );
  }

  return {
    deck,
    phase: 'PRESENTING',
    previousPhaseBeforeBlackout: 'PRESENTING',
    slideIndex: 0,
    revealIndex: initialRevealIdx,
    direction: 1,
    activeDetour: null,
    detourRevealIndex: -1,
    returnCheckpoint: null,
    sessionStartMs: nowMs,
    telemetry: initialTelemetry,
    navigationEpoch: 1,
  };
}

export function getActiveSlide(state: PresentationState): SlideNode {
  if (state.phase === 'DYNAMIC_SHOW_BUFFER' && state.activeDetour) {
    return state.activeDetour;
  }
  return state.deck.slides[state.slideIndex];
}

export function getActiveRevealIndex(state: PresentationState): number {
  if (state.phase === 'DYNAMIC_SHOW_BUFFER' && state.activeDetour) {
    return state.detourRevealIndex;
  }
  return state.revealIndex;
}

/**
 * Pure, deterministic Finite State Machine for the presentation loop.
 * Handles hardware clicker navigation, progressive reveals, blackout curtain,
 * and non-destructive dynamic LLM Show detours.
 */
export function presentationReducer(
  state: PresentationState,
  action: PresentationAction,
): PresentationState {
  const nowMs = action.nowMs ?? Date.now();

  switch (action.type) {
    case 'REPLACE_DECK': {
      return createInitialPresentationState(action.deck, nowMs);
    }

    case 'INSERT_BLOCK_ON_CURRENT_SLIDE': {
      const updatedSlides = state.deck.slides.map((slide, idx) =>
        idx === state.slideIndex
          ? { ...slide, blocks: [...slide.blocks, action.block] }
          : slide,
      );
      return {
        ...state,
        deck: { ...state.deck, slides: updatedSlides },
      };
    }

    case 'RESET': {
      return createInitialPresentationState(state.deck, nowMs);
    }

    case 'RESTORE_POSITION': {
      // Undo for RESET: jump back to the exact slide and reveal step.
      const jumped = presentationReducer(state, {
        type: 'GOTO_SLIDE',
        slideIndex: action.slideIndex,
        nowMs,
      });
      const slide = jumped.deck.slides[jumped.slideIndex];
      const revealIndex = Math.max(
        jumped.revealIndex,
        Math.min(action.revealIndex, slide.reveals.length - 1),
      );
      return { ...jumped, revealIndex, direction: -1 };
    }

    case 'TOGGLE_BLACKOUT': {
      if (state.phase === 'BLACKOUT') {
        return {
          ...state,
          phase: state.previousPhaseBeforeBlackout,
          telemetry: [
            ...state.telemetry,
            createTelemetryEvent(state.sessionStartMs, nowMs, {
              type: 'BLACKOUT_TOGGLE',
              slideId: getActiveSlide(state).id,
              isDynamicShow: state.previousPhaseBeforeBlackout === 'DYNAMIC_SHOW_BUFFER',
              meta: { blackout: false },
            }),
          ],
        };
      }
      return {
        ...state,
        phase: 'BLACKOUT',
        previousPhaseBeforeBlackout: state.phase,
        telemetry: [
          ...state.telemetry,
          createTelemetryEvent(state.sessionStartMs, nowMs, {
            type: 'BLACKOUT_TOGGLE',
            slideId: getActiveSlide(state).id,
            isDynamicShow: state.phase === 'DYNAMIC_SHOW_BUFFER',
            meta: { blackout: true },
          }),
        ],
      };
    }

    case 'ENTER_DYNAMIC_SHOW': {
      // Preserve the exact main-deck checkpoint (if already in a detour, keep the original checkpoint!)
      const checkpoint: ReturnCheckpoint = state.returnCheckpoint ?? {
        slideIndex: state.slideIndex,
        revealIndex: state.revealIndex,
      };
      const autoIdx = computeAutoRevealIndex(action.showSlide);

      return {
        ...state,
        phase: 'DYNAMIC_SHOW_BUFFER',
        previousPhaseBeforeBlackout: 'DYNAMIC_SHOW_BUFFER',
        activeDetour: action.showSlide,
        detourRevealIndex: autoIdx,
        returnCheckpoint: checkpoint,
        direction: 1,
        navigationEpoch: state.navigationEpoch + 1,
        telemetry: [
          ...state.telemetry,
          createTelemetryEvent(state.sessionStartMs, nowMs, {
            type: 'DETOUR_ENTER',
            slideId: action.showSlide.id,
            isDynamicShow: true,
            meta: {
              returnSlideIndex: checkpoint.slideIndex,
              returnRevealIndex: checkpoint.revealIndex,
            },
          }),
        ],
      };
    }

    case 'EXIT_DYNAMIC_SHOW': {
      if (!state.activeDetour || !state.returnCheckpoint) {
        return state;
      }
      const { slideIndex, revealIndex } = state.returnCheckpoint;
      const resumedSlide = state.deck.slides[slideIndex];

      return {
        ...state,
        phase: 'PRESENTING',
        previousPhaseBeforeBlackout: 'PRESENTING',
        slideIndex,
        revealIndex,
        activeDetour: null,
        detourRevealIndex: -1,
        returnCheckpoint: null,
        direction: 1,
        navigationEpoch: state.navigationEpoch + 1,
        telemetry: [
          ...state.telemetry,
          createTelemetryEvent(state.sessionStartMs, nowMs, {
            type: 'DETOUR_EXIT',
            slideId: state.activeDetour.id,
            isDynamicShow: true,
            meta: { resumedSlideId: resumedSlide.id },
          }),
          createTelemetryEvent(state.sessionStartMs, nowMs, {
            type: 'SLIDE_ENTER',
            slideId: resumedSlide.id,
            isDynamicShow: false,
            meta: { resumedFromDetour: true },
          }),
        ],
      };
    }

    case 'NEXT': {
      if (state.phase === 'BLACKOUT') {
        // Clicking next during blackout smoothly lifts the curtain
        return presentationReducer(state, { type: 'TOGGLE_BLACKOUT', nowMs });
      }

      // Dynamic Show Detour Loop
      if (state.phase === 'DYNAMIC_SHOW_BUFFER' && state.activeDetour) {
        const nextDetourReveal = state.detourRevealIndex + 1;
        if (nextDetourReveal < state.activeDetour.reveals.length) {
          return {
            ...state,
            detourRevealIndex: nextDetourReveal,
            direction: 1,
            telemetry: [
              ...state.telemetry,
              createTelemetryEvent(state.sessionStartMs, nowMs, {
                type: 'REVEAL_TRIGGER',
                slideId: state.activeDetour.id,
                revealId: state.activeDetour.reveals[nextDetourReveal].id,
                isDynamicShow: true,
              }),
            ],
          };
        }
        // Final reveal of dynamic Show completed -> cleanly return to main deck checkpoint
        return presentationReducer(state, { type: 'EXIT_DYNAMIC_SHOW', nowMs });
      }

      const currentSlide = state.deck.slides[state.slideIndex];
      const nextReveal = state.revealIndex + 1;

      // Progressive reveal within current slide
      if (nextReveal < currentSlide.reveals.length) {
        return {
          ...state,
          phase: 'PRESENTING',
          revealIndex: nextReveal,
          direction: 1,
          telemetry: [
            ...state.telemetry,
            createTelemetryEvent(state.sessionStartMs, nowMs, {
              type: 'REVEAL_TRIGGER',
              slideId: currentSlide.id,
              revealId: currentSlide.reveals[nextReveal].id,
              isDynamicShow: false,
            }),
          ],
        };
      }

      // Advance to next slide
      const nextSlideIndex = state.slideIndex + 1;
      if (nextSlideIndex < state.deck.slides.length) {
        const nextSlide = state.deck.slides[nextSlideIndex];
        const autoIdx = computeAutoRevealIndex(nextSlide);
        return {
          ...state,
          phase: 'PRESENTING',
          slideIndex: nextSlideIndex,
          revealIndex: autoIdx,
          direction: 1,
          navigationEpoch: state.navigationEpoch + 1,
          telemetry: [
            ...state.telemetry,
            createTelemetryEvent(state.sessionStartMs, nowMs, {
              type: 'SLIDE_ENTER',
              slideId: nextSlide.id,
              isDynamicShow: false,
              meta: { slideIndex: nextSlideIndex },
            }),
          ],
        };
      }

      // Already at last reveal of last slide -> mark COMPLETED
      if (state.phase !== 'COMPLETED') {
        return {
          ...state,
          phase: 'COMPLETED',
          telemetry: [
            ...state.telemetry,
            createTelemetryEvent(state.sessionStartMs, nowMs, {
              type: 'PRESENTATION_COMPLETE',
              slideId: currentSlide.id,
              isDynamicShow: false,
            }),
          ],
        };
      }
      return state;
    }

    case 'PREV': {
      if (state.phase === 'BLACKOUT') {
        return presentationReducer(state, { type: 'TOGGLE_BLACKOUT', nowMs });
      }

      // Inside Dynamic Show Detour: rewind reveal or exit detour
      if (state.phase === 'DYNAMIC_SHOW_BUFFER' && state.activeDetour) {
        const minDetourIdx = computeAutoRevealIndex(state.activeDetour);
        if (state.detourRevealIndex > minDetourIdx) {
          return {
            ...state,
            detourRevealIndex: state.detourRevealIndex - 1,
            direction: -1,
          };
        }
        return presentationReducer(state, { type: 'EXIT_DYNAMIC_SHOW', nowMs });
      }

      const currentSlide = state.deck.slides[state.slideIndex];
      const minRevealIdx = computeAutoRevealIndex(currentSlide);

      // Rewind progressive reveal on current slide
      if (state.revealIndex > minRevealIdx) {
        return {
          ...state,
          phase: 'PRESENTING',
          revealIndex: state.revealIndex - 1,
          direction: -1,
        };
      }

      // Move to previous slide (fully revealed)
      const prevSlideIndex = state.slideIndex - 1;
      if (prevSlideIndex >= 0) {
        const prevSlide = state.deck.slides[prevSlideIndex];
        return {
          ...state,
          phase: 'PRESENTING',
          slideIndex: prevSlideIndex,
          revealIndex: prevSlide.reveals.length - 1,
          direction: -1,
          navigationEpoch: state.navigationEpoch + 1,
          telemetry: [
            ...state.telemetry,
            createTelemetryEvent(state.sessionStartMs, nowMs, {
              type: 'SLIDE_ENTER',
              slideId: prevSlide.id,
              isDynamicShow: false,
              meta: { slideIndex: prevSlideIndex, direction: 'prev' },
            }),
          ],
        };
      }

      return state;
    }

    case 'GOTO_SLIDE': {
      const clamped = Math.max(
        0,
        Math.min(action.slideIndex, state.deck.slides.length - 1),
      );
      const targetSlide = state.deck.slides[clamped];
      const autoIdx = computeAutoRevealIndex(targetSlide);

      return {
        ...state,
        phase: 'PRESENTING',
        previousPhaseBeforeBlackout: 'PRESENTING',
        slideIndex: clamped,
        revealIndex: autoIdx,
        activeDetour: null,
        detourRevealIndex: -1,
        returnCheckpoint: null,
        direction: clamped >= state.slideIndex ? 1 : -1,
        navigationEpoch: state.navigationEpoch + 1,
        telemetry: [
          ...state.telemetry,
          createTelemetryEvent(state.sessionStartMs, nowMs, {
            type: 'SLIDE_ENTER',
            slideId: targetSlide.id,
            isDynamicShow: false,
            meta: { slideIndex: clamped, jump: true },
          }),
        ],
      };
    }

    default:
      return state;
  }
}
