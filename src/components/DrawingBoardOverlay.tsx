import { lazy, Suspense, useEffect, useMemo, useRef } from 'react';
import { PenTool, X } from 'lucide-react';
import type {
  ExcalidrawImperativeAPI,
  ExcalidrawInitialDataState,
} from '@excalidraw/excalidraw/types';

const DRAWING_STORAGE_KEY = 'kineticdeck_drawing_board_v1';

const ExcalidrawLazy = lazy(async () => {
  const [mod] = await Promise.all([
    import('@excalidraw/excalidraw'),
    import('@excalidraw/excalidraw/index.css'),
  ]);
  return { default: mod.Excalidraw };
});

function loadScene(): ExcalidrawInitialDataState {
  try {
    const raw = window.localStorage.getItem(DRAWING_STORAGE_KEY);
    if (raw) {
      return JSON.parse(raw) as ExcalidrawInitialDataState;
    }
  } catch {
    // Corrupt/oversized scene — start with a clean board.
  }
  return {
    appState: {
      viewBackgroundColor: '#0b101b',
      theme: 'dark',
    },
  };
}

interface DrawingBoardOverlayProps {
  onClose: () => void;
}

/**
 * Full-screen Excalidraw board opened with '/'. Provides the standard
 * Excalidraw toolbox (select, rectangle, diamond, ellipse, arrow, line,
 * free draw, text, image, eraser) and native image paste/drop.
 */
export function DrawingBoardOverlay({ onClose }: DrawingBoardOverlayProps) {
  const initialData = useMemo(loadScene, []);
  const saveTimer = useRef<number | null>(null);
  const lastScene = useRef<unknown>(null);

  const persistNow = () => {
    if (lastScene.current === null) return;
    try {
      window.localStorage.setItem(
        DRAWING_STORAGE_KEY,
        JSON.stringify(lastScene.current),
      );
    } catch {
      // localStorage quota — the live board still works this session.
    }
  };

  const scheduleSave = (scene: unknown) => {
    lastScene.current = scene;
    if (saveTimer.current !== null) {
      window.clearTimeout(saveTimer.current);
    }
    saveTimer.current = window.setTimeout(() => {
      saveTimer.current = null;
      persistNow();
    }, 400);
  };

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target;
      const tag =
        target instanceof HTMLElement ? target.tagName.toLowerCase() : '';
      const editable =
        tag === 'input' ||
        tag === 'textarea' ||
        (target instanceof HTMLElement && target.isContentEditable);

      if (event.key === '/' && !editable) {
        event.preventDefault();
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      if (saveTimer.current !== null) {
        window.clearTimeout(saveTimer.current);
      }
      persistNow();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onClose]);

  return (
    <div className="drawing-overlay" role="dialog" aria-modal="true">
      <header className="drawing-header">
        <div className="drawing-title">
          <PenTool size={16} color="#22d3ee" />
          <strong>Drawing Board</strong>
          <span className="drawing-hint">
            ✏️ Shapes · Arrows · Text · Free draw · 📋 Paste images (⌘V / Ctrl+V)
          </span>
        </div>
        <button
          type="button"
          className="btn"
          onClick={onClose}
          title="Return to the slides (/ or click)"
        >
          <X size={15} /> Back to slides
        </button>
      </header>

      <div className="drawing-canvas">
        <Suspense
          fallback={
            <div className="drawing-loading">Loading Excalidraw canvas…</div>
          }
        >
          <ExcalidrawLazy
            initialData={initialData}
            onChange={(elements, appState, files) => {
              scheduleSave({
                elements,
                appState: {
                  viewBackgroundColor: appState.viewBackgroundColor,
                  theme: appState.theme,
                },
                files,
              });
            }}
            theme="dark"
            name="KineticDeck Drawing Board"
            excalidrawAPI={(api: ExcalidrawImperativeAPI) => {
              api.updateScene({
                appState: {
                  theme: 'dark',
                  viewBackgroundColor: '#0b101b',
                },
              });
            }}
          />
        </Suspense>
      </div>
    </div>
  );
}
