import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDebouncedTableFlusher } from "./debounced-flusher";

describe("createDebouncedTableFlusher", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("coalesces a burst of events for the same table into a single flush", () => {
    const onFlush = vi.fn();
    const flusher = createDebouncedTableFlusher<"employees">(150, onFlush);

    flusher.markChanged("employees");
    flusher.markChanged("employees");
    flusher.markChanged("employees");

    expect(onFlush).not.toHaveBeenCalled();
    vi.advanceTimersByTime(150);

    expect(onFlush).toHaveBeenCalledTimes(1);
    expect(onFlush).toHaveBeenCalledWith(["employees"]);
  });

  it("dedupes multiple distinct tables changed within one window into one flush call", () => {
    const onFlush = vi.fn();
    const flusher = createDebouncedTableFlusher<"employees" | "jobs">(150, onFlush);

    flusher.markChanged("employees");
    flusher.markChanged("jobs");
    vi.advanceTimersByTime(150);

    expect(onFlush).toHaveBeenCalledTimes(1);
    expect(onFlush).toHaveBeenCalledWith(["employees", "jobs"]);
  });

  it("starts a fresh window after a flush", () => {
    const onFlush = vi.fn();
    const flusher = createDebouncedTableFlusher<"employees">(150, onFlush);

    flusher.markChanged("employees");
    vi.advanceTimersByTime(150);
    flusher.markChanged("employees");
    vi.advanceTimersByTime(150);

    expect(onFlush).toHaveBeenCalledTimes(2);
  });

  it("dispose cancels a pending flush", () => {
    const onFlush = vi.fn();
    const flusher = createDebouncedTableFlusher<"employees">(150, onFlush);

    flusher.markChanged("employees");
    flusher.dispose();
    vi.advanceTimersByTime(150);

    expect(onFlush).not.toHaveBeenCalled();
  });

  it("ignores changes that arrive after dispose", () => {
    const onFlush = vi.fn();
    const flusher = createDebouncedTableFlusher<"employees">(150, onFlush);

    flusher.dispose();
    flusher.markChanged("employees");
    vi.advanceTimersByTime(1_000);

    expect(onFlush).not.toHaveBeenCalled();
  });

  describe("trailing, with a maximum wait (F-150)", () => {
    it("pushes the flush back while events keep coming", () => {
      const onFlush = vi.fn();
      const flusher = createDebouncedTableFlusher<"schedule_cells">(150, onFlush, {
        maxWaitMs: 1500,
      });

      for (let i = 0; i < 5; i += 1) {
        flusher.markChanged("schedule_cells");
        vi.advanceTimersByTime(100);
      }
      expect(onFlush).not.toHaveBeenCalled();

      vi.advanceTimersByTime(150);
      expect(onFlush).toHaveBeenCalledTimes(1);
    });

    it("flushes at least once per maximum wait during a long burst", () => {
      const onFlush = vi.fn();
      const flusher = createDebouncedTableFlusher<"schedule_cells">(150, onFlush, {
        maxWaitMs: 1500,
      });

      for (let elapsed = 0; elapsed < 3000; elapsed += 100) {
        flusher.markChanged("schedule_cells");
        vi.advanceTimersByTime(100);
      }

      expect(onFlush).toHaveBeenCalledTimes(2);
    });

    it("arms nothing after it is disposed", () => {
      const onFlush = vi.fn();
      const flusher = createDebouncedTableFlusher<"schedule_cells">(150, onFlush, {
        maxWaitMs: 1500,
      });

      flusher.markChanged("schedule_cells");
      flusher.dispose();
      flusher.markChanged("schedule_cells");
      vi.advanceTimersByTime(2000);

      expect(onFlush).not.toHaveBeenCalled();
    });
  });

  it.each([{ maxWaitMs: undefined }, { maxWaitMs: 1500 }])(
    "holds a burst back by the extra delay one of its tables asks for (%o)",
    ({ maxWaitMs }) => {
      const onFlush = vi.fn();
      const flusher = createDebouncedTableFlusher<"schedule_cells" | "publish_history">(
        150,
        onFlush,
        { maxWaitMs, extraDelayMs: (table) => (table === "publish_history" ? 1_000 : 0) },
      );

      flusher.markChanged("schedule_cells");
      flusher.markChanged("publish_history");
      flusher.markChanged("schedule_cells");
      vi.advanceTimersByTime(1_100);
      expect(onFlush).not.toHaveBeenCalled();
      vi.advanceTimersByTime(100);
      expect(onFlush).toHaveBeenCalledExactlyOnceWith(["schedule_cells", "publish_history"]);

      flusher.markChanged("schedule_cells");
      vi.advanceTimersByTime(150);
      expect(onFlush).toHaveBeenCalledTimes(2);
    },
  );
});
