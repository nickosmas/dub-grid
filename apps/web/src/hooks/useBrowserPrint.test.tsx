import { useState } from "react";
import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isPrintViewLoaded, preloadPrintView } from "@/components/PrintScheduleViewLazy";
import { useBrowserPrint } from "./useBrowserPrint";

vi.mock("@/components/PrintScheduleViewLazy", () => ({
  isPrintViewLoaded: vi.fn(() => true),
  preloadPrintView: vi.fn(() => Promise.resolve()),
}));

function Page({ enabled = true }: { enabled?: boolean }) {
  const [drawn, setDrawn] = useState(false);
  useBrowserPrint(enabled, () => setDrawn(true));
  return drawn ? <p>Schedule pages</p> : null;
}

const beforePrint = () => window.dispatchEvent(new Event("beforeprint"));

describe("useBrowserPrint", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it("has the pages on screen before the browser takes its picture", () => {
    render(<Page />);
    let drawnInTime = false;
    act(() => {
      beforePrint();
      drawnInTime = screen.queryByText("Schedule pages") !== null;
    });
    expect(drawnInTime).toBe(true);
  });

  it("leaves the page alone when there is nothing to print or the pages aren't fetched", () => {
    const { rerender } = render(<Page enabled={false} />);
    act(() => void beforePrint());
    vi.mocked(isPrintViewLoaded).mockReturnValueOnce(false);
    rerender(<Page />);
    act(() => void beforePrint());
    expect(screen.queryByText("Schedule pages")).toBeNull();
  });

  it("fetches the pages ahead of time", () => {
    render(<Page />);
    expect(preloadPrintView).not.toHaveBeenCalled();
    act(() => void vi.runAllTimers());
    expect(preloadPrintView).toHaveBeenCalledOnce();
  });
});
