# Post-Delivery Transcript Parsing & Pacing Feedback Loop Specification

**Document Status:** Production v1.0  
**Module:** `src/engine/transcriptPacingEngine.ts`  
**Schema Target:** `PresentationSchema` (`schemaVersion: "1.0"`)

---

## 1. Objective

Close the feedback loop between **planned presentation pacing** (declared in external YAML/JSON schemas) and **actual stage delivery** (captured via presenter clicker telemetry + speech-to-text transcripts). This enables **bulk-updating pacing constraints** (`targetDurationSec`, `maxDurationSec`, `targetWpm`, `beatBudgetSec`) across an entire deck after every rehearsal or live keynote.

---

## 2. Input Artifacts

### 2.1 Delivery Telemetry Stream (`TelemetryEvent[]`)
Recorded automatically by `presentationMachine.ts` during live delivery:
- `SLIDE_ENTER` (`slideId`, `elapsedSec`)
- `REVEAL_TRIGGER` (`slideId`, `revealId`, `elapsedSec`)
- `DETOUR_ENTER` / `DETOUR_EXIT` (`slideId`, `isDynamicShow: true`, `elapsedSec`)
- `BLACKOUT_TOGGLE`
- `PRESENTATION_COMPLETE`

### 2.2 Speech-to-Text Transcript
Supported formats ingested by `parseTranscript()`:
1. **WebVTT (`.vtt`)** — Standard Zoom, YouTube, Teams, and Deepgram export.
2. **SubRip (`.srt`)** — Standard video editor / Whisper subtitle export.
3. **Whisper JSON (`.json`)** — `{ segments: [{ start, end, text, speaker? }] }`.

---

## 3. Alignment Algorithm

1. **Primary Mode (Telemetry-Anchored Alignment):**
   - Reconstructs exact `[startSec, endSec]` time windows per `SlideNode` from `SLIDE_ENTER` events.
   - **Detour Isolation:** Time windows enclosed by `DETOUR_ENTER -> DETOUR_EXIT` are attributed to `detourDurationSec` rather than the base slide's `actualDurationSec`. This prevents spontaneous audience Q&A from falsely skewing base slide pacing budgets.
2. **Fallback Mode (Cue-Phrase + Proportional Alignment):**
   - When live telemetry is absent (e.g., analyzing a recording from another device), the aligner matches each slide's `pacing.cuePhrases[]` against normalized transcript utterances monotonically, interpolating unanchored slides proportionally against `targetDurationSec`.

---

## 4. Diagnostic Classification Rules

For each slide $i$:
- **Words Per Minute (WPM):** $\text{WPM}_i = \frac{\text{wordCount}_i}{\text{actualDurationSec}_i} \times 60$
- **Drift:** $\Delta_i = \text{actualDurationSec}_i - \text{targetDurationSec}_i$
- **Status Classification:**
  - `unvisited`: $\text{actualDurationSec}_i = 0$
  - `overrun`: $\text{actualDurationSec}_i > \text{maxDurationSec}_i \lor \Delta_i > 12\text{s}$
  - `rushed`: $\text{actualDurationSec}_i < \text{minDurationSec}_i \lor \text{WPM}_i > 175$
  - `on-pace`: otherwise

---

## 5. Bulk Schema Update Formula (Damped Calibration)

To prevent a single outlier delivery from wildly swinging slide budgets, pacing recommendations apply **damped exponential smoothing**:

$$\text{targetDurationSec}'_i = \max\left(12,\; \text{round}\left(0.7 \cdot \text{actualDurationSec}_i + 0.3 \cdot \text{targetDurationSec}_i\right)\right)$$

$$\text{maxDurationSec}'_i = \max\left(\text{targetDurationSec}'_i + 15,\; \text{round}\left(1.35 \cdot \text{targetDurationSec}'_i\right)\right)$$

$$\text{targetWpm}'_i = \text{round}\left(0.5 \cdot \text{WPM}_i + 0.5 \cdot \text{targetWpm}_i\right) \quad \text{when } 95 \le \text{WPM}_i \le 210$$

Changes below noise thresholds (`< 3s` for target, `< 5s` for max, `< 6` for WPM) are suppressed to keep git diffs clean.

---

## 6. Output Contract & CI/CD Integration

`analyzeTranscriptAndGeneratePatch()` returns:
- `slideMetrics`: Per-slide telemetry, WPM, drift, cue-phrase hits, and status.
- `patchOperations`: Reviewable structured diff (`path`, `previousValue`, `proposedValue`, `reason`).
- `updatedDeck`: Full Zod-valid `PresentationDeck` ready to be serialized back to YAML or JSON via `serializePresentationDeck()` and committed to version control.
