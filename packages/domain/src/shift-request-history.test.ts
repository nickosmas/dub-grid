import { describe, expect, it } from "vitest";
import {
  describeShiftRequestHistory,
  shiftRequestEventsFromRequest,
  type ShiftRequestEventInput,
} from "./shift-request-history";

const SWAP = {
  requesterEmpId: "emp-barbara",
  requesterName: "Barbara Trent",
  targetEmpId: "emp-timothy",
  targetName: "Timothy Walsh",
};
const TZ = "America/Los_Angeles";

function step(
  kind: ShiftRequestEventInput["kind"],
  at: string,
  by: ShiftRequestEventInput["by"],
  name: string | null = null,
): ShiftRequestEventInput {
  return { kind, at, by, name };
}

describe("describeShiftRequestHistory", () => {
  it("tells a swap's steps oldest first, where the organization is", () => {
    const steps = describeShiftRequestHistory(
      SWAP,
      [
        step("approved", "2026-12-15T14:40:00Z", "manager", "Maria Lopez"),
        step("asked", "2026-12-14T17:12:00Z", "requester"),
        step("accepted", "2026-12-14T19:30:00Z", "target"),
      ],
      null,
      TZ,
    );
    expect(steps).toEqual([
      { title: "Barbara Trent asked", when: "Mon, Dec 14, 9:12 AM", changedShifts: false },
      { title: "Timothy Walsh accepted", when: "Mon, Dec 14, 11:30 AM", changedShifts: false },
      { title: "Approved by Maria Lopez", when: "Tue, Dec 15, 6:40 AM", changedShifts: true },
    ]);
  });

  it("calls the reader you, on either side and as the manager", () => {
    const titles = describeShiftRequestHistory(
      SWAP,
      [
        step("asked", "2026-12-14T17:12:00Z", "requester"),
        step("declined", "2026-12-14T18:00:00Z", "target"),
      ],
      "emp-timothy",
      TZ,
    ).map((each) => each.title);
    expect(titles).toEqual(["Barbara Trent asked", "You declined"]);

    expect(
      describeShiftRequestHistory(
        SWAP,
        [step("rejected", "2026-12-15T14:40:00Z", "manager", "you")],
        null,
        TZ,
      )[0].title,
    ).toBe("Declined by you");
  });

  it("leaves out a manager the reader may not see, and nobody for an expiry", () => {
    const titles = describeShiftRequestHistory(
      SWAP,
      [
        step("asked", "2026-09-21T23:05:00Z", "manager"),
        step("approved", "2026-09-22T14:00:00Z", "manager"),
        step("expired", "2026-09-24T14:00:00Z", null),
      ],
      "emp-barbara",
      TZ,
    ).map((each) => each.title);
    expect(titles).toEqual(["A manager opened it", "Approved", "Expired"]);
  });

  it("names who canceled by their part in it", () => {
    const titles = describeShiftRequestHistory(
      SWAP,
      [
        step("canceled", "2026-12-14T17:12:00Z", "requester"),
        step("canceled", "2026-12-14T17:13:00Z", "manager", "Maria Lopez"),
        step("canceled", "2026-12-14T17:14:00Z", null),
      ],
      "emp-barbara",
      TZ,
    ).map((each) => each.title);
    expect(titles).toEqual(["You canceled", "Canceled by Maria Lopez", "Canceled"]);
  });
});

describe("shiftRequestEventsFromRequest", () => {
  const base = {
    createdAt: "2026-12-14T17:12:00Z",
    resolvedAt: "2026-12-15T14:40:00Z",
    updatedAt: "2026-12-15T14:40:00Z",
    adminUserId: null,
    targetEmpId: null,
  };

  it("tells who decided, when the request says so", () => {
    expect(
      shiftRequestEventsFromRequest({
        ...base,
        status: "approved",
        adminUserId: "user-maria",
        adminName: "Maria Lopez",
      }),
    ).toEqual([
      { kind: "asked", at: base.createdAt, by: "requester", name: null },
      { kind: "approved", at: base.resolvedAt, by: "manager", name: "Maria Lopez" },
    ]);
  });

  it("reads a no with no manager on a teammate's request as the teammate's", () => {
    expect(
      shiftRequestEventsFromRequest({ ...base, status: "rejected", targetEmpId: "emp-timothy" })[1],
    ).toMatchObject({ kind: "declined", by: "target" });
  });

  it("says only that a waiting request was asked", () => {
    expect(
      shiftRequestEventsFromRequest({ ...base, status: "pending_approval" }).map((e) => e.kind),
    ).toEqual(["asked"]);
  });
});
