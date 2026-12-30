import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { formatClientErrorMessage } from "@/lib/client-facing";
import { deleteShift, fetchCorrections, publishSchedule } from "./api";
import { ScheduleSaveTimeoutError, saveFailedMessage } from "./save-timeout";

const timeouts: number[] = [];

describe("schedule save timeouts", () => {
  beforeEach(() => {
    timeouts.length = 0;
    vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
      timeouts.push(ms);
      return AbortSignal.abort(new DOMException("timed out", "TimeoutError"));
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_input: unknown, init?: RequestInit) => {
        init?.signal?.throwIfAborted();
        return Response.json({ corrections: [] });
      }),
    );
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("says a stalled save may not have landed, never that it failed", async () => {
    const error = await deleteShift("emp-1", "2026-12-28", "org-1").catch((cause) => cause);
    expect(error).toBeInstanceOf(ScheduleSaveTimeoutError);
    expect(saveFailedMessage(error, "Couldn't save.")).toMatch(/may not have saved/);
    expect(formatClientErrorMessage(error, "Couldn't save.")).toMatch(/may not have saved/);
    expect(saveFailedMessage(new Error("refused"), "Couldn't save.")).toBe("Couldn't save.");
  });

  it("says the same when the answer stalls partway through", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        const stalled = new ReadableStream({
          start: (body) => body.error(new DOMException("timed out", "TimeoutError")),
        });
        return new Response(stalled, { headers: { "content-type": "application/json" } });
      }),
    );
    await expect(deleteShift("emp-1", "2026-12-28", "org-1")).rejects.toBeInstanceOf(
      ScheduleSaveTimeoutError,
    );
  });

  it("gives publishing longer than the server's own minute, and leaves reads alone", async () => {
    await expect(
      publishSchedule("org-1", new Date(2026, 11, 27), new Date(2026, 11, 28), "reviewed"),
    ).rejects.toBeInstanceOf(ScheduleSaveTimeoutError);
    expect(timeouts[0]).toBeGreaterThan(60_000);

    await expect(fetchCorrections("org-1", "2026-12-27", "2026-12-28")).resolves.toEqual([]);
    expect(timeouts).toHaveLength(1);
  });
});
