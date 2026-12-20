import { useCallback, useEffect, useRef, useState } from 'react';
import {
  pressTwoStep,
  TWO_STEP_WINDOW_MS,
  type TwoStepState,
} from '../engine/twoStepConfirm';

/**
 * Non-blocking replacement for window.confirm(): the first press arms,
 * a second press within the window runs `onConfirm`. Auto-disarms.
 */
export function useTwoStepConfirm(
  onConfirm: () => void,
  windowMs: number = TWO_STEP_WINDOW_MS,
): { armed: boolean; press: () => void; disarm: () => void } {
  const [state, setState] = useState<TwoStepState>({ armedAtMs: null });
  const timerRef = useRef<number | null>(null);

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  useEffect(() => clearTimer, []);

  const disarm = useCallback(() => {
    clearTimer();
    setState({ armedAtMs: null });
  }, []);

  const press = useCallback(() => {
    const { next, confirmed } = pressTwoStep(state, Date.now(), windowMs);
    clearTimer();
    setState(next);
    if (confirmed) {
      onConfirm();
      return;
    }
    timerRef.current = window.setTimeout(() => {
      setState({ armedAtMs: null });
      timerRef.current = null;
    }, windowMs);
  }, [state, onConfirm, windowMs]);

  return { armed: state.armedAtMs !== null, press, disarm };
}
