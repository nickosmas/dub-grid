import { describe, expect, it, vi } from "vitest";
import {
  announceShiftRequestSent,
  describeWaitingRequest,
  sentRequestFromAction,
  subscribeShiftRequestSent,
} from "./request-sent-signal";

describe("request-sent signal", () => {
  it("reaches every listener until it unsubscribes", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeShiftRequestSent(listener);
    const request = { kind: "calloff", date: "2026-12-13", targeted: false } as const;

    announceShiftRequestSent(request);
    unsubscribe();
    announceShiftRequestSent(request);

    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith(request);
  });
});

describe("sentRequestFromAction", () => {
  it("reads a claim on an open shift or a teammate's shift", () => {
    expect(
      sentRequestFromAction(
        { action: "volunteer_open_shift", shiftDate: "2026-12-13" },
        { autoApproved: false },
        null,
      ),
    ).toEqual({ kind: "claim", date: "2026-12-13", targeted: false });
    expect(sentRequestFromAction({ action: "claim" }, {}, "2026-12-14")).toEqual({
      kind: "claim",
      date: "2026-12-14",
      targeted: false,
    });
  });

  // Approved on the spot, nothing waits, so there is nothing to hear back about.
  it("skips a claim approved at once, and any answer or cancel", () => {
    expect(sentRequestFromAction({ action: "claim" }, { autoApproved: true }, "2026-12-14")).toBe(
      null,
    );
    expect(sentRequestFromAction({ action: "respond" }, {}, null)).toBe(null);
    expect(sentRequestFromAction({ action: "cancel" }, {}, null)).toBe(null);
  });
});

describe("describeWaitingRequest", () => {
  it("names the request, its day and who answers it", () => {
    expect(describeWaitingRequest({ kind: "claim", date: "2026-12-13", targeted: false })).toBe(
      "Your claim on Sun, Dec 13 is waiting for a manager. Turn on notifications to hear back the moment they decide.",
    );
    expect(describeWaitingRequest({ kind: "swap", date: "2026-12-13", targeted: true })).toBe(
      "Your swap on Sun, Dec 13 is waiting for your teammate. Turn on notifications to hear back the moment they decide.",
    );
    expect(describeWaitingRequest({ kind: "pickup", date: null, targeted: false })).toBe(
      "Your shift is posted for pickup. Turn on notifications to hear back the moment it's covered.",
    );
  });
});
