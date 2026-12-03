import { startTransition, useEffect, useState } from "react";

interface Settled<I, O> {
  input: I;
  output: O;
}

/**
 * Runs an expensive `compute` outside render. The first input, and any input
 * `runsAtOnce` says can't reuse the last answer, is computed during render so
 * nothing stale shows; later inputs keep the last output until they stop
 * changing for `delayMs`, then compute once in a timer as a transition.
 * `compute` must be stable.
 */
export function useSettledComputation<I, O>(
  input: I | null,
  compute: (input: I) => O,
  options: { delayMs: number; runsAtOnce: (previous: I, next: I) => boolean },
): O | null {
  const { delayMs, runsAtOnce } = options;
  const [settled, setSettled] = useState<Settled<I, O> | null>(null);

  let current = settled;
  if (input === null) {
    if (settled !== null) setSettled(null);
    current = null;
  } else if (settled === null || runsAtOnce(settled.input, input)) {
    current = { input, output: compute(input) };
    setSettled(current);
  }

  const pending = input !== null && current !== null && current.input !== input;
  useEffect(() => {
    if (!pending || input === null) return;
    const timer = window.setTimeout(() => {
      const output = compute(input);
      startTransition(() => setSettled({ input, output }));
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [compute, delayMs, input, pending]);

  return current?.output ?? null;
}
