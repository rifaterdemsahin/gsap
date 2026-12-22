import { z } from 'zod';

/**
 * Strict separation of presentation content and animation directives.
 *
 * Notice how the schema declares *semantic* animation intents (presets, stagger,
 * duration, ease tokens, target element IDs) rather than imperative GSAP code.
 * The GSAP Orchestrator interprets these declarative triggers at runtime.
 */

export const TransitionPresetSchema = z.enum([
  'fade',
  'slide-left',
  'slide-up',
  'zoom-depth',
  'morph-cut',
]);

export const RevealPresetSchema = z.enum([
  'fade-up',
  'stagger-children',
  'scale-pop',
  'slide-in-right',
  'highlight-pulse',
  'focus-dim-others',
  'counter-roll',
  'ken-burns',
  'fade-in-out',
  'bam-stomp',
]);

export const EaseTokenSchema = z.enum([
  'power2.out',
  'power3.out',
  'power4.out',
  'expo.out',
  'back.out(1.4)',
  'elastic.out(1, 0.75)',
  'none',
]);

export const TriggerSourceSchema = z.enum([
  'clicker-next',
  'auto-after-enter',
  'auto-after-previous',
  'voice-cue',
]);

export const PacingConstraintSchema = z.object({
  minDurationSec: z.number().nonnegative().default(10),
  targetDurationSec: z.number().positive().default(45),
  maxDurationSec: z.number().positive().default(90),
  targetWpm: z.number().min(80).max(240).default(145),
  /** Optional anchor phrases used by the post-delivery transcript aligner. */
  cuePhrases: z.array(z.string()).default([]),
});

export const RevealTriggerSchema = z.object({
  id: z.string().min(1),
  /** Matches `data-block-id` on visual elements rendered in the slide. */
  targetIds: z.array(z.string().min(1)).min(1),
  /**
   * Shows only the first N items (flow nodes, bullets, metrics) of the target
   * blocks, so consecutive reveals can build one block up item by item.
   */
  visibleItems: z.number().int().positive().optional(),
  preset: RevealPresetSchema.default('fade-up'),
  trigger: TriggerSourceSchema.default('clicker-next'),
  duration: z.number().positive().max(10).default(0.65),
  stagger: z.number().nonnegative().max(2).default(0.09),
  delay: z.number().nonnegative().max(10).default(0),
  ease: EaseTokenSchema.default('power3.out'),
  /** Narrative cue shown in Presenter HUD when this step is active. */
  presenterCue: z.string().optional(),
  /** Optional pacing budget for this specific reveal beat (seconds). */
  beatBudgetSec: z.number().positive().optional(),
});

export const QrCodeConfigSchema = z.object({
  payload: z.string().min(1),
  label: z.string().optional(),
  caption: z.string().optional(),
});

export const VisualBlockSchema = z.discriminatedUnion('type', [
  z.object({
    id: z.string().min(1),
    type: z.literal('hero'),
    eyebrow: z.string().optional(),
    headline: z.string(),
    subheadline: z.string().optional(),
    badges: z.array(z.string()).default([]),
    /** Adds a GSAP wave to any 👋 in the headline. */
    waveEmoji: z.boolean().default(true),
  }),
  z.object({
    id: z.string().min(1),
    type: z.literal('bullet-list'),
    heading: z.string().optional(),
    items: z
      .array(
        z.object({
          title: z.string(),
          detail: z.string(),
          tag: z.string().optional(),
          qrCode: QrCodeConfigSchema.optional(),
          actionButton: z
            .object({
              label: z.string().min(1),
              action: z.enum(['open-send-email']),
            })
            .optional(),
        }),
      )
      .min(1),
  }),
  z.object({
    id: z.string().min(1),
    type: z.literal('metric-grid'),
    heading: z.string().optional(),
    metrics: z
      .array(
        z.object({
          label: z.string(),
          value: z.string(),
          delta: z.string().optional(),
          accent: z.enum(['cyan', 'violet', 'emerald', 'amber', 'rose']).default('cyan'),
        }),
      )
      .min(1),
  }),
  z.object({
    id: z.string().min(1),
    type: z.literal('architecture-flow'),
    heading: z.string().optional(),
    nodes: z
      .array(
        z.object({
          id: z.string(),
          label: z.string(),
          role: z.string(),
          emphasis: z.boolean().default(false),
          icon: z.enum(['github']).optional(),
          qrCode: QrCodeConfigSchema.optional(),
        }),
      )
      .min(2),
  }),
  z.object({
    id: z.string().min(1),
    type: z.literal('code-snippet'),
    filename: z.string(),
    language: z.string().default('typescript'),
    code: z.string(),
    caption: z.string().optional(),
    verticalRevealStages: z.number().int().min(2).max(8).optional(),
    revealDirection: z.enum(['top-to-bottom', 'right-to-left', 'left-to-right']).optional(),
  }),
  z.object({
    id: z.string().min(1),
    type: z.literal('callout'),
    tone: z.enum(['info', 'insight', 'warning', 'dynamic']).default('insight'),
    title: z.string(),
    body: z.string(),
    qrPosition: z.enum(['side', 'bottom']).default('side').optional(),
    qrCode: z
      .object({
        payload: z.string().min(1),
        label: z.string().optional(),
        caption: z.string().optional(),
    verticalRevealStages: z.number().int().min(2).max(8).optional(),
    revealDirection: z.enum(['top-to-bottom', 'right-to-left', 'left-to-right']).optional(),
      })
      .optional(),
    countdown: z
      .object({
        label: z.string().default('Starting in'),
        seconds: z.number().int().positive().max(3600).default(300),
        startedLabel: z.string().default('We are starting now!'),
      })
      .optional(),
    link: z
      .object({
        url: z.string().url(),
        label: z.string().default('Open link'),
        copyLabel: z.string().default('Copy link'),
      })
      .optional(),
  }),
  z.object({
    id: z.string().min(1),
    type: z.literal('image'),
    src: z.string().min(1),
    alt: z.string().default('Presentation image'),
    caption: z.string().optional(),
    verticalRevealStages: z.number().int().min(2).max(8).optional(),
    revealDirection: z.enum(['top-to-bottom', 'right-to-left', 'left-to-right']).optional(),
    maxHeightPx: z.number().positive().max(900).default(440),
    align: z.enum(['left', 'center', 'right']).default('left'),
  }),
]);

export const DynamicShowOriginSchema = z.object({
  questionId: z.string(),
  questionText: z.string(),
  askedBy: z.string().default('Audience'),
  generatedAtIso: z.string(),
  provider: z.string(),
  groundedSlideId: z.string(),
});

export const SlideNodeSchema = z.object({
  id: z.string().min(1),
  slug: z.string().min(1),
  section: z.string().default('Main'),
  layout: z
    .enum(['center-stage', 'split-columns', 'top-down', 'showcase'])
    .default('top-down'),
  accent: z.enum(['cyan', 'violet', 'emerald', 'amber', 'rose']).default('cyan'),
  transition: z
    .object({
      preset: TransitionPresetSchema.default('slide-left'),
      duration: z.number().positive().max(4).default(0.65),
      ease: EaseTokenSchema.default('power3.out'),
    })
    .default({}),
  narrative: z.object({
    title: z.string(),
    summary: z.string(),
    speakerNotes: z.string(),
  }),
  /** Optional ready-made audience question tied to this slide. */
  audienceQuestion: z
    .object({
      id: z.string().min(1),
      prompt: z.string().min(1),
      placeholder: z.string().default('Type your answer…'),
      maxLength: z.number().int().positive().max(2000).default(600),
    })
    .optional(),
  blocks: z.array(VisualBlockSchema).min(1),
  /** Ordered progressive reveal triggers executed via clicker or auto cues. */
  reveals: z.array(RevealTriggerSchema).default([]),
  pacing: PacingConstraintSchema.default({}),
  /** Present only for runtime LLM-synthesized 'Show' segments. */
  dynamicOrigin: DynamicShowOriginSchema.optional(),
});

export const PresentationMetaSchema = z.object({
  id: z.string().min(1),
  version: z.string().default('1.0.0'),
  title: z.string(),
  subtitle: z.string().optional(),
  author: z.string().default('Engineering Architecture'),
  totalTargetDurationSec: z.number().positive().default(300),
  defaultWpm: z.number().min(80).max(240).default(145),
  clickerDebounceMs: z.number().min(50).max(1500).default(180),
});

export const PresentationSchema = z.object({
  schemaVersion: z.literal('1.0'),
  meta: PresentationMetaSchema,
  slides: z.array(SlideNodeSchema).min(1),
});

export type TransitionPreset = z.infer<typeof TransitionPresetSchema>;
export type RevealPreset = z.infer<typeof RevealPresetSchema>;
export type EaseToken = z.infer<typeof EaseTokenSchema>;
export type TriggerSource = z.infer<typeof TriggerSourceSchema>;
export type PacingConstraint = z.infer<typeof PacingConstraintSchema>;
export type RevealTrigger = z.infer<typeof RevealTriggerSchema>;
export type VisualBlock = z.infer<typeof VisualBlockSchema>;
export type DynamicShowOrigin = z.infer<typeof DynamicShowOriginSchema>;
export type SlideNode = z.infer<typeof SlideNodeSchema>;
export type PresentationMeta = z.infer<typeof PresentationMetaSchema>;
export type PresentationDeck = z.infer<typeof PresentationSchema>;
