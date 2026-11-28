import { useCallback, useEffect, useRef, useState } from "react";

export type NetFoldMotion = {
  progress: number;
  showFold: boolean;
  seek: (progress: number) => void;
  fold: () => void;
  unfold: () => void;
  reset: () => void;
};

type Endpoint = 0 | 1;

const FULL_TRAVEL_MS = 850;

function clamp(value: number): number {
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
}

function ease(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export function useNetFoldMotion(
  onMotionSettled?: (progress: 0 | 1) => void,
): NetFoldMotion {
  const [progress, setProgress] = useState(0);
  const progressRef = useRef(0);
  const frameRef = useRef<number | null>(null);
  const generationRef = useRef(0);
  const settledRef = useRef(onMotionSettled);

  useEffect(() => {
    settledRef.current = onMotionSettled;
  }, [onMotionSettled]);

  const cancelMotion = useCallback(() => {
    generationRef.current += 1;
    if (frameRef.current !== null) {
      cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    }
  }, []);

  const commit = useCallback((value: number) => {
    const next = clamp(value);
    progressRef.current = next;
    setProgress(next);
    return next;
  }, []);

  const seek = useCallback(
    (value: number) => {
      cancelMotion();
      const previous = progressRef.current;
      const next = commit(value);
      if (next !== previous && (next === 0 || next === 1)) {
        settledRef.current?.(next);
      }
    },
    [cancelMotion, commit],
  );

  const animateTo = useCallback(
    (target: Endpoint) => {
      cancelMotion();
      const start = clamp(progressRef.current);
      if (start === target) return;
      const generation = generationRef.current;
      const duration = Math.max(1, FULL_TRAVEL_MS * Math.abs(target - start));
      let startedAt: number | null = null;

      const step = (timestamp: number) => {
        if (generationRef.current !== generation) return;
        if (startedAt === null) startedAt = timestamp;
        const elapsed = Math.min(1, (timestamp - startedAt) / duration);
        commit(start + (target - start) * ease(elapsed));
        if (elapsed < 1) {
          frameRef.current = requestAnimationFrame(step);
          return;
        }
        frameRef.current = null;
        commit(target);
        settledRef.current?.(target);
      };

      frameRef.current = requestAnimationFrame(step);
    },
    [cancelMotion, commit],
  );

  const fold = useCallback(() => animateTo(1), [animateTo]);
  const unfold = useCallback(() => animateTo(0), [animateTo]);

  const reset = useCallback(() => {
    cancelMotion();
    commit(0);
  }, [cancelMotion, commit]);

  useEffect(
    () => () => {
      generationRef.current += 1;
      if (frameRef.current !== null) {
        cancelAnimationFrame(frameRef.current);
        frameRef.current = null;
      }
    },
    [],
  );

  return {
    progress,
    showFold: progress > 0,
    seek,
    fold,
    unfold,
    reset,
  };
}
