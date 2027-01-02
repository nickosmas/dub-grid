import { useState } from "react";
import { act, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useBrowserPrint } from "./useBrowserPrint";

function Page({ enabled = true }: { enabled?: boolean }) {
  const [drawn, setDrawn] = useState(false);
  useBrowserPrint(enabled, () => setDrawn(true));
  return drawn ? <p>Schedule pages</p> : null;
}

const beforePrint = () => window.dispatchEvent(new Event("beforeprint"));

describe("useBrowserPrint", () => {
  it("has the pages on screen before the browser takes its picture", () => {
    render(<Page />);
    let drawnInTime = false;
    act(() => {
      beforePrint();
      drawnInTime = screen.queryByText("Schedule pages") !== null;
    });
    expect(drawnInTime).toBe(true);
  });

  it("leaves the page alone when there is nothing to print", () => {
    render(<Page enabled={false} />);
    act(() => void beforePrint());
    expect(screen.queryByText("Schedule pages")).toBeNull();
  });
});
