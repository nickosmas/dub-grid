import { describe, expect, it, vi } from "vitest";
import { createRefreshQueue, REFRESH_EVERYTHING, scheduleRefreshFor } from "./live-refresh";

describe("scheduleRefreshFor", () => {
  it("reads only the grid again for a draft edit", () => {
    expect(scheduleRefreshFor(["schedule_cells", "schedule_cell_snapshots"], false)).toEqual({
      grid: true,
      publication: false,
      corrections: false,
    });
  });

  it("reads the publish history again for a publish or an approval", () => {
    expect(scheduleRefreshFor(["schedule_cells", "publish_history"], true)).toEqual(
      REFRESH_EVERYTHING,
    );
  });

  it("reads corrections again when a published day moves without a publish", () => {
    expect(scheduleRefreshFor(["schedule_cell_snapshots"], true)).toEqual({
      grid: true,
      publication: false,
      corrections: true,
    });
  });
});

describe("createRefreshQueue", () => {
  it("runs one at a time and merges what arrives meanwhile into one more run", async () => {
    const finish: (() => void)[] = [];
    const run = vi.fn(() => new Promise<void>((resolve) => finish.push(resolve)));
    const refresh = createRefreshQueue(run);

    refresh({ grid: true, publication: false, corrections: false });
    refresh({ grid: true, publication: true, corrections: false });
    refresh({ grid: false, publication: false, corrections: true });
    expect(run).toHaveBeenCalledOnce();

    finish[0]();
    await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(2));
    expect(run).toHaveBeenLastCalledWith(REFRESH_EVERYTHING);

    finish[1]();
    await Promise.resolve();
    expect(run).toHaveBeenCalledTimes(2);
  });
});
