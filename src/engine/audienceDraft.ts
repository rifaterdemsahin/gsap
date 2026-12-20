/**
 * ux-audience-answer-feedback: keep unsent phone answers across reloads and
 * retry a flaky venue Wi-Fi POST once before showing an error.
 */
interface StorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
}

export function audienceDraftKey(deckUrl: string, slideId: string): string {
  return `kineticdeck_answer_draft::${deckUrl}::${slideId}`;
}

export function loadAudienceDraft(storage: StorageLike | null, key: string): string {
  try {
    return storage?.getItem(key) ?? '';
  } catch {
    return '';
  }
}

export function saveAudienceDraft(storage: StorageLike | null, key: string, text: string): void {
  try {
    if (!storage) return;
    if (text.trim()) storage.setItem(key, text);
    else storage.removeItem(key);
  } catch {
    // Private mode / quota: the draft just won't survive a reload.
  }
}

export interface RetryOptions {
  retries?: number;
  baseDelayMs?: number;
  sleep?: (ms: number) => Promise<void>;
  onRetry?: (attempt: number, err: unknown) => void;
}

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Runs `fn`, retrying failures with exponential backoff (default: once after 800ms). */
export async function withRetry<T>(fn: () => Promise<T>, opts: RetryOptions = {}): Promise<T> {
  const { retries = 1, baseDelayMs = 800, sleep = defaultSleep, onRetry } = opts;
  let attempt = 0;
  for (;;) {
    try {
      return await fn();
    } catch (err) {
      if (attempt >= retries) throw err;
      attempt += 1;
      onRetry?.(attempt, err);
      await sleep(baseDelayMs * 2 ** (attempt - 1));
    }
  }
}
