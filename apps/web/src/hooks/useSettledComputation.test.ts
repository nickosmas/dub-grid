import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useSettledComputation } from "./useSettledComputation";

interface Input {
  period: string;
  value: number;
}

const periodChanged = (previous: Input, next: Input) => previous.period !== next.period;

function setup(initial: Input | null) {
  const compute = vi.fn((input: Input) => `${input.period}:${input.value}`);
  const hook = renderHook(
    ({ input }: { input: Input | null }) =>
      useSettledComputation(input, compute, { delayMs: 250, runsAtOnce: periodChanged }),
    { initialProps: { input: initial } },
  );
  return { compute, ...hook };
}

describe("useSettledComputation", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("computes the first input during render", () => {
    const { result, compute } = setup({ period: "a", value: 1 });
    expect(result.current).toBe("a:1");
    expect(compute).toHaveBeenCalledTimes(1);
  });

  it("keeps the last answer through a burst of changes and computes once after it", () => {
    const { result, rerender, compute } = setup({ period: "a", value: 1 });
    compute.mockClear();

    for (let value = 2; value <= 5; value += 1) {
      rerender({ input: { period: "a", value } });
      act(() => vi.advanceTimersByTime(100));
    }
    expect(result.current).toBe("a:1");
    expect(compute).not.toHaveBeenCalled();

    act(() => vi.advanceTimersByTime(250));
    expect(result.current).toBe("a:5");
    expect(compute).toHaveBeenCalledTimes(1);
  });

  it("computes at once when the last answer can't be reused", () => {
    const { result, rerender } = setup({ period: "a", value: 1 });
    rerender({ input: { period: "b", value: 1 } });
    expect(result.current).toBe("b:1");
  });

  it("forgets the answer when the input goes away", () => {
    const { result, rerender, compute } = setup({ period: "a", value: 1 });
    rerender({ input: null });
    expect(result.current).toBeNull();

    compute.mockClear();
    rerender({ input: { period: "a", value: 2 } });
    expect(result.current).toBe("a:2");
    expect(compute).toHaveBeenCalledTimes(1);
  });

  it("drops a pending computation when unmounted", () => {
    const { rerender, unmount, compute } = setup({ period: "a", value: 1 });
    rerender({ input: { period: "a", value: 2 } });
    compute.mockClear();
    unmount();
    act(() => vi.advanceTimersByTime(1000));
    expect(compute).not.toHaveBeenCalled();
  });
});
