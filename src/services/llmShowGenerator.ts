import {
  SlideNodeSchema,
  type PresentationDeck,
  type SlideNode,
} from '../schema/presentationSchema';

export interface AudienceQuestion {
  id: string;
  questionText: string;
  askedBy: string;
  receivedAtIso: string;
  priority: 'normal' | 'high';
}

export interface LlmProviderConfig {
  endpoint?: string;
  apiKey?: string;
  model?: string;
}

export interface GenerateShowInput {
  question: AudienceQuestion;
  currentSlide: SlideNode;
  deck: PresentationDeck;
  config?: LlmProviderConfig;
}

export interface GenerateShowResult {
  slide: SlideNode;
  provider: string;
  latencyMs: number;
  usedFallback: boolean;
}

const SYSTEM_PROMPT = `You are KineticDeck's live Show Synthesizer.
Given an audience question and the active presentation slide context, return ONLY valid JSON matching the KineticDeck SlideNode schema:
{
  "id": "dynamic-show-<short-id>",
  "slug": "dynamic-show",
  "section": "LIVE Q&A SHOW",
  "layout": "top-down",
  "accent": "amber",
  "transition": { "preset": "morph-cut", "duration": 0.6, "ease": "expo.out" },
  "narrative": { "title": "...", "summary": "...", "speakerNotes": "..." },
  "blocks": [
    { "id": "dyn-callout", "type": "callout", "tone": "dynamic", "title": "...", "body": "..." },
    { "id": "dyn-points", "type": "bullet-list", "heading": "...", "items": [{ "title": "...", "detail": "...", "tag": "..." }] }
  ],
  "reveals": [
    { "id": "dyn-rev-1", "targetIds": ["dyn-callout"], "preset": "scale-pop", "trigger": "auto-after-enter", "duration": 0.55, "stagger": 0.08, "delay": 0, "ease": "back.out(1.4)", "presenterCue": "..." },
    { "id": "dyn-rev-2", "targetIds": ["dyn-points"], "preset": "stagger-children", "trigger": "clicker-next", "duration": 0.6, "stagger": 0.1, "delay": 0, "ease": "power3.out", "presenterCue": "..." }
  ],
  "pacing": { "minDurationSec": 20, "targetDurationSec": 45, "maxDurationSec": 75, "targetWpm": 140, "cuePhrases": ["live question"] }
}
Keep copy crisp, executive-ready, and grounded in the current presentation.`;

/**
 * Generates a contextual, schema-validated 'Show' SlideNode from an audience question.
 * Uses the configured OpenAI-compatible LLM endpoint when available, with automatic
 * Zod Gatekeeper validation and a deterministic local fallback synthesizer.
 */
export async function generateDynamicShowSlide(
  input: GenerateShowInput,
): Promise<GenerateShowResult> {
  const startedAt = performance.now();
  const endpoint =
    input.config?.endpoint || import.meta.env.VITE_LLM_ENDPOINT || '';
  const apiKey =
    input.config?.apiKey || import.meta.env.VITE_LLM_API_KEY || '';
  const model =
    input.config?.model || import.meta.env.VITE_LLM_MODEL || 'gpt-4o-mini';

  if (endpoint && apiKey) {
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          temperature: 0.4,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: SYSTEM_PROMPT },
            {
              role: 'user',
              content: JSON.stringify({
                deckTitle: input.deck.meta.title,
                currentSlideTitle: input.currentSlide.narrative.title,
                currentSlideSummary: input.currentSlide.narrative.summary,
                audienceQuestion: input.question.questionText,
                askedBy: input.question.askedBy,
              }),
            },
          ],
        }),
      });

      if (response.ok) {
        const data = (await response.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const content = data.choices?.[0]?.message?.content;
        if (content) {
          const parsed = JSON.parse(content) as Record<string, unknown>;
          const enriched = {
            ...parsed,
            id: `dynamic-show-${input.question.id}`,
            dynamicOrigin: {
              questionId: input.question.id,
              questionText: input.question.questionText,
              askedBy: input.question.askedBy,
              generatedAtIso: new Date().toISOString(),
              provider: `remote:${model}`,
              groundedSlideId: input.currentSlide.id,
            },
          };

          const validated = SlideNodeSchema.safeParse(enriched);
          if (validated.success) {
            return {
              slide: validated.data,
              provider: `remote:${model}`,
              latencyMs: Math.round(performance.now() - startedAt),
              usedFallback: false,
            };
          }
        }
      }
    } catch {
      // Fall through cleanly to local synthesizer so live stage never fails.
    }
  }

  // Simulate realistic async synthesis latency in browser for smooth UX feedback
  await new Promise((resolve) => setTimeout(resolve, 420));

  const fallbackSlide = buildLocalContextualShow(input);
  return {
    slide: fallbackSlide,
    provider: 'local-architectural-synthesizer',
    latencyMs: Math.round(performance.now() - startedAt),
    usedFallback: true,
  };
}

/**
 * Deterministic, schema-compliant local Show synthesizer grounded in the active
 * slide and question topic. Guarantees 100% Zod compliance offline or during network loss.
 */
export function buildLocalContextualShow(input: GenerateShowInput): SlideNode {
  const { question, currentSlide, deck } = input;
  const qLower = question.questionText.toLowerCase();

  let angleTag = 'ARCHITECTURE';
  let strategicAnswer = `Directly extending "${currentSlide.narrative.title}" within ${deck.meta.title}, we isolate runtime mutations behind a strict schema boundary so live adaptations never destabilize the core loop.`;
  let points: Array<{ title: string; detail: string; tag: string }> = [
    {
      title: 'Isolated Detour Execution',
      detail: `The FSM snapshots slide "${currentSlide.slug}" and its active reveal index before mounting this Show segment.`,
      tag: 'FSM',
    },
    {
      title: 'Schema-Validated Generation',
      detail: 'Every dynamically generated block and GSAP reveal token passes Zod validation prior to stage injection.',
      tag: 'SAFETY',
    },
    {
      title: 'Zero-Friction Return',
      detail: 'Pressing Next on the final reveal pops the detour and restores the exact presenter checkpoint.',
      tag: 'UX',
    },
  ];

  if (qLower.includes('latency') || qLower.includes('perf') || qLower.includes('fps') || qLower.includes('fast')) {
    angleTag = 'PERFORMANCE';
    strategicAnswer = `To preserve 60fps during live LLM generation, synthesis executes asynchronously in the Dynamic Buffer while GSAP animates strictly GPU-composited transforms (translate/scale/opacity).`;
    points = [
      {
        title: 'Non-Blocking Buffer Queue',
        detail: 'LLM HTTP calls run off the render critical path; presenters only inject Show segments once status reaches READY.',
        tag: 'ASYNC',
      },
      {
        title: 'GPU-Only GSAP Properties',
        detail: 'All reveal presets animate transform and autoAlpha—avoiding layout thrashing even on 4K projector outputs.',
        tag: '60 FPS',
      },
      {
        title: 'Deterministic Local Fallback',
        detail: 'If venue Wi-Fi drops, the synthesizer gracefully degrades to local structured cards within <500ms.',
        tag: 'RESILIENCE',
      },
    ];
  } else if (qLower.includes('hallucinat') || qLower.includes('safe') || qLower.includes('security') || qLower.includes('break')) {
    angleTag = 'GUARDRAILS';
    strategicAnswer = `LLM outputs are treated as untrusted external payloads: they never execute code or raw HTML, and must pass Zod structural + referential validation before entering the stage.`;
    points = [
      {
        title: 'Declarative Block Allowlist',
        detail: 'The LLM can only emit predefined React component schemas (hero, bullet-list, metric-grid, callout, architecture-flow).',
        tag: 'ZOD',
      },
      {
        title: 'Referential Integrity Gate',
        detail: 'Every GSAP reveal targetId is verified against block IDs so broken timelines cannot crash the stage.',
        tag: 'VERIFY',
      },
      {
        title: 'Moderator Approval Stage',
        detail: 'Generated Shows sit in the Ready Buffer until explicitly injected by the speaker or producer.',
        tag: 'HUMAN-IN-LOOP',
      },
    ];
  } else if (qLower.includes('transcript') || qLower.includes('pacing') || qLower.includes('time')) {
    angleTag = 'TELEMETRY';
    strategicAnswer = `Dynamic Shows emit dedicated DETOUR_ENTER and DETOUR_EXIT telemetry events so post-delivery transcript analysis cleanly separates Q&A time from base slide pacing budgets.`;
    points = [
      {
        title: 'Isolated Detour Clocks',
        detail: 'Time spent answering live questions does not falsely inflate the base slide overrun metrics.',
        tag: 'METRICS',
      },
      {
        title: 'Transcript Attribution',
        detail: 'Utterances inside detour windows are tagged as audience Q&A to surface recurring questions for future decks.',
        tag: 'INSIGHT',
      },
      {
        title: 'Bulk Schema Feedback',
        detail: 'Frequent audience detours can be promoted into permanent YAML slides during post-talk patch review.',
        tag: 'EVOLVE',
      },
    ];
  }

  const candidate: SlideNode = {
    id: `dynamic-show-${question.id}`,
    slug: `detour-${question.id}`,
    section: `LIVE SHOW · ${angleTag}`,
    layout: 'top-down',
    accent: 'amber',
    transition: {
      preset: 'morph-cut',
      duration: 0.6,
      ease: 'expo.out',
    },
    narrative: {
      title: `Live Q&A: ${question.questionText}`,
      summary: strategicAnswer,
      speakerNotes: `Audience question from ${question.askedBy} while on "${currentSlide.narrative.title}". Walk through the synthesized breakdown, then click Next to return seamlessly to your checkpoint.`,
    },
    blocks: [
      {
        id: 'dyn-question-callout',
        type: 'callout',
        tone: 'dynamic',
        title: `Audience Question (${question.askedBy}) · Grounded on "${currentSlide.narrative.title}"`,
        body: strategicAnswer,
      },
      {
        id: 'dyn-answer-points',
        type: 'bullet-list',
        heading: 'Synthesized Architectural Breakdown',
        items: points,
      },
    ],
    reveals: [
      {
        id: 'dyn-rev-callout',
        targetIds: ['dyn-question-callout'],
        preset: 'scale-pop',
        trigger: 'auto-after-enter',
        duration: 0.55,
        stagger: 0.08,
        delay: 0,
        ease: 'back.out(1.4)',
        presenterCue: 'Acknowledge the question and frame the core architectural answer.',
        beatBudgetSec: 20,
      },
      {
        id: 'dyn-rev-points',
        targetIds: ['dyn-answer-points'],
        preset: 'stagger-children',
        trigger: 'clicker-next',
        duration: 0.65,
        stagger: 0.11,
        delay: 0,
        ease: 'power3.out',
        presenterCue: 'Click once more after these points to return seamlessly to the main deck.',
        beatBudgetSec: 25,
      },
    ],
    pacing: {
      minDurationSec: 20,
      targetDurationSec: 45,
      maxDurationSec: 80,
      targetWpm: 140,
      cuePhrases: ['audience question', 'detour'],
    },
    dynamicOrigin: {
      questionId: question.id,
      questionText: question.questionText,
      askedBy: question.askedBy,
      generatedAtIso: new Date().toISOString(),
      provider: 'local-architectural-synthesizer',
      groundedSlideId: currentSlide.id,
    },
  };

  return SlideNodeSchema.parse(candidate);
}
