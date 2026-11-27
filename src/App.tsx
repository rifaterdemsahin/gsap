import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Sparkles,
  FileText,
  Code2,
  Radio,
  EyeOff,
  RotateCcw,
} from 'lucide-react';
import type { PresentationDeck } from './schema/presentationSchema';
import { loadPresentationFromUrl } from './engine/schemaLoader';
import {
  createInitialPresentationState,
  getActiveRevealIndex,
  getActiveSlide,
  presentationReducer,
  type PresentationState,
} from './engine/presentationMachine';
import {
  attachClickerHardware,
  type ClickerSignal,
} from './engine/clickerAdapter';
import {
  DynamicShowBuffer,
  type DynamicBufferItem,
} from './engine/dynamicBuffer';
import {
  generateDynamicShowSlide,
  type LlmProviderConfig,
} from './services/llmShowGenerator';
import { SlideStage } from './components/SlideStage';
import { DynamicBufferDrawer } from './components/DynamicBufferDrawer';
import { TranscriptLabDrawer } from './components/TranscriptLabDrawer';
import { SchemaInspectorDrawer } from './components/SchemaInspectorDrawer';

type DrawerType = 'none' | 'qa' | 'transcript' | 'schema';

const DEFAULT_DECK_URL = './presentations/architecture-keynote.yaml';

function formatRelativeAge(isoTimestamp: string, nowMs: number): string {
  const diffSec = Math.max(
    0,
    Math.floor((nowMs - new Date(isoTimestamp).getTime()) / 1000),
  );
  if (diffSec < 45) return 'just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHours = Math.floor(diffMin / 60);
  const remMin = diffMin % 60;
  if (diffHours < 24) {
    return remMin > 0 ? `${diffHours}h ${remMin}m ago` : `${diffHours}h ago`;
  }
  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays}d ago`;
}

export function App() {
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeFormat, setActiveFormat] = useState<'yaml' | 'json'>('yaml');
  const [deckSourcePath, setDeckSourcePath] = useState<string>(
    'public/presentations/architecture-keynote.yaml',
  );
  const [state, dispatch] = useReducer(
    (prev: PresentationState | null, action: Parameters<typeof presentationReducer>[1] | { type: 'INIT'; deck: PresentationDeck }) => {
      if (action.type === 'INIT') {
        return createInitialPresentationState(action.deck);
      }
      if (!prev) return null;
      return presentationReducer(prev, action);
    },
    null,
  );

  const [activeDrawer, setActiveDrawer] = useState<DrawerType>('none');
  const [lastSignal, setLastSignal] = useState<ClickerSignal | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Dynamic Q&A Buffer state
  const bufferRef = useRef(new DynamicShowBuffer(25));
  const [bufferItems, setBufferItems] = useState<DynamicBufferItem[]>([]);
  const [llmConfig, setLlmConfig] = useState<LlmProviderConfig>({
    endpoint: import.meta.env.VITE_LLM_ENDPOINT || '',
    model: import.meta.env.VITE_LLM_MODEL || 'gpt-4o-mini',
    apiKey: import.meta.env.VITE_LLM_API_KEY || '',
  });

  const loadDeckUrl = useCallback(async (url: string) => {
    try {
      setLoadError(null);
      const result = await loadPresentationFromUrl(url);
      setActiveFormat(result.format);
      setDeckSourcePath(url.replace(/^\.\//, 'public/'));
      dispatch({ type: 'INIT', deck: result.deck });
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    void loadDeckUrl(DEFAULT_DECK_URL);
  }, [loadDeckUrl]);

  // Live presentation clock & relative update timestamp refresh
  useEffect(() => {
    if (!state) return;
    const timer = window.setInterval(() => {
      const current = Date.now();
      setElapsedSec(Math.floor((current - state.sessionStartMs) / 1000));
      setNowMs(current);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [state?.sessionStartMs]);

  // Mark active buffer item completed when returning from a detour
  useEffect(() => {
    if (state && state.phase === 'PRESENTING') {
      bufferRef.current.markActiveCompleted();
      setBufferItems(bufferRef.current.getItems());
    }
  }, [state?.phase]);

  // Hardware clicker & keyboard HID event binding
  useEffect(() => {
    if (!state) return;
    return attachClickerHardware({
      debounceMs: state.deck.meta.clickerDebounceMs,
      onSignal: (signal) => {
        setLastSignal(signal);
        switch (signal.command) {
          case 'NEXT':
            dispatch({ type: 'NEXT' });
            break;
          case 'PREV':
            dispatch({ type: 'PREV' });
            break;
          case 'BLACKOUT':
            dispatch({ type: 'TOGGLE_BLACKOUT' });
            break;
          case 'EXIT_OVERLAY':
            if (activeDrawer !== 'none') {
              setActiveDrawer('none');
            } else if (state.phase === 'DYNAMIC_SHOW_BUFFER') {
              dispatch({ type: 'EXIT_DYNAMIC_SHOW' });
            } else if (state.phase === 'BLACKOUT') {
              dispatch({ type: 'TOGGLE_BLACKOUT' });
            }
            break;
          case 'TOGGLE_QA':
            setActiveDrawer((d) => (d === 'qa' ? 'none' : 'qa'));
            break;
          case 'TOGGLE_TRANSCRIPT':
            setActiveDrawer((d) => (d === 'transcript' ? 'none' : 'transcript'));
            break;
          case 'TOGGLE_SCHEMA':
            setActiveDrawer((d) => (d === 'schema' ? 'none' : 'schema'));
            break;
        }
      },
    });
  }, [state, activeDrawer]);

  const handleSubmitQuestion = useCallback(
    async (
      questionText: string,
      askedBy: string,
      priority: 'normal' | 'high',
    ) => {
      if (!state) return;
      const item = bufferRef.current.enqueue(questionText, askedBy, priority);
      bufferRef.current.updateStatus(item.question.id, { status: 'generating' });
      setBufferItems(bufferRef.current.getItems());

      try {
        const result = await generateDynamicShowSlide({
          question: item.question,
          currentSlide: getActiveSlide(state),
          deck: state.deck,
          config: llmConfig,
        });

        bufferRef.current.updateStatus(item.question.id, {
          status: 'ready',
          generatedSlide: result.slide,
          provider: result.provider,
          latencyMs: result.latencyMs,
        });
      } catch (err) {
        bufferRef.current.updateStatus(item.question.id, {
          status: 'failed',
          error: err instanceof Error ? err.message : String(err),
        });
      }
      setBufferItems(bufferRef.current.getItems());
    },
    [state, llmConfig],
  );

  const handleInjectShow = useCallback((questionId: string) => {
    const item = bufferRef.current
      .getItems()
      .find((i) => i.question.id === questionId);
    if (!item?.generatedSlide) return;

    bufferRef.current.updateStatus(questionId, { status: 'active' });
    setBufferItems(bufferRef.current.getItems());
    setActiveDrawer('none');
    dispatch({ type: 'ENTER_DYNAMIC_SHOW', showSlide: item.generatedSlide });
  }, []);

  if (loadError) {
    return (
      <div
        className="app-shell"
        style={{ alignItems: 'center', justifyContent: 'center', padding: 32 }}
      >
        <div className="callout-card tone-warning" style={{ maxWidth: 540 }}>
          <div className="callout-title">Failed to Load Presentation Schema</div>
          <p className="callout-body">{loadError}</p>
        </div>
      </div>
    );
  }

  if (!state) {
    return (
      <div
        className="app-shell"
        style={{ alignItems: 'center', justifyContent: 'center' }}
      >
        <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-muted)' }}>
          Loading & validating external presentation schema...
        </span>
      </div>
    );
  }

  const activeSlide = getActiveSlide(state);
  const activeRevealIndex = getActiveRevealIndex(state);
  const isDynamicShow = state.phase === 'DYNAMIC_SHOW_BUFFER';
  const totalSlides = state.deck.slides.length;
  const progressPct = ((state.slideIndex + 1) / totalSlides) * 100;
  const readyCount = bufferItems.filter((i) => i.status === 'ready').length;

  const currentRevealCue =
    activeRevealIndex >= 0
      ? activeSlide.reveals[activeRevealIndex]?.presenterCue
      : undefined;

  const formatClock = (sec: number) => {
    const m = Math.floor(sec / 60)
      .toString()
      .padStart(2, '0');
    const s = (sec % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  };

  return (
    <div className="app-shell" data-accent={activeSlide.accent}>
      {/* Top Bar */}
      <header className="top-bar">
        <div className="brand-group">
          <span className="brand-pill">KINETICDECK v{__APP_VERSION__}</span>
          <span className="deck-title">{state.deck.meta.title}</span>
          <span
            className="badge"
            title={`Deck schema v${state.deck.meta.version} · Built ${__LAST_UPDATED__}`}
          >
            Deck v{state.deck.meta.version} · Updated{' '}
            {formatRelativeAge(__LAST_UPDATED_ISO__, nowMs)}
          </span>
        </div>

        <div className="fsm-badges">
          <span
            className={`badge ${
              isDynamicShow
                ? 'phase-detour'
                : state.phase === 'COMPLETED'
                  ? 'phase-completed'
                  : 'phase-presenting'
            }`}
          >
            FSM: {state.phase}
          </span>
          <span className="badge">
            SLIDE {state.slideIndex + 1}/{totalSlides} · STEP{' '}
            {Math.max(0, activeRevealIndex + 1)}/{activeSlide.reveals.length}
          </span>
          <span className="badge">
            <Radio size={12} />
            {lastSignal ? lastSignal.code : 'HID READY'}
          </span>
          <span className="badge">{formatClock(elapsedSec)}</span>
        </div>
      </header>

      <div className="progress-track">
        <div className="progress-fill" style={{ width: `${progressPct}%` }} />
      </div>

      {/* Main Animated GSAP Stage */}
      <main className="stage-viewport">
        <SlideStage
          slide={activeSlide}
          slideIndex={state.slideIndex}
          deckSourcePath={deckSourcePath}
          revealIndex={activeRevealIndex}
          direction={state.direction}
          navigationEpoch={state.navigationEpoch}
          isDynamicShow={isDynamicShow}
          onExitDetour={() => dispatch({ type: 'EXIT_DYNAMIC_SHOW' })}
        />
      </main>

      {/* Bottom Presenter HUD & Controls */}
      <footer className="bottom-hud">
        <div className="hud-controls">
          <button
            type="button"
            className="btn"
            onClick={() => dispatch({ type: 'PREV' })}
            title="Previous Step / Slide (B / PageUp / ArrowLeft)"
          >
            <ChevronLeft size={16} /> Prev
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => dispatch({ type: 'NEXT' })}
            title="Next Reveal / Slide (N / PageDown / Space / ArrowRight)"
          >
            Next <ChevronRight size={16} />
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => dispatch({ type: 'TOGGLE_BLACKOUT' })}
            title="Blackout Curtain (Period '.')"
          >
            <EyeOff size={15} />
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => dispatch({ type: 'RESET' })}
            title="Restart Presentation"
          >
            <RotateCcw size={15} />
          </button>
        </div>

        <div className="hud-cue">
          <span className="hud-cue-label">
            Presenter Cue · Budget {activeSlide.pacing.targetDurationSec}s
          </span>
          <span className="hud-cue-text" title={activeSlide.narrative.speakerNotes}>
            {currentRevealCue || activeSlide.narrative.speakerNotes}
          </span>
        </div>

        <div className="hud-controls">
          <button
            type="button"
            className="btn btn-amber"
            onClick={() => setActiveDrawer('qa')}
            title="Open Dynamic Q&A Show Buffer (Q)"
          >
            <Sparkles size={15} /> Q&A Buffer
            {readyCount > 0 ? ` (${readyCount})` : ''}
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => setActiveDrawer('transcript')}
            title="Open Post-Delivery Transcript Lab (T)"
          >
            <FileText size={15} /> Transcript Lab
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => setActiveDrawer('schema')}
            title="Inspect / Hot-Swap YAML or JSON Schema (S)"
          >
            <Code2 size={15} /> Schema ({activeFormat.toUpperCase()})
          </button>
        </div>
      </footer>

      {/* Blackout Curtain Overlay */}
      {state.phase === 'BLACKOUT' && (
        <div
          className="blackout-curtain"
          onClick={() => dispatch({ type: 'TOGGLE_BLACKOUT' })}
        >
          <EyeOff size={28} />
          <span>STAGE BLACKOUT ACTIVE — Press Period (.) or Click to Resume</span>
        </div>
      )}

      {/* Operator Drawers */}
      <DynamicBufferDrawer
        open={activeDrawer === 'qa'}
        items={bufferItems}
        llmConfig={llmConfig}
        onUpdateLlmConfig={setLlmConfig}
        onSubmitQuestion={handleSubmitQuestion}
        onInjectShow={handleInjectShow}
        onRemoveItem={(id) => {
          bufferRef.current.remove(id);
          setBufferItems(bufferRef.current.getItems());
        }}
        onClose={() => setActiveDrawer('none')}
      />

      <TranscriptLabDrawer
        open={activeDrawer === 'transcript'}
        deck={state.deck}
        telemetry={state.telemetry}
        onApplyPatchedDeck={(patched) =>
          dispatch({ type: 'REPLACE_DECK', deck: patched })
        }
        onClose={() => setActiveDrawer('none')}
      />

      <SchemaInspectorDrawer
        open={activeDrawer === 'schema'}
        deck={state.deck}
        activeFormat={activeFormat}
        onLoadPresetUrl={(url) => {
          void loadDeckUrl(url);
          setActiveDrawer('none');
        }}
        onApplyEditedDeck={(edited, fmt) => {
          setActiveFormat(fmt);
          dispatch({ type: 'REPLACE_DECK', deck: edited });
          setActiveDrawer('none');
        }}
        onClose={() => setActiveDrawer('none')}
      />
    </div>
  );
}
