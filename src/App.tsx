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
  Settings,
  Image as ImageIcon,
  Layers,
  BookOpen,
  ShieldCheck,
  MessageSquareText,
  Coffee,
  QrCode,
  PenTool,
  Handshake,
  Star,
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
import {
  DEFAULT_UI_SETTINGS,
  SettingsDrawer,
  type UiSettings,
} from './components/SettingsDrawer';
import { SendEmailDrawer } from './components/SendEmailDrawer';
import { BlackoutCurtain } from './components/BlackoutCurtain';
import { MediaLibraryDrawer } from './components/MediaLibraryDrawer';
import { SlideNavigatorDrawer } from './components/SlideNavigatorDrawer';
import {
  SlideDecksDrawer,
  type DeckCatalogEntry,
} from './components/SlideDecksDrawer';
import { QuestionSpotlightOverlay } from './components/QuestionSpotlightOverlay';
import { AdminDrawer } from './components/AdminDrawer';
import { AudienceAnswersDrawer } from './components/AudienceAnswersDrawer';
import { BreakCountdownOverlay } from './components/BreakCountdownOverlay';
import { DrawingBoardOverlay } from './components/DrawingBoardOverlay';
import { NetworkingOverlay } from './components/NetworkingOverlay';
import { PresentationReviewDrawer } from './components/PresentationReviewDrawer';
import { QuickReviewBar } from './components/QuickReviewBar';
import {
  clearDeckReviews,
  formatReviewsForAiAgent,
  loadAllReviews,
  saveSlideReview,
  type ReviewStorageMap,
  type SlideReview,
} from './engine/reviewStore';
import { askAi } from './services/askAiApi';

type DrawerType =
  | 'none'
  | 'qa'
  | 'transcript'
  | 'schema'
  | 'settings'
  | 'email'
  | 'media'
  | 'slides'
  | 'decks'
  | 'spotlight'
  | 'responses'
  | 'admin'
  | 'review';

const SETTINGS_STORAGE_KEY = 'kineticdeck_ui_settings_v1';

function loadSavedUiSettings(): UiSettings {
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_UI_SETTINGS;
    return { ...DEFAULT_UI_SETTINGS, ...(JSON.parse(raw) as Partial<UiSettings>) };
  } catch {
    return DEFAULT_UI_SETTINGS;
  }
}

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
  const [activeDeckUrl, setActiveDeckUrl] = useState<string>(DEFAULT_DECK_URL);
  const [deckCatalog, setDeckCatalog] = useState<DeckCatalogEntry[]>([]);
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
  const [uiSettings, setUiSettings] = useState<UiSettings>(loadSavedUiSettings);
  const [lastSignal, setLastSignal] = useState<ClickerSignal | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [breakActive, setBreakActive] = useState(false);
  const [networkingActive, setNetworkingActive] = useState(false);
  const [audienceQuestionOpen, setAudienceQuestionOpen] = useState(false);
  const [drawingOpen, setDrawingOpen] = useState(false);
  const [reviews, setReviews] = useState<ReviewStorageMap>(loadAllReviews);
  const [copiedReviewForAi, setCopiedReviewForAi] = useState(false);

  const toggleNetworking = useCallback(() => {
    setActiveDrawer('none');
    setBreakActive(false);
    setDrawingOpen(false);
    setNetworkingActive((active) => !active);
  }, []);

  const toggleAudienceQuestion = useCallback(() => {
    setActiveDrawer('none');
    setAudienceQuestionOpen((open) => !open);
  }, []);

  // Each new slide/detour starts with the audience question panel hidden.
  useEffect(() => {
    setAudienceQuestionOpen(false);
  }, [state?.navigationEpoch, state?.deck.meta.id]);

  const toggleBreak = useCallback(() => {
    setActiveDrawer('none');
    if (breakActive) {
      setBreakActive(false);
      return;
    }
    // C then W should reveal the break slide instead of staying blacked out.
    if (state?.phase === 'BLACKOUT') {
      dispatch({ type: 'TOGGLE_BLACKOUT' });
    }
    setBreakActive(true);
  }, [breakActive, state?.phase]);

  const handleUpdateUiSettings = useCallback((next: UiSettings) => {
    setUiSettings(next);
    try {
      window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota / private mode errors
    }
  }, []);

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
      setActiveDeckUrl(url);
      setDeckSourcePath(url.replace(/^\.\//, 'public/'));
      dispatch({ type: 'INIT', deck: result.deck });
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    void loadDeckUrl(DEFAULT_DECK_URL);
    fetch('./presentations/decks.json')
      .then((r) => (r.ok ? r.json() : []))
      .then((list: DeckCatalogEntry[]) => {
        if (Array.isArray(list)) setDeckCatalog(list);
      })
      .catch(() => {
        // Catalog optional fallback
      });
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
    // The drawing board owns the keyboard so Excalidraw shortcuts work.
    if (!state || drawingOpen) return;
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
            if (breakActive) {
              setBreakActive(false);
            } else if (networkingActive) {
              setNetworkingActive(false);
            } else if (audienceQuestionOpen) {
              setAudienceQuestionOpen(false);
            } else if (activeDrawer !== 'none') {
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
          case 'TOGGLE_SETTINGS':
            setActiveDrawer((d) => (d === 'settings' ? 'none' : 'settings'));
            break;
          case 'TOGGLE_MEDIA':
            setActiveDrawer((d) => (d === 'media' ? 'none' : 'media'));
            break;
          case 'TOGGLE_SLIDES':
            setActiveDrawer((d) => (d === 'slides' ? 'none' : 'slides'));
            break;
          case 'TOGGLE_DECKS':
            setActiveDrawer((d) => (d === 'decks' ? 'none' : 'decks'));
            break;
          case 'TOGGLE_QUESTION_SPOTLIGHT':
            setActiveDrawer((d) => (d === 'spotlight' ? 'none' : 'spotlight'));
            break;
          case 'TOGGLE_RESPONSES':
            setActiveDrawer((d) => (d === 'responses' ? 'none' : 'responses'));
            break;
          case 'TOGGLE_BREAK':
            toggleBreak();
            break;
          case 'TOGGLE_NETWORKING':
            toggleNetworking();
            break;
          case 'TOGGLE_DRAWING':
            setActiveDrawer('none');
            setBreakActive(false);
            setDrawingOpen(true);
            break;
          case 'TOGGLE_ADMIN':
            setActiveDrawer((d) => (d === 'admin' ? 'none' : 'admin'));
            break;
          case 'TOGGLE_REVIEW':
            setActiveDrawer((d) => (d === 'review' ? 'none' : 'review'));
            break;
        }
      },
    });
  }, [
    state,
    activeDrawer,
    breakActive,
    toggleBreak,
    networkingActive,
    toggleNetworking,
    audienceQuestionOpen,
    drawingOpen,
  ]);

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

  const handleAskAi = useCallback(
    async (question: string) => {
      if (!state) {
        throw new Error('Presentation is not ready yet.');
      }
      const slide = getActiveSlide(state);
      return askAi({
        question,
        context: `${state.deck.meta.title} · ${slide.narrative.title}: ${slide.narrative.summary}`,
      });
    },
    [state],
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

  const handleSpotlightAskAndShow = useCallback(
    async (questionText: string, askedBy: string) => {
      if (!state) return;
      const item = bufferRef.current.enqueue(questionText, askedBy, 'high');
      bufferRef.current.updateStatus(item.question.id, { status: 'generating' });
      setBufferItems(bufferRef.current.getItems());

      const result = await generateDynamicShowSlide({
        question: item.question,
        currentSlide: getActiveSlide(state),
        deck: state.deck,
        config: llmConfig,
      });

      bufferRef.current.updateStatus(item.question.id, {
        status: 'active',
        generatedSlide: result.slide,
        provider: result.provider,
        latencyMs: result.latencyMs,
      });
      setBufferItems(bufferRef.current.getItems());
      setActiveDrawer('none');
      dispatch({ type: 'ENTER_DYNAMIC_SHOW', showSlide: result.slide });
    },
    [state, llmConfig],
  );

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

  const handleSaveReview = (review: SlideReview) => {
    const updated = saveSlideReview(review);
    setReviews(updated);
  };

  const handleClearDeckReviews = () => {
    const updated = clearDeckReviews(state.deck.meta.id);
    setReviews(updated);
  };

  const handleCopyReviewsForAi = async () => {
    const md = formatReviewsForAiAgent(state.deck, reviews, deckSourcePath);
    try {
      await navigator.clipboard.writeText(md);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = md;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedReviewForAi(true);
    window.setTimeout(() => setCopiedReviewForAi(false), 2000);
  };

  const currentReviewKey = `${state.deck.meta.id}::${activeSlide.id}`;
  const currentSlideReview = reviews[currentReviewKey];
  const deckReviewedCount = Object.values(reviews).filter(
    (r) => r.deckId === state.deck.meta.id,
  ).length;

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
      {uiSettings.showTopBar && (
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
      )}

      <div className="progress-track">
        <div className="progress-fill" style={{ width: `${progressPct}%` }} />
      </div>

      {/* Main Animated GSAP Stage */}
      <main className="stage-viewport">
        <SlideStage
          slide={activeSlide}
          slideIndex={state.slideIndex}
          deckSourcePath={deckSourcePath}
          deckUrl={activeDeckUrl}
          audienceQuestionVisible={audienceQuestionOpen}
          revealIndex={activeRevealIndex}
          direction={state.direction}
          navigationEpoch={state.navigationEpoch}
          isDynamicShow={isDynamicShow}
          showCopyButtons={uiSettings.showElementCopyButtons}
          onExitDetour={() => dispatch({ type: 'EXIT_DYNAMIC_SHOW' })}
          onBlockAction={(action) => {
            if (action === 'open-send-email') {
              setActiveDrawer('email');
            }
          }}
        />
      </main>

      {/* Bottom Presenter HUD & Controls */}
      {uiSettings.showBottomHud && (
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
              onClick={() => setActiveDrawer('decks')}
              title="Switch Slide Deck — Intro, Sessions 01-10 & Outro (V or D)"
            >
              <BookOpen size={15} /> Decks ({deckCatalog.length || 12})
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => setActiveDrawer('slides')}
              title="Jump to any slide in current deck (L)"
            >
              <Layers size={15} /> Slides ({state.slideIndex + 1}/{totalSlides})
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => dispatch({ type: 'TOGGLE_BLACKOUT' })}
              title="Animated Blackout Curtain (C or Period '.')"
            >
              <EyeOff size={15} />
            </button>
            <button
              type="button"
              className="btn"
              onClick={toggleBreak}
              title="Show the 5-minute break slide (W — works right after C)"
            >
              <Coffee size={15} /> Break
            </button>
            <button
              type="button"
              className="btn"
              onClick={toggleNetworking}
              title="Motivate the room to network — session ends 21:30 BST (H)"
            >
              <Handshake size={15} /> Network
            </button>
            <button
              type="button"
              className="btn"
              onClick={toggleAudienceQuestion}
              title="Show/hide the audience question & QR code for this slide"
            >
              <QrCode size={15} /> {audienceQuestionOpen ? 'Hide Q' : 'Question'}
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => setDrawingOpen(true)}
              title="Open the Excalidraw drawing board (/ — press / again to return)"
            >
              <PenTool size={15} /> Draw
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

          {uiSettings.showPresenterCue && (
            <div className="hud-cue">
              <span className="hud-cue-label">
                Presenter Cue · Budget {activeSlide.pacing.targetDurationSec}s
              </span>
              <span
                className="hud-cue-text"
                title={activeSlide.narrative.speakerNotes}
              >
                {currentRevealCue || activeSlide.narrative.speakerNotes}
              </span>
            </div>
          )}

          <div className="hud-controls">
            {uiSettings.showOperatorTools && (
              <>
                <button
                  type="button"
                  className="btn btn-amber"
                  onClick={() => setActiveDrawer('review')}
                  title="Review slides & collect bulk feedback for AI (F)"
                >
                  <Star size={15} fill="#f59e0b" color="#f59e0b" /> Review (F)
                  {deckReviewedCount > 0 ? ` (${deckReviewedCount})` : ''}
                </button>
                <button
                  type="button"
                  className="btn btn-emerald"
                  onClick={() => setActiveDrawer('responses')}
                  title="Reveal audience answers for the current slide question (R)"
                >
                  <MessageSquareText size={15} /> Answers
                </button>
                <button
                  type="button"
                  className="btn btn-amber"
                  onClick={() => setActiveDrawer('qa')}
                  title="Audience question → Gemini text answer + infographic (Q)"
                >
                  <Sparkles size={15} /> Ask AI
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
                  onClick={() => setActiveDrawer('media')}
                  title="Open Azure Media Library to Upload & Use Pictures (M)"
                >
                  <ImageIcon size={15} /> Media
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={() => setActiveDrawer('schema')}
                  title="Inspect / Hot-Swap YAML or JSON Schema (I)"
                >
                  <Code2 size={15} /> Schema ({activeFormat.toUpperCase()})
                </button>
              </>
            )}
            <button
              type="button"
              className="btn"
              onClick={() => setActiveDrawer('admin')}
              title="Admin: View TODO.md, Completed Tasks, Known Gaps & System Health (A)"
            >
              <ShieldCheck size={15} /> Admin
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => setActiveDrawer('settings')}
              title="Presentation & Stage Visibility Settings (S)"
            >
              <Settings size={15} /> Settings
            </button>
          </div>
        </footer>
      )}

      {/* Stealth Floating Settings Button when Bottom HUD is hidden */}
      {!uiSettings.showBottomHud && (
        <button
          type="button"
          className="floating-settings-btn"
          onClick={() => setActiveDrawer('settings')}
          title="Open Settings (S or ,)"
        >
          <Settings size={14} /> Settings
        </button>
      )}

      {/* Animated GSAP Blackout Curtain Overlay (Shortcut: C or .) */}
      <BlackoutCurtain
        active={state.phase === 'BLACKOUT'}
        onDismiss={() => dispatch({ type: 'TOGGLE_BLACKOUT' })}
      />

      <BreakCountdownOverlay
        active={breakActive}
        onDismiss={() => setBreakActive(false)}
      />

      <NetworkingOverlay
        active={networkingActive}
        onDismiss={() => setNetworkingActive(false)}
      />

      {drawingOpen && (
        <DrawingBoardOverlay onClose={() => setDrawingOpen(false)} />
      )}

      {/* Operator Drawers */}
      <DynamicBufferDrawer
        open={activeDrawer === 'qa'}
        items={bufferItems}
        llmConfig={llmConfig}
        onUpdateLlmConfig={setLlmConfig}
        onSubmitQuestion={handleSubmitQuestion}
        onAskAi={handleAskAi}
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

      <SettingsDrawer
        open={activeDrawer === 'settings'}
        settings={uiSettings}
        onChange={handleUpdateUiSettings}
        onClose={() => setActiveDrawer('none')}
      />

      <SendEmailDrawer
        open={activeDrawer === 'email'}
        onClose={() => setActiveDrawer('none')}
      />

      <MediaLibraryDrawer
        open={activeDrawer === 'media'}
        onInsertBlockToSlide={(block) =>
          dispatch({ type: 'INSERT_BLOCK_ON_CURRENT_SLIDE', block })
        }
        onClose={() => setActiveDrawer('none')}
      />

      <SlideNavigatorDrawer
        open={activeDrawer === 'slides'}
        slides={state.deck.slides}
        activeSlideIndex={state.slideIndex}
        onSelectSlide={(idx) => dispatch({ type: 'GOTO_SLIDE', slideIndex: idx })}
        onClose={() => setActiveDrawer('none')}
      />

      <SlideDecksDrawer
        open={activeDrawer === 'decks'}
        decks={deckCatalog}
        activeDeckUrl={activeDeckUrl}
        onSelectDeck={(entry) => void loadDeckUrl(entry.url)}
        onClose={() => setActiveDrawer('none')}
      />

      <QuestionSpotlightOverlay
        open={activeDrawer === 'spotlight'}
        currentSlideTitle={activeSlide.narrative.title}
        onAskAndShow={handleSpotlightAskAndShow}
        onClose={() => setActiveDrawer('none')}
      />

      <AudienceAnswersDrawer
        open={activeDrawer === 'responses'}
        deckId={state.deck.meta.id}
        deckTitle={state.deck.meta.title}
        slide={state.deck.slides[state.slideIndex]}
        onClose={() => setActiveDrawer('none')}
      />

      <AdminDrawer
        open={activeDrawer === 'admin'}
        onClose={() => setActiveDrawer('none')}
      />

      {/* Floating Quick-Review Bar docked while presenting */}
      {uiSettings.showOperatorTools && !isDynamicShow && state.phase === 'PRESENTING' && (
        <QuickReviewBar
          deckId={state.deck.meta.id}
          deckTitle={state.deck.meta.title}
          slideId={activeSlide.id}
          slideIndex={state.slideIndex}
          slideTitle={activeSlide.narrative.title}
          totalSlides={totalSlides}
          currentReview={currentSlideReview}
          reviewedCount={deckReviewedCount}
          onSaveReview={handleSaveReview}
          onOpenFullDrawer={() => setActiveDrawer('review')}
          onCopyForAi={handleCopyReviewsForAi}
          copiedForAi={copiedReviewForAi}
        />
      )}

      {/* Full Presentation Review & AI Bulk Feedback Hub Drawer (F) */}
      <PresentationReviewDrawer
        open={activeDrawer === 'review'}
        deck={state.deck}
        deckSourcePath={deckSourcePath}
        reviews={reviews}
        activeSlideIndex={state.slideIndex}
        onSaveReview={handleSaveReview}
        onClearDeckReviews={handleClearDeckReviews}
        onSelectSlide={(idx) => dispatch({ type: 'GOTO_SLIDE', slideIndex: idx })}
        onClose={() => setActiveDrawer('none')}
      />
    </div>
  );
}
