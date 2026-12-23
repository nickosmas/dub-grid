import { act, renderHook } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CalmMarksContext, createCalmMarks, useCalmPageMoved } from "./foot";

describe("useCalmPageMoved", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function render() {
    const marks = createCalmMarks();
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(CalmMarksContext.Provider, { value: marks }, children);
    const { result } = renderHook(() => useCalmPageMoved(), { wrapper });
    return { marks, onMove: result.current };
  }

  it("counts a move only once the page has held still", () => {
    const { marks, onMove } = render();
    act(() => {
      onMove();
      vi.advanceTimersByTime(60);
      onMove();
      vi.advanceTimersByTime(60);
    });
    expect(marks.moved.get()).toBeNull();
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(marks.moved.get()).toBe(1);
  });

  it("counts each time the page comes to rest somewhere new", () => {
    const { marks, onMove } = render();
    act(() => {
      onMove();
      vi.advanceTimersByTime(200);
      onMove();
      vi.advanceTimersByTime(200);
    });
    expect(marks.moved.get()).toBe(2);
  });
});
