import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const captureException = vi.fn();
const addBreadcrumb = vi.fn();
vi.mock("@/lib/sentry", () => ({
  captureException: (...args: unknown[]) => captureException(...args),
  addBreadcrumb: (...args: unknown[]) => addBreadcrumb(...args),
}));

import {
  STUCK_AFTER_ERRORS,
  isTransientRealtimeError,
  reportRealtimeError,
} from "./realtime-error-reporting";

describe("isTransientRealtimeError", () => {
  it("treats a dropped socket as transient", () => {
    expect(isTransientRealtimeError(new Error("socket closed: 1006"))).toBe(true);
    expect(isTransientRealtimeError(new Error("socket closed: 1000 (bye)"))).toBe(true);
    expect(isTransientRealtimeError(new Error("channel error: transport failure"))).toBe(true);
    expect(isTransientRealtimeError(new Error("channel error: connection lost"))).toBe(true);
    expect(isTransientRealtimeError(new Error("realtime channel error"))).toBe(true);
  });

  it("does not treat a refused join as transient", () => {
    const refused = new Error(
      "Unauthorized: You do not have permissions to read from this Channel topic: org:1",
    );
    expect(isTransientRealtimeError(refused)).toBe(false);
  });
});

describe("reportRealtimeError", () => {
  beforeEach(() => {
    captureException.mockClear();
    addBreadcrumb.mockClear();
  });
  afterEach(() => vi.restoreAllMocks());

  it("reports a refused join at once", () => {
    const error = new Error(
      "Unauthorized: You do not have permissions to read from this Channel topic: org:1",
    );
    reportRealtimeError(error, 1, "org");
    expect(captureException).toHaveBeenCalledWith(error, {
      extra: { source: "org", consecutiveErrorCount: 1 },
    });
  });

  it("leaves only a breadcrumb for a drop the client is still reconnecting from", () => {
    for (let count = 1; count < STUCK_AFTER_ERRORS; count += 1) {
      reportRealtimeError(new Error("socket closed: 1006"), count, "org");
    }
    expect(captureException).not.toHaveBeenCalled();
    expect(addBreadcrumb).toHaveBeenCalledTimes(STUCK_AFTER_ERRORS - 1);
  });

  it("reports once when reconnecting keeps failing, then every tenth error after", () => {
    for (let count = 1; count <= STUCK_AFTER_ERRORS + 10; count += 1) {
      reportRealtimeError(new Error("channel error: transport failure"), count, "account");
    }
    expect(captureException).toHaveBeenCalledTimes(2);
    const [reported] = captureException.mock.calls[0];
    expect((reported as Error).message).toBe(
      "realtime not reconnecting: channel error: transport failure",
    );
  });

  it("does not report a stuck connection while the browser is offline", () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    reportRealtimeError(new Error("socket closed: 1006"), STUCK_AFTER_ERRORS, "org");
    expect(captureException).not.toHaveBeenCalled();
  });

  it("does not report a stuck connection while the tab is hidden", () => {
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    reportRealtimeError(new Error("socket closed: 1006"), STUCK_AFTER_ERRORS, "org");
    expect(captureException).not.toHaveBeenCalled();
  });
});
