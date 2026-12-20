/**
 * ux-fullscreen-wakelock: fullscreen toggle + Screen Wake Lock that is
 * re-acquired when the tab becomes visible again (browsers drop it on hide).
 */
interface WakeLockSentinelLike {
  released?: boolean;
  release: () => Promise<void>;
  addEventListener?: (type: 'release', cb: () => void) => void;
}

interface WakeLockApiLike {
  request: (type: 'screen') => Promise<WakeLockSentinelLike>;
}

interface DocLike {
  visibilityState: string;
  addEventListener: (type: 'visibilitychange', cb: () => void) => void;
  removeEventListener: (type: 'visibilitychange', cb: () => void) => void;
}

export interface WakeLockManager {
  /** Whether we currently want the screen kept awake. */
  setWanted: (wanted: boolean) => Promise<void>;
  isHeld: () => boolean;
  dispose: () => void;
}

export function createWakeLockManager(
  wakeLock: WakeLockApiLike | undefined,
  doc: DocLike,
): WakeLockManager {
  let wanted = false;
  let sentinel: WakeLockSentinelLike | null = null;

  const acquire = async () => {
    if (!wakeLock || !wanted || doc.visibilityState !== 'visible') return;
    if (sentinel && !sentinel.released) return;
    try {
      sentinel = await wakeLock.request('screen');
      sentinel.addEventListener?.('release', () => {
        sentinel = null;
      });
    } catch {
      sentinel = null; // e.g. battery saver / permissions policy
    }
  };

  const release = async () => {
    const s = sentinel;
    sentinel = null;
    if (s && !s.released) {
      try {
        await s.release();
      } catch {
        // ignore
      }
    }
  };

  const onVisibility = () => {
    if (doc.visibilityState === 'visible') void acquire();
  };
  doc.addEventListener('visibilitychange', onVisibility);

  return {
    setWanted: async (next) => {
      wanted = next;
      if (next) await acquire();
      else await release();
    },
    isHeld: () => Boolean(sentinel && !sentinel.released),
    dispose: () => {
      doc.removeEventListener('visibilitychange', onVisibility);
      void release();
    },
  };
}

export function isFullscreen(): boolean {
  return typeof document !== 'undefined' && Boolean(document.fullscreenElement);
}

export async function toggleFullscreen(): Promise<boolean> {
  try {
    if (document.fullscreenElement) {
      await document.exitFullscreen();
      return false;
    }
    await document.documentElement.requestFullscreen();
    return true;
  } catch {
    return Boolean(document.fullscreenElement);
  }
}
