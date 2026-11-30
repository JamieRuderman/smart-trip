import { useCallback, useEffect, useRef } from "react";

/** Runs the last scheduled task once `delayMs` passes without another, and on
 *  unmount, so a change made just before leaving the view isn't lost. */
export function useDeferredCommit(delayMs: number) {
  const pending = useRef<(() => void) | null>(null);
  const timer = useRef<number | undefined>(undefined);

  const cancel = useCallback(() => {
    window.clearTimeout(timer.current);
    pending.current = null;
  }, []);

  const schedule = useCallback(
    (task: () => void) => {
      window.clearTimeout(timer.current);
      const run = () => {
        pending.current = null;
        task();
      };
      pending.current = run;
      timer.current = window.setTimeout(run, delayMs);
    },
    [delayMs],
  );

  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
      pending.current?.();
    },
    [],
  );

  return { schedule, cancel };
}
