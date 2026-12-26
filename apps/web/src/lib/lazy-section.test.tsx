import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { lazySection } from "./lazy-section";

const Section = ({ name }: { name: string }) => <p>{name}</p>;
const Placeholder = () => <p>Loading</p>;
const after = (ms: number) =>
  vi.fn(
    () =>
      new Promise<{ default: typeof Section }>((resolve) =>
        setTimeout(() => resolve({ default: Section }), ms),
      ),
  );
const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

describe("lazySection", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("never shows the placeholder when the code arrives quickly", async () => {
    const Lazy = lazySection(after(50), Placeholder);
    render(<Lazy name="Jobs" />);
    expect(screen.queryByText("Loading")).toBeNull();
    await advance(60);
    expect(screen.getByText("Jobs")).toBeInTheDocument();
  });

  it("shows the placeholder when the code is slow, then the section", async () => {
    const Lazy = lazySection(after(1_000), Placeholder);
    render(<Lazy name="Jobs" />);
    await advance(200);
    expect(screen.getByText("Loading")).toBeInTheDocument();
    await advance(1_000);
    expect(screen.queryByText("Loading")).toBeNull();
    expect(screen.getByText("Jobs")).toBeInTheDocument();
  });

  it("renders at once the next time, without loading again", async () => {
    const load = after(50);
    const Lazy = lazySection(load, Placeholder);
    const first = render(<Lazy name="Jobs" />);
    await advance(60);
    first.unmount();
    render(<Lazy name="Shifts" />);
    expect(screen.getByText("Shifts")).toBeInTheDocument();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("hands a failed load to the error boundary", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const Lazy = lazySection<{ name: string }>(
      () => Promise.reject(new Error("offline")),
      Placeholder,
    );
    render(<Lazy name="Jobs" />);
    await expect(advance(0)).rejects.toThrow("offline");
  });
});
