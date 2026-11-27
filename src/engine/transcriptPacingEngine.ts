import type { PresentationDeck, SlideNode } from '../schema/presentationSchema';
import type { TelemetryEvent } from './presentationMachine';

export interface TranscriptUtterance {
  index: number;
  startSec: number;
  endSec: number;
  speaker?: string;
  text: string;
  wordCount: number;
}

export interface SlidePacingMetric {
  slideId: string;
  slideTitle: string;
  plannedMinSec: number;
  plannedTargetSec: number;
  plannedMaxSec: number;
  plannedWpm: number;
  actualDurationSec: number;
  detourDurationSec: number;
  wordCount: number;
  measuredWpm: number;
  driftSec: number;
  status: 'on-pace' | 'rushed' | 'overrun' | 'unvisited';
  matchedCuePhrases: string[];
  recommendedTargetSec: number;
  recommendedMaxSec: number;
  recommendedWpm: number;
}

export interface PacingPatchOperation {
  slideId: string;
  path: string;
  previousValue: number;
  proposedValue: number;
  reason: string;
}

export interface TranscriptAnalysisReport {
  totalUtterances: number;
  totalDurationSec: number;
  overallWpm: number;
  slideMetrics: SlidePacingMetric[];
  patchOperations: PacingPatchOperation[];
  updatedDeck: PresentationDeck;
}

function parseTimestampToSec(ts: string): number {
  const clean = ts.trim().replace(',', '.');
  const parts = clean.split(':').map(Number);
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  }
  return Number(clean) || 0;
}

function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

/**
 * Parses WebVTT, SRT, or Whisper/custom JSON transcripts into normalized utterance spans.
 */
export function parseTranscript(raw: string): TranscriptUtterance[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];

  // JSON format: [{ start, end, text, speaker? }] or { segments: [...] }
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    const parsed = JSON.parse(trimmed) as
      | Array<{ start: number; end: number; text: string; speaker?: string }>
      | { segments?: Array<{ start: number; end: number; text: string; speaker?: string }> };
    const list = Array.isArray(parsed) ? parsed : parsed.segments ?? [];
    return list.map((seg, i) => ({
      index: i,
      startSec: Number(seg.start) || 0,
      endSec: Number(seg.end) || Number(seg.start) || 0,
      speaker: seg.speaker,
      text: (seg.text || '').trim(),
      wordCount: countWords(seg.text || ''),
    }));
  }

  // WebVTT / SRT parsing
  const blocks = trimmed
    .replace(/^WEBVTT[^\n]*\n+/i, '')
    .split(/\r?\n\r?\n+/);

  const utterances: TranscriptUtterance[] = [];
  const timeRegex =
    /(\d{1,2}:\d{2}(?::\d{2})?[.,]\d{3})\s*-->\s*(\d{1,2}:\d{2}(?::\d{2})?[.,]\d{3})/;

  for (const block of blocks) {
    const lines = block
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const timeLineIdx = lines.findIndex((line) => timeRegex.test(line));
    if (timeLineIdx < 0) continue;

    const match = lines[timeLineIdx].match(timeRegex);
    if (!match) continue;

    const startSec = parseTimestampToSec(match[1]);
    const endSec = parseTimestampToSec(match[2]);
    const body = lines.slice(timeLineIdx + 1).join(' ');

    // Extract optional "Speaker: text" prefix
    let speaker: string | undefined;
    let text = body;
    const speakerMatch = body.match(/^([A-Za-z][A-Za-z0-9 _-]{1,24}):\s+(.+)$/);
    if (speakerMatch) {
      speaker = speakerMatch[1];
      text = speakerMatch[2];
    }

    utterances.push({
      index: utterances.length,
      startSec,
      endSec,
      speaker,
      text,
      wordCount: countWords(text),
    });
  }

  return utterances;
}

interface SlideWindow {
  slideId: string;
  startSec: number;
  endSec: number;
  isDynamicShow: boolean;
}

/**
 * Reconstructs slide time windows from recorded FSM telemetry, or falls back to
 * cue-phrase + proportional alignment when no live telemetry is supplied.
 */
function buildSlideWindows(
  deck: PresentationDeck,
  utterances: TranscriptUtterance[],
  telemetry?: TelemetryEvent[],
): SlideWindow[] {
  const totalTranscriptSec =
    utterances.length > 0
      ? Math.max(...utterances.map((u) => u.endSec))
      : deck.meta.totalTargetDurationSec;

  if (telemetry && telemetry.length > 1) {
    const transitions = telemetry.filter(
      (e) =>
        e.type === 'SLIDE_ENTER' ||
        e.type === 'DETOUR_ENTER' ||
        e.type === 'PRESENTATION_COMPLETE',
    );

    if (transitions.length > 0) {
      const windows: SlideWindow[] = [];
      for (let i = 0; i < transitions.length; i += 1) {
        const current = transitions[i];
        if (current.type === 'PRESENTATION_COMPLETE') continue;
        const next = transitions[i + 1];
        const endSec = next
          ? next.elapsedSec
          : Math.max(totalTranscriptSec, current.elapsedSec + 15);
        windows.push({
          slideId: current.slideId,
          startSec: current.elapsedSec,
          endSec,
          isDynamicShow: current.isDynamicShow,
        });
      }
      if (windows.length > 0) return windows;
    }
  }

  // Cue-phrase anchor alignment fallback when telemetry isn't provided
  const anchors: Array<{ slideIndex: number; startSec: number }> = [];
  for (let i = 0; i < deck.slides.length; i += 1) {
    const slide = deck.slides[i];
    const cues = slide.pacing.cuePhrases.map((c) => c.toLowerCase());
    if (cues.length === 0) continue;

    const minStart = anchors.length > 0 ? anchors[anchors.length - 1].startSec : 0;
    const hit = utterances.find(
      (u) =>
        u.startSec >= minStart &&
        cues.some((cue) => u.text.toLowerCase().includes(cue)),
    );
    if (hit) {
      anchors.push({ slideIndex: i, startSec: hit.startSec });
    }
  }

  const windows: SlideWindow[] = [];
  const totalPlanned = deck.slides.reduce(
    (sum, s) => sum + s.pacing.targetDurationSec,
    0,
  );
  let cursorSec = 0;

  for (let i = 0; i < deck.slides.length; i += 1) {
    const slide = deck.slides[i];
    const anchor = anchors.find((a) => a.slideIndex === i);
    const nextAnchor = anchors.find((a) => a.slideIndex > i);

    const startSec = i === 0 ? 0 : anchor ? anchor.startSec : cursorSec;
    const proportionalSpan =
      (slide.pacing.targetDurationSec / Math.max(1, totalPlanned)) *
      totalTranscriptSec;
    const endSec =
      i === deck.slides.length - 1
        ? totalTranscriptSec
        : nextAnchor && nextAnchor.slideIndex === i + 1
          ? nextAnchor.startSec
          : Math.min(totalTranscriptSec, startSec + proportionalSpan);

    windows.push({
      slideId: slide.id,
      startSec: Number(startSec.toFixed(2)),
      endSec: Number(Math.max(startSec, endSec).toFixed(2)),
      isDynamicShow: false,
    });
    cursorSec = endSec;
  }

  return windows;
}

/**
 * Aligns a post-delivery transcript against the deck schema (and optional live telemetry),
 * diagnoses pacing drift/rushing/overruns, and produces a bulk-updated PresentationDeck + patch diff.
 */
export function analyzeTranscriptAndGeneratePatch(
  deck: PresentationDeck,
  rawTranscript: string,
  telemetry?: TelemetryEvent[],
): TranscriptAnalysisReport {
  const utterances = parseTranscript(rawTranscript);
  const windows = buildSlideWindows(deck, utterances, telemetry);

  const totalDurationSec =
    utterances.length > 0
      ? Number(Math.max(...utterances.map((u) => u.endSec)).toFixed(1))
      : 0;
  const totalWords = utterances.reduce((acc, u) => acc + u.wordCount, 0);
  const overallWpm =
    totalDurationSec > 0 ? Math.round((totalWords / totalDurationSec) * 60) : 0;

  // Aggregate detour time per preceding slide
  const detourTimeBySlide = new Map<string, number>();
  let lastMainSlideId = deck.slides[0]?.id ?? '';
  for (const w of windows) {
    if (w.isDynamicShow) {
      const prev = detourTimeBySlide.get(lastMainSlideId) ?? 0;
      detourTimeBySlide.set(lastMainSlideId, prev + Math.max(0, w.endSec - w.startSec));
    } else {
      lastMainSlideId = w.slideId;
    }
  }

  const patchOperations: PacingPatchOperation[] = [];
  const slideMetrics: SlidePacingMetric[] = [];
  const updatedSlides: SlideNode[] = [];

  for (let i = 0; i < deck.slides.length; i += 1) {
    const slide = deck.slides[i];
    const slideWindows = windows.filter(
      (w) => !w.isDynamicShow && w.slideId === slide.id,
    );
    const actualDurationSec = Number(
      slideWindows
        .reduce((acc, w) => acc + Math.max(0, w.endSec - w.startSec), 0)
        .toFixed(1),
    );
    const detourDurationSec = Number(
      (detourTimeBySlide.get(slide.id) ?? 0).toFixed(1),
    );

    const slideUtterances = utterances.filter((u) =>
      slideWindows.some(
        (w) => u.startSec >= w.startSec - 0.5 && u.startSec <= w.endSec + 0.5,
      ),
    );

    const wordCount = slideUtterances.reduce((acc, u) => acc + u.wordCount, 0);
    const measuredWpm =
      actualDurationSec > 0
        ? Math.round((wordCount / actualDurationSec) * 60)
        : 0;
    const driftSec = Number(
      (actualDurationSec - slide.pacing.targetDurationSec).toFixed(1),
    );

    const combinedText = slideUtterances.map((u) => u.text.toLowerCase()).join(' ');
    const matchedCuePhrases = slide.pacing.cuePhrases.filter((cue) =>
      combinedText.includes(cue.toLowerCase()),
    );

    let status: SlidePacingMetric['status'] = 'on-pace';
    if (actualDurationSec <= 0) {
      status = 'unvisited';
    } else if (
      actualDurationSec > slide.pacing.maxDurationSec ||
      driftSec > 12
    ) {
      status = 'overrun';
    } else if (
      actualDurationSec < slide.pacing.minDurationSec ||
      measuredWpm > 175
    ) {
      status = 'rushed';
    }

    // Damped exponential smoothing (70% actual, 30% prior) for next rehearsal budget
    const recommendedTargetSec =
      actualDurationSec > 0
        ? Math.max(
            12,
            Math.round(actualDurationSec * 0.7 + slide.pacing.targetDurationSec * 0.3),
          )
        : slide.pacing.targetDurationSec;

    const recommendedMaxSec = Math.max(
      recommendedTargetSec + 15,
      Math.round(recommendedTargetSec * 1.35),
    );

    const recommendedWpm =
      measuredWpm >= 95 && measuredWpm <= 210
        ? Math.round(measuredWpm * 0.5 + slide.pacing.targetWpm * 0.5)
        : slide.pacing.targetWpm;

    if (Math.abs(recommendedTargetSec - slide.pacing.targetDurationSec) >= 3) {
      patchOperations.push({
        slideId: slide.id,
        path: `slides[${i}].pacing.targetDurationSec`,
        previousValue: slide.pacing.targetDurationSec,
        proposedValue: recommendedTargetSec,
        reason:
          status === 'overrun'
            ? `Slide ran ${driftSec > 0 ? `+${driftSec}s` : `${driftSec}s`} over budget (${actualDurationSec}s actual).`
            : `Calibrated target duration from actual delivery (${actualDurationSec}s).`,
      });
    }

    if (Math.abs(recommendedMaxSec - slide.pacing.maxDurationSec) >= 5) {
      patchOperations.push({
        slideId: slide.id,
        path: `slides[${i}].pacing.maxDurationSec`,
        previousValue: slide.pacing.maxDurationSec,
        proposedValue: recommendedMaxSec,
        reason: `Adjusted upper guardrail to maintain 35% buffer above calibrated target.`,
      });
    }

    if (Math.abs(recommendedWpm - slide.pacing.targetWpm) >= 6) {
      patchOperations.push({
        slideId: slide.id,
        path: `slides[${i}].pacing.targetWpm`,
        previousValue: slide.pacing.targetWpm,
        proposedValue: recommendedWpm,
        reason: `Measured speaking cadence was ${measuredWpm} WPM (planned ${slide.pacing.targetWpm} WPM).`,
      });
    }

    slideMetrics.push({
      slideId: slide.id,
      slideTitle: slide.narrative.title,
      plannedMinSec: slide.pacing.minDurationSec,
      plannedTargetSec: slide.pacing.targetDurationSec,
      plannedMaxSec: slide.pacing.maxDurationSec,
      plannedWpm: slide.pacing.targetWpm,
      actualDurationSec,
      detourDurationSec,
      wordCount,
      measuredWpm,
      driftSec,
      status,
      matchedCuePhrases,
      recommendedTargetSec,
      recommendedMaxSec,
      recommendedWpm,
    });

    updatedSlides.push({
      ...slide,
      pacing: {
        ...slide.pacing,
        targetDurationSec: recommendedTargetSec,
        maxDurationSec: recommendedMaxSec,
        targetWpm: recommendedWpm,
      },
    });
  }

  const totalRecommended = updatedSlides.reduce(
    (sum, s) => sum + s.pacing.targetDurationSec,
    0,
  );

  const updatedDeck: PresentationDeck = {
    ...deck,
    meta: {
      ...deck.meta,
      totalTargetDurationSec: totalRecommended,
    },
    slides: updatedSlides,
  };

  return {
    totalUtterances: utterances.length,
    totalDurationSec,
    overallWpm,
    slideMetrics,
    patchOperations,
    updatedDeck,
  };
}

/**
 * Sample WebVTT transcript matching `architecture-keynote.yaml` so engineers
 * can test the Post-Delivery Pacing Lab immediately in one click.
 */
export const SAMPLE_DELIVERY_VTT = `WEBVTT

00:00:00.000 --> 00:00:18.000
Speaker: Welcome everyone. Today we are going to treat presentations as a deterministic state machine and decouple narrative from motion using React, TypeScript, and GSAP.

00:00:18.000 --> 00:00:34.000
Speaker: Notice how every click on the hardware remote advances a declarative reveal token rather than running hardcoded imperative animation code.

00:00:34.000 --> 00:01:08.000
Speaker: Let us walk through strict separation in our runtime pipeline. The YAML schema feeds our finite state machine, which guarantees interrupt-safe clicker handling and reversible timeline playback for Q and A backtracking.

00:01:08.000 --> 00:01:36.000
Speaker: In the hardware clicker adapter we normalize Logitech and Kensington HID keycodes with a 180 millisecond debounce, and preserve the exact return checkpoint whenever a live detour is pushed.

00:01:36.000 --> 00:02:56.000
Speaker: Now let us explore the dynamic buffer. Audience questions arrive asynchronously, get synthesized by the LLM grounded in the current slide, pass through the Zod gatekeeper, and trigger a non-destructive detour push without breaking the underlying state machine. This section usually sparks deep architectural discussion so we spend extra time walking through edge cases and fallback resilience.

00:02:56.000 --> 00:03:54.000
Speaker: Finally, after delivery, our transcript parsing engine performs telemetry alignment against WebVTT or Whisper JSON to detect rushed beats and generate a bulk-update schema patch automatically.

00:03:54.000 --> 00:04:26.000
Speaker: Content in schema, motion in GSAP, intelligence in buffer. Thank you all, and let us open the floor for final questions.
`;
