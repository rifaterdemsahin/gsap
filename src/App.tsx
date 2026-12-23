import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Radio,
  EyeOff,
  RotateCcw,
  Settings,
  Layers,
  BookOpen,
  Coffee,
  QrCode,
  PenTool,
  Handshake,
  Star,
  History,
  ZoomIn,
  ZoomOut,
  Maximize,
  Minimize,
} from 'lucide-react';
import type { PresentationDeck } from './schema/presentationSchema';
import {
  buildDeepLinkUrl,
  normalizeDeckUrl,
  parseDeepLinkParams,
  resolveRevealIndex,
  resolveSlideIndex,
} from './engine/urlDeepLink';
import {
  describeLoadError,
  loadPresentationFromUrl,
  type LoadErrorSummary,
} from './engine/schemaLoader';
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
import { setForcedReducedMotion } from './engine/gsapOrchestrator';
import { computePacing } from './engine/pacing';
import {
  escapeHint,
  topOverlay,
  type OverlayFlags,
} from './engine/overlayStack';
import { AudienceQuestionPanel } from './components/AudienceQuestionPanel';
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
import { ChangelogDrawer } from './components/ChangelogDrawer';
import { QuickReviewBar } from './components/QuickReviewBar';
import {
  SlideNotesPanel,
  loadSlideNotes,
  saveSlideNotes,
  type SlideNoteItem,
} from './components/SlideNotesPanel';
import { Tooltip } from './components/Tooltip';
import { openGame } from './engine/gameLink';
import { ShortcutCheatSheet } from './components/ShortcutCheatSheet';
import { ErrorBoundary } from './components/ErrorBoundary';
import {
  clearDeckReviews,
  formatReviewsForAiAgent,
  loadAllReviews,
  saveSlideReview,
  type ReviewStorageMap,
  type SlideReview,
} from './engine/reviewStore';
import { askAi } from './services/askAiApi';
import { useTwoStepConfirm } from './hooks/useTwoStepConfirm';
import {
  createWakeLockManager,
  isFullscreen,
  toggleFullscreen,
  type WakeLockManager,
} from './engine/presentMode';

const UNDO_RESTART_MS = 8000;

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
  | 'review'
  | 'changelog';

const SETTINGS_STORAGE_KEY = 'kineticdeck_ui_settings_v1';
const LAST_POSITION_KEY = 'kineticdeck_last_position_v1';

interface SavedPosition {
  deckUrl: string;
  slideIndex: number;
}

function loadSavedPosition(): SavedPosition | null {
  try {
    const raw = window.localStorage.getItem(LAST_POSITION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedPosition>;
    if (typeof parsed.deckUrl === 'string' && typeof parsed.slideIndex === 'number') {
      return { deckUrl: parsed.deckUrl, slideIndex: Math.max(0, Math.floor(parsed.slideIndex)) };
    }
    return null;
  } catch {
    return null;
  }
}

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
  const [loadError, setLoadError] = useState<
    (LoadErrorSummary & { url: string; slideIndex?: number }) | null
  >(null);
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
  const [deckPickerOpen, setDeckPickerOpen] = useState(false);
  const [uiSettings, setUiSettings] = useState<UiSettings>(loadSavedUiSettings);
  const [lastSignal, setLastSignal] = useState<ClickerSignal | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [breakActive, setBreakActive] = useState(false);
  const [networkingActive, setNetworkingActive] = useState(false);
  const [audienceQuestionOpen, setAudienceQuestionOpen] = useState(false);
  const [drawingOpen, setDrawingOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  // ux-hud-density: operator tools collapse into a "⋯" menu
  const [hudMenuOpen, setHudMenuOpen] = useState(false);
  // Publish the HUD's live height (it wraps on narrow screens) so corner
  // pills and zoom controls can sit just above it.
  const hudRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const root = document.documentElement;
    const el = hudRef.current;
    if (!el || typeof ResizeObserver === 'undefined') {
      root.style.setProperty('--hud-height', '0px');
      return;
    }
    const ro = new ResizeObserver(() => {
      root.style.setProperty('--hud-height', `${Math.ceil(el.getBoundingClientRect().height)}px`);
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      root.style.setProperty('--hud-height', '0px');
    };
  });
  const hudMenuRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!hudMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (hudMenuRef.current && !hudMenuRef.current.contains(e.target as Node)) {
        setHudMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [hudMenuOpen]);
  const [presentMode, setPresentMode] = useState(false);
  const wakeLockRef = useRef<WakeLockManager | null>(null);

  // ux-fullscreen-wakelock: track fullscreen + keep the screen awake while
  // presenting or during break / networking countdowns.
  useEffect(() => {
    const onFs = () => setPresentMode(isFullscreen());
    document.addEventListener('fullscreenchange', onFs);
    wakeLockRef.current = createWakeLockManager(
      (navigator as Navigator & { wakeLock?: Parameters<typeof createWakeLockManager>[0] })
        .wakeLock,
      document,
    );
    return () => {
      document.removeEventListener('fullscreenchange', onFs);
      wakeLockRef.current?.dispose();
      wakeLockRef.current = null;
    };
  }, []);
  const togglePresent = useCallback(() => {
    void toggleFullscreen().then(setPresentMode);
  }, []);
  const [reviews, setReviews] = useState<ReviewStorageMap>(loadAllReviews);
  const [copiedReviewForAi, setCopiedReviewForAi] = useState(false);

  const [stageZoom, setStageZoom] = useState(1);
  const [slideFeedbackMenuOpen, setSlideFeedbackMenuOpen] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [slideNotes, setSlideNotes] = useState<SlideNoteItem[]>(loadSlideNotes);
  const handleUpdateSlideNotes = useCallback((next: SlideNoteItem[]) => {
    setSlideNotes(next);
    saveSlideNotes(next);
  }, []);
  const [flyStatus, setFlyStatus] = useState<{
    checked: boolean;
    behind: boolean;
    remoteSha: string | null;
  }>({ checked: false, behind: false, remoteSha: null });

  useEffect(() => {
    const localSha = typeof __GIT_SHA__ !== 'undefined' ? __GIT_SHA__ : '';
    const isLocal =
      window.location.hostname === '127.0.0.1' ||
      window.location.hostname === 'localhost';
    if (!isLocal || !localSha || localSha === 'unknown') return;

    fetch('https://kineticdeck-gsap.fly.dev/api/health', { cache: 'no-store' })
      .then((r) => r.json())
      .then((data: { gitSha?: string | null }) => {
        const remoteSha = data.gitSha || null;
        setFlyStatus({
          checked: true,
          behind: !remoteSha || remoteSha !== localSha,
          remoteSha,
        });
      })
      .catch(() => {
        setFlyStatus({ checked: true, behind: true, remoteSha: null });
      });
  }, []);

  // Keyboard + / - / 0 stage zoom shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        setStageZoom((z) => Math.min(1.8, Math.round((z + 0.1) * 10) / 10));
      } else if (e.key === '-' || e.key === '_') {
        e.preventDefault();
        setStageZoom((z) => Math.max(0.5, Math.round((z - 0.1) * 10) / 10));
      } else if (e.key === '0') {
        e.preventDefault();
        setStageZoom(1);
      } else if (e.key === 't' || e.key === 'T') {
        e.preventDefault();
        setNotesOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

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

  // ux-reduced-motion: presenter override feeds the orchestrator + CSS
  useEffect(() => {
    setForcedReducedMotion(uiSettings.reducedMotion);
    document.documentElement.dataset.reducedMotion = uiSettings.reducedMotion ? 'on' : 'off';
  }, [uiSettings.reducedMotion]);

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

  const defaultDeckSlidesRef = useRef<PresentationDeck['slides']>([]);
  const [slideOrderStatus, setSlideOrderStatus] = useState<string | null>(null);

  const applySlideOrder = (
    deck: PresentationDeck,
    order: string[] | null,
  ): PresentationDeck => {
    if (!order || order.length === 0) return deck;
    const byId = new Map(deck.slides.map((s) => [s.id, s]));
    const ordered: PresentationDeck['slides'] = [];
    for (const id of order) {
      const found = byId.get(id);
      if (found) {
        ordered.push(found);
        byId.delete(id);
      }
    }
    // Append any new YAML slides not yet in saved order
    for (const remaining of byId.values()) {
      ordered.push(remaining);
    }
    return { ...deck, slides: ordered };
  };

  const loadDeckUrl = useCallback(
    async (
      url: string,
      restoreSlideIndex?: number,
      restoreSlideParam?: string,
      restoreStep?: number,
    ) => {
      try {
        setLoadError(null);
        const result = await loadPresentationFromUrl(url);
        defaultDeckSlidesRef.current = result.deck.slides;
        let orderedDeck = result.deck;
        try {
          const res = await fetch(
            `/api/slide-order?deckId=${encodeURIComponent(result.deck.meta.id)}`,
            { cache: 'no-store' },
          );
          if (res.ok) {
            const data = (await res.json()) as { order?: string[] | null };
            if (Array.isArray(data.order) && data.order.length > 0) {
              orderedDeck = applySlideOrder(result.deck, data.order);
              setSlideOrderStatus('Loaded from Azure');
            } else {
              setSlideOrderStatus(null);
            }
          }
        } catch {
          setSlideOrderStatus(null);
        }
        setActiveFormat(result.format);
        setActiveDeckUrl(url);
        setDeckSourcePath(url.replace(/^\.\//, 'public/'));
        dispatch({ type: 'INIT', deck: orderedDeck });

        const targetSlideIdx = restoreSlideParam
          ? resolveSlideIndex(orderedDeck, restoreSlideParam)
          : typeof restoreSlideIndex === 'number' && restoreSlideIndex > 0
            ? Math.min(restoreSlideIndex, orderedDeck.slides.length - 1)
            : 0;

        if (orderedDeck.slides.length > 0 && (targetSlideIdx > 0 || typeof restoreStep === 'number')) {
          const targetSlide = orderedDeck.slides[targetSlideIdx];
          const targetRevealIdx = resolveRevealIndex(targetSlide, restoreStep);
          if (typeof targetRevealIdx === 'number') {
            dispatch({
              type: 'RESTORE_POSITION',
              slideIndex: targetSlideIdx,
              revealIndex: targetRevealIdx,
            });
          } else {
            dispatch({ type: 'GOTO_SLIDE', slideIndex: targetSlideIdx });
          }
        }
      } catch (err) {
        setLoadError({
          ...describeLoadError(url, err),
          url,
          slideIndex: restoreSlideIndex,
        });
      }
    },
    [],
  );

  useEffect(() => {
    const deepLink = parseDeepLinkParams(window.location.search);
    const saved = loadSavedPosition();
    if (deepLink.deck || deepLink.slide || typeof deepLink.step === 'number') {
      const targetDeckUrl = deepLink.deck
        ? normalizeDeckUrl(deepLink.deck)
        : saved?.deckUrl || DEFAULT_DECK_URL;
      void loadDeckUrl(targetDeckUrl, undefined, deepLink.slide, deepLink.step);
    } else if (saved) {
      void loadDeckUrl(saved.deckUrl, saved.slideIndex);
    } else {
      void loadDeckUrl(DEFAULT_DECK_URL);
    }
    fetch('./presentations/decks.json')
      .then((r) => (r.ok ? r.json() : []))
      .then((list: DeckCatalogEntry[]) => {
        if (Array.isArray(list)) setDeckCatalog(list);
      })
      .catch(() => {
        // Catalog optional fallback
      });
  }, [loadDeckUrl]);

  // Remember active deck and slide index across browser refreshes & sync URL deep-link
  useEffect(() => {
    if (!state || state.phase === 'DYNAMIC_SHOW_BUFFER') return;
    try {
      window.localStorage.setItem(
        LAST_POSITION_KEY,
        JSON.stringify({
          deckUrl: activeDeckUrl,
          slideIndex: state.slideIndex,
        }),
      );
      const slide = state.deck.slides[state.slideIndex];
      if (slide) {
        const step = state.revealIndex >= 0 ? state.revealIndex + 1 : undefined;
        const nextUrl = buildDeepLinkUrl(
          window.location.href,
          activeDeckUrl,
          slide.id,
          step,
        );
        if (nextUrl !== window.location.href) {
          window.history.replaceState(null, '', nextUrl);
        }
      }
    } catch {
      // Ignore storage quota / private mode errors
    }
  }, [activeDeckUrl, state?.deck.slides, state?.slideIndex, state?.revealIndex, state?.phase]);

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

  const overlayFlags: OverlayFlags = {
    shortcuts: shortcutsOpen,
    hudMenu: hudMenuOpen,
    audienceQuestion: audienceQuestionOpen,
    break: breakActive,
    networking: networkingActive,
    blackout: state?.phase === 'BLACKOUT',
    drawer: activeDrawer !== 'none',
    detour:
      state?.phase === 'DYNAMIC_SHOW_BUFFER' ||
      (state?.phase === 'BLACKOUT' &&
        state.previousPhaseBeforeBlackout === 'DYNAMIC_SHOW_BUFFER'),
  };
  const escHint = escapeHint(overlayFlags);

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
          case 'FIRST_SLIDE':
            dispatch({ type: 'GOTO_SLIDE', slideIndex: 0 });
            break;
          case 'LAST_SLIDE':
            dispatch({ type: 'GOTO_SLIDE', slideIndex: state.deck.slides.length - 1 });
            break;
          case 'BLACKOUT':
            dispatch({ type: 'TOGGLE_BLACKOUT' });
            break;
          case 'TOGGLE_PRESENT':
            togglePresent();
            break;
          case 'TOGGLE_SHORTCUTS':
            setShortcutsOpen((open) => !open);
            break;
          case 'EXIT_OVERLAY':
            // ux-drawer-mutual-exclusion: close the visually top-most layer first
            switch (topOverlay(overlayFlags)) {
              case 'shortcuts':
                setShortcutsOpen(false);
                break;
              case 'hudMenu':
                setHudMenuOpen(false);
                break;
              case 'audienceQuestion':
                setAudienceQuestionOpen(false);
                break;
              case 'break':
                setBreakActive(false);
                break;
              case 'networking':
                setNetworkingActive(false);
                break;
              case 'blackout':
                dispatch({ type: 'TOGGLE_BLACKOUT' });
                break;
              case 'drawer':
                setActiveDrawer('none');
                break;
              case 'detour':
                dispatch({ type: 'EXIT_DYNAMIC_SHOW' });
                break;
              default:
                break;
            }
            break;
          case 'OPEN_GAME':
            openGame();
            break;
          case 'TOGGLE_QA':
            toggleAudienceQuestion();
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
    shortcutsOpen,
    hudMenuOpen,
    togglePresent,
    overlayFlags.blackout,
    overlayFlags.detour,
  ]);

  useEffect(() => {
    void wakeLockRef.current?.setWanted(presentMode || breakActive || networkingActive);
  }, [presentMode, breakActive, networkingActive]);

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

  // ux-restart-guard: two-step Restart with an 8s Undo toast.
  const stateRef = useRef(state);
  stateRef.current = state;
  const [undoRestart, setUndoRestart] = useState<{
    slideIndex: number;
    revealIndex: number;
  } | null>(null);
  const undoTimerRef = useRef<number | null>(null);
  const confirmRestart = useCallback(() => {
    const current = stateRef.current;
    if (!current) return;
    if (current.slideIndex > 0 || current.revealIndex > -1) {
      setUndoRestart({
        slideIndex: current.slideIndex,
        revealIndex: current.revealIndex,
      });
      if (undoTimerRef.current !== null) window.clearTimeout(undoTimerRef.current);
      undoTimerRef.current = window.setTimeout(() => {
        setUndoRestart(null);
        undoTimerRef.current = null;
      }, UNDO_RESTART_MS);
    }
    dispatch({ type: 'RESET' });
  }, []);
  const restartConfirm = useTwoStepConfirm(confirmRestart);
  const handleUndoRestart = useCallback(() => {
    setUndoRestart((pos) => {
      if (pos) dispatch({ type: 'RESTORE_POSITION', ...pos });
      return null;
    });
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
  }, []);
  useEffect(
    () => () => {
      if (undoTimerRef.current !== null) window.clearTimeout(undoTimerRef.current);
    },
    [],
  );

  if (loadError) {
    // ux-load-error-recovery: never leave the presenter at a dead end.
    return (
      <div
        className="app-shell"
        style={{ alignItems: 'center', justifyContent: 'center', padding: 32 }}
      >
        <div
          className="callout-card tone-warning load-error-card"
          role="alert"
          style={{ maxWidth: 620 }}
        >
          <div className="callout-title">Failed to Load Presentation Schema</div>
          <p className="callout-body">
            File: <code>{loadError.file}</code>
          </p>
          <p className="callout-body">{loadError.message}</p>
          {loadError.firstIssue && (
            <p className="callout-body">
              First issue: <code>{loadError.firstIssue}</code>
            </p>
          )}
          <div className="load-error-actions">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void loadDeckUrl(loadError.url, loadError.slideIndex)}
            >
              Retry
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => {
                try {
                  window.localStorage.removeItem(LAST_POSITION_KEY);
                } catch {
                  // ignore storage errors
                }
                void loadDeckUrl(DEFAULT_DECK_URL);
              }}
            >
              Open default deck
            </button>
            <button
              type="button"
              className="btn"
              aria-expanded={deckPickerOpen}
              onClick={() => setDeckPickerOpen((v) => !v)}
            >
              Pick another deck
            </button>
          </div>
          {deckPickerOpen && (
            <ul className="load-error-deck-list">
              {deckCatalog.length === 0 && <li>No deck catalog available.</li>}
              {deckCatalog.map((entry) => (
                <li key={entry.id}>
                  <button
                    type="button"
                    className="btn"
                    disabled={entry.url === loadError.url}
                    onClick={() => {
                      setDeckPickerOpen(false);
                      void loadDeckUrl(entry.url);
                    }}
                  >
                    {entry.title}
                  </button>
                </li>
              ))}
            </ul>
          )}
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

            <Tooltip
              label="Changes Log"
              shortcut="Click"
              description="Open changelog and jump directly to updated slides"
            >
              <button
                type="button"
                className="badge btn-changelog-pill"
                onClick={() => setActiveDrawer('changelog')}
                style={{ cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 5 }}
              >
                <History size={12} color="#38bdf8" />
                <span>changes_log</span>
              </button>
            </Tooltip>
          </div>

          <div className="fsm-badges">
            <button
              type="button"
              className="badge"
              style={{
                cursor: 'pointer',
                borderColor: notesOpen ? '#22d3ee' : undefined,
                color: notesOpen ? '#e0f2fe' : undefined,
              }}
              title="Take notes on this slide & collect all notes at the end (shortcut: T)"
              onClick={(e) => {
                e.stopPropagation();
                setNotesOpen((v) => !v);
              }}
            >
              📝 Notes
              {slideNotes.filter((n) => n.deckId === state.deck.meta.id).length > 0
                ? ` (${slideNotes.filter((n) => n.deckId === state.deck.meta.id).length})`
                : ''}
            </button>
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
            <div style={{ position: 'relative' }}>
              <button
                type="button"
                className="badge"
                style={{ cursor: 'pointer' }}
                title="Click to give feedback for Previous, Current, or Next slide"
                onClick={(e) => {
                  e.stopPropagation();
                  setSlideFeedbackMenuOpen((v) => !v);
                }}
              >
                SLIDE {state.slideIndex + 1}/{totalSlides} · STEP{' '}
                {Math.max(0, activeRevealIndex + 1)}/{activeSlide.reveals.length} ▾
              </button>
              {slideFeedbackMenuOpen && (
                <div
                  style={{
                    position: 'absolute',
                    top: 'calc(100% + 6px)',
                    right: 0,
                    minWidth: 240,
                    padding: 8,
                    borderRadius: 12,
                    background: 'rgba(10, 15, 28, 0.96)',
                    border: '1px solid rgba(56, 189, 248, 0.35)',
                    boxShadow: '0 16px 36px rgba(0,0,0,0.55)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                    zIndex: 9000,
                  }}
                  onClick={(e) => e.stopPropagation()}
                >
                  {(
                    [
                      { label: '← Previous slide', idx: state.slideIndex - 1, isAddNew: false },
                      { label: '• Current slide', idx: state.slideIndex, isAddNew: false },
                      {
                        label: '→ Next slide',
                        idx: state.slideIndex + 1,
                        isAddNew: state.slideIndex + 1 >= totalSlides,
                      },
                    ] as const
                  ).map((opt) => {
                    const target = state.deck.slides[opt.idx];
                    const disabled = !target && !opt.isAddNew;
                    return (
                      <button
                        key={opt.label}
                        type="button"
                        className="btn"
                        disabled={disabled}
                        style={{
                          justifyContent: 'flex-start',
                          fontSize: 12,
                          opacity: disabled ? 0.4 : 1,
                        }}
                        onClick={() => {
                          setSlideFeedbackMenuOpen(false);
                          if (disabled) return;
                          const api = (
                            window as unknown as {
                              KineticFeedback?: {
                                openComposer?: (o: {
                                  quote: string;
                                  section: string;
                                }) => void;
                              };
                            }
                          ).KineticFeedback;
                          if (opt.isAddNew) {
                            api?.openComposer?.({
                              quote: `[${activeSlide.id}:after] Add a new slide after "${activeSlide.narrative.title}"`,
                              section: 'Add a new slide',
                            });
                            return;
                          }
                          if (!target) return;
                          api?.openComposer?.({
                            quote: `[${target.id}:header] ${target.narrative.title}`,
                            section: target.narrative.title,
                          });
                        }}
                      >
                        💬 {opt.label}
                        {opt.isAddNew
                          ? ' (Add new slide)'
                          : target
                            ? ` (${opt.idx + 1})`
                            : ''}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
            <span className="badge">
              <Radio size={12} />
              {lastSignal ? lastSignal.code : 'HID READY'}
            </span>
            {(() => {
              // ux-presenter-timing: elapsed / target with a pacing dot
              const pacing = computePacing(state.deck, state.slideIndex, elapsedSec);
              const pct = Math.round(pacing.overRatio * 100);
              const label =
                pacing.tone === 'green'
                  ? 'on pace'
                  : `${pct}% over budget`;
              return (
                <span
                  className={`badge pacing-chip tone-${pacing.tone}`}
                  title={`Budget through this slide: ${formatClock(pacing.budgetThroughSlideSec)} · ${label}`}
                  aria-label={`Elapsed ${formatClock(elapsedSec)} of ${formatClock(pacing.totalTargetSec)} target, ${label}`}
                >
                  <span className="pacing-dot" aria-hidden="true" />
                  {formatClock(elapsedSec)} / {formatClock(pacing.totalTargetSec)}
                </span>
              );
            })()}
          </div>
        </header>
      )}

      <div className="progress-track">
        <div className="progress-fill" style={{ width: `${progressPct}%` }} />
      </div>

      {/* Main Animated GSAP Stage */}
      <main className="stage-viewport">
        <div
          className="stage-zoom-frame"
          style={{
            transform: stageZoom === 1 ? undefined : `scale(${stageZoom})`,
          }}
        >
        <ErrorBoundary name="Stage">
        <SlideStage
          slide={activeSlide}
          slideIndex={state.slideIndex}
          deckSourcePath={deckSourcePath}
          deckUrl={activeDeckUrl}
          audienceQuestionVisible={false}
          revealIndex={activeRevealIndex}
          direction={state.direction}
          navigationEpoch={state.navigationEpoch}
          isDynamicShow={isDynamicShow}
          showCopyButtons={uiSettings.showUniqueIds && uiSettings.showElementCopyButtons}
          showUniqueIds={uiSettings.showUniqueIds}
          onExitDetour={() => dispatch({ type: 'EXIT_DYNAMIC_SHOW' })}
          onBlockAction={(action) => {
            if (action === 'open-send-email') {
              setActiveDrawer('email');
            }
          }}
        />
        </ErrorBoundary>
        </div>
      </main>

      {/* On-screen Zoom Controls (bottom-right) */}
      <div className="stage-zoom-controls" role="group" aria-label="Stage zoom controls">
        <button
          type="button"
          className="stage-zoom-btn"
          title="Zoom out"
          aria-label="Zoom out"
          onClick={() =>
            setStageZoom((z) => Math.max(0.5, Math.round((z - 0.1) * 10) / 10))
          }
        >
          <ZoomOut size={15} />
        </button>
        <button
          type="button"
          className="stage-zoom-readout"
          title="Reset zoom to 100%"
          onClick={() => setStageZoom(1)}
        >
          {Math.round(stageZoom * 100)}%
        </button>
        <button
          type="button"
          className="stage-zoom-btn"
          title="Zoom in"
          aria-label="Zoom in"
          onClick={() =>
            setStageZoom((z) => Math.min(1.8, Math.round((z + 0.1) * 10) / 10))
          }
        >
          <ZoomIn size={15} />
        </button>
      </div>

      {/* Bottom Presenter HUD & Controls */}
      {uiSettings.showBottomHud && (
        <footer className="bottom-hud" ref={hudRef}>
          <div className="hud-controls">
            <div className="hud-group hud-group-primary" role="group" aria-label="Navigate">
            <Tooltip
              label="Previous Step / Slide"
              shortcut="B / ←"
              description="Step back to previous reveal beat or previous slide"
            >
              <button
                type="button"
                className="btn btn-lg hud-prev"
                onClick={() => dispatch({ type: 'PREV' })}
              >
                <ChevronLeft size={16} /> Prev
              </button>
            </Tooltip>

            <Tooltip
              label="Next Reveal / Slide"
              shortcut="N / Space / →"
              description="Trigger next progressive reveal or advance to next slide"
            >
              <button
                type="button"
                className="btn btn-primary btn-lg hud-next"
                onClick={() => dispatch({ type: 'NEXT' })}
              >
                Next <ChevronRight size={16} />
              </button>
            </Tooltip>

            </div>

            <div className="hud-group hud-group-stage" role="group" aria-label="Stage tools">
            <Tooltip
              label={presentMode ? 'Exit Present Mode' : 'Present'}
              shortcut="P"
              description="Fullscreen the stage and keep the screen awake (wake lock)"
            >
              <button
                type="button"
                className={`btn ${presentMode ? 'btn-primary' : ''}`}
                aria-pressed={presentMode}
                onClick={togglePresent}
              >
                {presentMode ? <Minimize size={15} /> : <Maximize size={15} />} Present
              </button>
            </Tooltip>

            <Tooltip
              label="Switch Slide Deck"
              shortcut="V / D"
              description="Switch between Intro, Sessions 01–10 & Outro decks"
            >
              <button
                type="button"
                className="btn"
                onClick={() => setActiveDrawer('decks')}
              >
                <BookOpen size={15} /> Decks ({deckCatalog.length || 12})
              </button>
            </Tooltip>

            <Tooltip
              label="Slide Navigator"
              shortcut="L"
              description="Jump directly to any slide in the active presentation"
            >
              <button
                type="button"
                className="btn"
                onClick={() => setActiveDrawer('slides')}
              >
                <Layers size={15} /> Slides ({state.slideIndex + 1}/{totalSlides})
              </button>
            </Tooltip>

            <Tooltip
              label="Blackout Curtain"
              shortcut="C / ."
              description="Theatrical blackout to pull full audience focus to the speaker"
            >
              <button
                type="button"
                className="btn"
                aria-label="Blackout curtain"
                onClick={() => dispatch({ type: 'TOGGLE_BLACKOUT' })}
              >
                <EyeOff size={15} />
              </button>
            </Tooltip>

            <Tooltip
              label="5-Minute Break"
              shortcut="W"
              description="Launch 5-minute break countdown timer with relaxing visual pulse"
            >
              <button
                type="button"
                className="btn"
                onClick={toggleBreak}
              >
                <Coffee size={15} /> Break
              </button>
            </Tooltip>

            <Tooltip
              label="Networking Overlay"
              shortcut="H"
              description="Display networking prompt and countdown to session close at 21:30 BST"
            >
              <button
                type="button"
                className="btn"
                onClick={toggleNetworking}
              >
                <Handshake size={15} /> Network
              </button>
            </Tooltip>

            <Tooltip
              label="Audience Question QR"
              shortcut="Q"
              description="Toggle live question prompt and instant phone scanner QR code"
            >
              <button
                type="button"
                className="btn"
                onClick={toggleAudienceQuestion}
              >
                <QrCode size={15} /> {audienceQuestionOpen ? 'Hide Q' : 'Question'}
              </button>
            </Tooltip>

            <Tooltip
              label="Drawing Board"
              shortcut="/"
              description="Open interactive Excalidraw whiteboarding canvas to sketch live"
            >
              <button
                type="button"
                className="btn"
                onClick={() => setDrawingOpen(true)}
              >
                <PenTool size={15} /> Draw
              </button>
            </Tooltip>

            </div>

            <div className="hud-group hud-group-operator" role="group" aria-label="Operator tools">
          {uiSettings.showOperatorTools && (
            <Tooltip
              label="Review Presentation"
              shortcut="F"
              description="Rate slides & log bulk feedback for AI agent auto-refactoring"
            >
              <button
                type="button"
                className="btn btn-amber"
                onClick={() => setActiveDrawer('review')}
              >
                <Star size={15} fill="#f59e0b" color="#f59e0b" /> Review (F)
                {deckReviewedCount > 0 ? ` (${deckReviewedCount})` : ''}
              </button>
            </Tooltip>
          )}

            <Tooltip
              label="Stage Settings"
              shortcut="S / ,"
              description="Customize top bar, bottom HUD, copy buttons, and layout toggles"
            >
              <button
                type="button"
                className="btn"
                onClick={() => setActiveDrawer('settings')}
              >
                <Settings size={15} /> Settings
              </button>
            </Tooltip>

            <Tooltip
              label="Restart Deck"
              shortcut="Click twice"
              description="Return to Slide 1 and reset all reveals. Click again within 3s to confirm; Undo is offered for 8s."
            >
              <button
                type="button"
                className={`btn btn-restart btn-destructive ${restartConfirm.armed ? 'is-armed' : ''}`}
                aria-label={restartConfirm.armed ? 'Click again to restart deck' : 'Restart deck'}
                onClick={restartConfirm.press}
              >
                <RotateCcw size={15} />
                {restartConfirm.armed && <span>Click again to restart</span>}
              </button>
            </Tooltip>

            <div className="hud-menu" ref={hudMenuRef}>
              <button
                type="button"
                className={`btn ${hudMenuOpen ? 'btn-primary' : ''}`}
                aria-haspopup="menu"
                aria-expanded={hudMenuOpen}
                aria-label="More operator tools"
                onClick={() => setHudMenuOpen((v) => !v)}
              >
                ⋯
                {flyStatus.checked && flyStatus.behind && <span className="hud-menu-dot" aria-hidden="true" />}
              </button>
              {hudMenuOpen && (
                <div className="hud-menu-popover" role="menu" aria-label="Operator tools">
              <button
                type="button"
                role="menuitemcheckbox"
                aria-checked={uiSettings.showUniqueIds}
                className={`btn ${uiSettings.showUniqueIds ? 'btn-primary' : ''}`}
                onClick={() => {
                  setHudMenuOpen(false);
                  const next = !uiSettings.showUniqueIds;
                  handleUpdateUiSettings({
                    ...uiSettings,
                    showUniqueIds: next,
                    showElementCopyButtons: next,
                  });
                }}
              >
                🐞 IDs {uiSettings.showUniqueIds ? 'ON' : 'OFF'}
              </button>
              <a
                role="menuitem"
                onClick={() => setHudMenuOpen(false)}
                href="/gallery"
                target="_blank"
                rel="noopener noreferrer"
                className="btn"
                style={{ textDecoration: 'none' }}
              >
                🖼️ Gallery ↗
              </a>
              <a
                role="menuitem"
                onClick={() => setHudMenuOpen(false)}
                href="https://kineticdeck-gsap.fly.dev/"
                target="_blank"
                rel="noopener noreferrer"
                className="btn"
                style={{
                  textDecoration: 'none',
                  borderColor:
                    flyStatus.checked && flyStatus.behind
                      ? 'rgba(245, 158, 11, 0.7)'
                      : undefined,
                }}
              >
                🚀 Live (Fly.io) ↗
                {flyStatus.checked && flyStatus.behind && (
                  <span
                    style={{
                      marginLeft: 4,
                      padding: '2px 6px',
                      borderRadius: 6,
                      fontSize: 10,
                      fontWeight: 700,
                      background: 'rgba(245, 158, 11, 0.22)',
                      color: '#fcd34d',
                    }}
                  >
                    ⚠️ Behind
                  </span>
                )}
                {flyStatus.checked && !flyStatus.behind && (
                  <span
                    style={{
                      marginLeft: 4,
                      fontSize: 10,
                      color: '#34d399',
                    }}
                  >
                    ✓
                  </span>
                )}
              </a>
                </div>
              )}
            </div>
            </div>
          </div>
        </footer>
      )}

      {escHint && (
        <div className="esc-hint" aria-live="polite">
          <kbd>Esc</kbd> {escHint.replace('Esc ', '')}
        </div>
      )}

      {undoRestart && (
        <div className="undo-toast" role="status" aria-live="polite">
          <span>
            Deck restarted (was slide {undoRestart.slideIndex + 1}).
          </span>
          <button type="button" className="btn btn-primary" onClick={handleUndoRestart}>
            Undo restart
          </button>
        </div>
      )}

      {/* Stealth Floating Settings Button when Bottom HUD is hidden */}
      {!uiSettings.showBottomHud && (
        <Tooltip
          label="Stage Settings"
          shortcut="S / ,"
          description="Open HUD, stage visibility, and theme settings drawer"
        >
          <button
            type="button"
            className="floating-settings-btn"
            onClick={() => setActiveDrawer('settings')}
          >
            <Settings size={14} /> Settings
          </button>
        </Tooltip>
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

      {audienceQuestionOpen && (
        <AudienceQuestionPanel
          question={activeSlide.audienceQuestion}
          slideId={activeSlide.id}
          deckUrl={activeDeckUrl}
          onClose={() => setAudienceQuestionOpen(false)}
        />
      )}

      <NetworkingOverlay
        active={networkingActive}
        onDismiss={() => setNetworkingActive(false)}
      />

      {drawingOpen && (
        <ErrorBoundary
          name="Drawing board"
          variant="overlay"
          onRecover={() => setDrawingOpen(false)}
        >
          <DrawingBoardOverlay onClose={() => setDrawingOpen(false)} />
        </ErrorBoundary>
      )}

      <ShortcutCheatSheet
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />

      {/* Operator Drawers */}
      <ErrorBoundary
        name="Drawer"
        variant="overlay"
        onRecover={() => setActiveDrawer('none')}
      >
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
        orderStatus={slideOrderStatus}
        onSelectSlide={(idx) => dispatch({ type: 'GOTO_SLIDE', slideIndex: idx })}
        onReorderSlides={(nextOrderIds) => {
          const activeId = state.deck.slides[state.slideIndex]?.id;
          const reorderedDeck = applySlideOrder(state.deck, nextOrderIds);
          const nextIdx = activeId
            ? Math.max(
                0,
                reorderedDeck.slides.findIndex((s) => s.id === activeId),
              )
            : state.slideIndex;
          dispatch({ type: 'INIT', deck: reorderedDeck });
          dispatch({ type: 'GOTO_SLIDE', slideIndex: nextIdx });
          setSlideOrderStatus('Saving to Azure…');
          void fetch('/api/slide-order', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              deckId: reorderedDeck.meta.id,
              order: nextOrderIds,
            }),
          })
            .then((r) => r.json())
            .then((d: { ok?: boolean; storage?: string }) => {
              setSlideOrderStatus(
                d.ok
                  ? d.storage === 'azure'
                    ? 'Saved to Azure'
                    : 'Saved locally'
                  : 'Save failed',
              );
            })
            .catch(() => setSlideOrderStatus('Save failed'));
        }}
        onResetOrder={() => {
          const activeId = state.deck.slides[state.slideIndex]?.id;
          const baseSlides = defaultDeckSlidesRef.current;
          const resetDeck =
            baseSlides.length > 0 ? { ...state.deck, slides: baseSlides } : state.deck;
          const nextIdx = activeId
            ? Math.max(
                0,
                resetDeck.slides.findIndex((s) => s.id === activeId),
              )
            : 0;
          dispatch({ type: 'INIT', deck: resetDeck });
          dispatch({ type: 'GOTO_SLIDE', slideIndex: nextIdx });
          setSlideOrderStatus('Resetting…');
          void fetch('/api/slide-order', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ deckId: resetDeck.meta.id, order: null }),
          })
            .then(() => setSlideOrderStatus('Default order'))
            .catch(() => setSlideOrderStatus('Reset failed'));
        }}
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
        slide={
          state.deck.slides[state.slideIndex]?.id === 'slide-07-interactive' &&
          !state.deck.slides[state.slideIndex]?.audienceQuestion
            ? (state.deck.slides.find((s) => s.id === 'slide-06-closing') ??
              state.deck.slides[state.slideIndex])
            : state.deck.slides[state.slideIndex]
        }
        onClose={() => setActiveDrawer('none')}
      />

      <AdminDrawer
        open={activeDrawer === 'admin'}
        onClose={() => setActiveDrawer('none')}
      />
      </ErrorBoundary>

      <ErrorBoundary
        name="Review tools"
        variant="overlay"
        onRecover={() => setActiveDrawer('none')}
      >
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

      {/* Changes Log Drawer & Jump Links */}
      <ChangelogDrawer
        open={activeDrawer === 'changelog'}
        entries={typeof __CHANGELOG_ENTRIES__ !== 'undefined' ? __CHANGELOG_ENTRIES__ : []}
        slides={state.deck.slides}
        onSelectSlide={(slideIndex) => dispatch({ type: 'GOTO_SLIDE', slideIndex })}
        onClose={() => setActiveDrawer('none')}
      />

      {/* Per-Slide Practical Note Taking & End-of-Session Collector (T) */}
      <SlideNotesPanel
        open={notesOpen}
        deck={state.deck}
        slideId={activeSlide.id}
        slideIndex={state.slideIndex}
        slideTitle={activeSlide.narrative.title}
        notes={slideNotes}
        onChangeNotes={handleUpdateSlideNotes}
        onJumpToSlide={(slideIndex) => dispatch({ type: 'GOTO_SLIDE', slideIndex })}
        onClose={() => setNotesOpen(false)}
      />
      </ErrorBoundary>
    </div>
  );
}
