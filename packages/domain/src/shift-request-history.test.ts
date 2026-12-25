import { describe, expect, it } from "vitest";
import {
  describeFinishedShiftRequest,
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

  it("tells an approval that came with the ask as one step", () => {
    expect(
      describeShiftRequestHistory(
        { ...SWAP, targetEmpId: null, targetName: null },
        [
          step("asked", "2026-12-07T05:54:00Z", "requester"),
          step("approved", "2026-12-07T05:54:01Z", "requester"),
        ],
        "emp-barbara",
        TZ,
      ),
    ).toEqual([
      { title: "Automatically approved", when: "Sun, Dec 6, 9:54 PM", changedShifts: true },
    ]);
  });

  it("keeps the ask when the asker approves only once their teammate has accepted", () => {
    const titles = describeShiftRequestHistory(
      SWAP,
      [
        step("asked", "2026-12-14T17:12:00Z", "requester"),
        step("accepted", "2026-12-14T19:30:00Z", "target"),
        step("approved", "2026-12-14T19:30:01Z", "requester"),
      ],
      null,
      TZ,
    ).map((each) => each.title);
    expect(titles).toEqual([
      "Barbara Trent asked",
      "Timothy Walsh accepted",
      "Automatically approved",
    ]);
  });

  it("names whose claim was declined, and who claimed it after", () => {
    const steps = (viewer: string | null) =>
      describeShiftRequestHistory(
        SWAP,
        [
          step("asked", "2026-12-14T17:12:00Z", "requester"),
          {
            ...step("accepted", "2026-12-14T18:00:00Z", "target"),
            teammate: { empId: "emp-ana", name: "Ana Diaz" },
          },
          {
            ...step("claim_declined", "2026-12-14T19:00:00Z", "manager", "Maria Lopez"),
            teammate: { empId: "emp-ana", name: "Ana Diaz" },
          },
          {
            ...step("accepted", "2026-12-14T20:00:00Z", "target"),
            teammate: { empId: "emp-timothy", name: "Timothy Walsh" },
          },
        ],
        viewer,
        TZ,
      ).map((each) => each.title);
    expect(steps(null)).toEqual([
      "Barbara Trent asked",
      "Ana Diaz accepted",
      "Ana Diaz's claim declined by Maria Lopez",
      "Timothy Walsh accepted",
    ]);
    expect(steps("emp-ana").slice(1, 3)).toEqual([
      "You accepted",
      "Your claim declined by Maria Lopez",
    ]);
  });

  it("says who took back their yes, whoever holds the shift now", () => {
    const event: ShiftRequestEventInput = {
      ...step("withdrawn", "2026-12-14T19:00:00Z", "target"),
      teammate: { empId: "emp-ana", name: "Ana Diaz" },
    };
    const title = (viewer: string | null) =>
      describeShiftRequestHistory(SWAP, [event], viewer, TZ).map((each) => each.title);
    expect(title(null)).toEqual(["Ana Diaz backed out"]);
    expect(title("emp-ana")).toEqual(["You backed out"]);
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

  it("reads an approval within seconds of the ask as one that came with it", () => {
    expect(
      shiftRequestEventsFromRequest({
        ...base,
        status: "approved",
        resolvedAt: "2026-12-14T17:12:01Z",
        adminUserId: "user-nic",
        adminName: "Nic Kosmas",
      })[1],
    ).toEqual({ kind: "approved", at: "2026-12-14T17:12:01Z", by: "requester", name: null });
  });

  it("reads the note the database leaves on an automatic approval, however late it was stamped", () => {
    expect(
      shiftRequestEventsFromRequest({
        ...base,
        status: "approved",
        resolvedAt: "2026-12-14T18:30:00Z",
        adminUserId: "user-nic",
        adminName: "Nic Kosmas",
        adminNote: "Auto-approved: Nic Kosmas can approve shift requests",
      })[1],
    ).toMatchObject({ kind: "approved", by: "requester" });
  });

  it("dates an expiry when it lapsed, even where the server gave no answered time", () => {
    const lapsed = (request: {
      resolvedAt: string | null;
      updatedAt?: string;
      expiresAt: string;
    }) => shiftRequestEventsFromRequest({ ...base, status: "expired", ...request })[1]?.at;
    expect(
      lapsed({ resolvedAt: null, updatedAt: base.createdAt, expiresAt: "2026-12-16T15:00:00Z" }),
    ).toBe("2026-12-16T15:00:00Z");
    expect(lapsed({ resolvedAt: "2026-12-16T15:40:00Z", expiresAt: "2026-12-16T15:00:00Z" })).toBe(
      "2026-12-16T15:00:00Z",
    );
    expect(lapsed({ resolvedAt: "2026-12-15T09:00:00Z", expiresAt: "2026-12-16T15:00:00Z" })).toBe(
      "2026-12-15T09:00:00Z",
    );
  });

  it("says only that a waiting request was asked", () => {
    expect(
      shiftRequestEventsFromRequest({ ...base, status: "pending_approval" }).map((e) => e.kind),
    ).toEqual(["asked"]);
  });
});

describe("describeFinishedShiftRequest", () => {
  const PICKUP = {
    requesterEmpId: "emp-nico",
    requesterName: "Nico Kosmas",
    targetEmpId: null,
    targetName: null,
  };

  it("tells an automatic approval once, as its reason, with no time", () => {
    const story = describeFinishedShiftRequest(
      { ...PICKUP, adminNote: "Auto-approved: Nico Kosmas can approve shift requests" },
      [
        step("asked", "2026-12-15T09:01:00Z", "requester"),
        step("approved", "2026-12-15T09:01:00Z", "requester"),
      ],
      "emp-nico",
      TZ,
    );
    expect(story).toEqual({
      steps: [],
      reason: "Approved automatically because you can approve requests.",
    });
  });

  it("names the approver to anyone else", () => {
    const story = describeFinishedShiftRequest(
      { ...PICKUP, adminNote: "Auto-approved: Nico Kosmas can approve shift requests" },
      [
        step("asked", "2026-12-15T09:01:00Z", "requester"),
        step("approved", "2026-12-15T09:01:00Z", "requester"),
      ],
      "emp-maria",
      TZ,
    );
    expect(story.reason).toBe("Approved automatically because Nico Kosmas can approve requests.");
  });

  it("falls back to the lone step when no reason was recorded", () => {
    const story = describeFinishedShiftRequest(
      PICKUP,
      [
        step("asked", "2026-12-15T09:01:00Z", "requester"),
        step("approved", "2026-12-15T09:01:02Z", "requester"),
      ],
      "emp-nico",
      TZ,
    );
    expect(story).toEqual({ steps: [], reason: "Automatically approved." });
  });

  it("keeps every step of a longer story, and a recorded reason beside them", () => {
    const story = describeFinishedShiftRequest(
      { ...SWAP, adminNote: "Auto-cancelled: shift was called off" },
      [
        step("asked", "2026-12-14T17:12:00Z", "requester"),
        step("canceled", "2026-12-14T19:30:00Z", null),
      ],
      null,
      TZ,
    );
    expect(story.steps.map((s) => s.title)).toEqual(["Barbara Trent asked", "Canceled"]);
    expect(story.reason).toBe("Canceled automatically: the shift was called off.");
  });

  it("has no reason for a manager's own decision", () => {
    const story = describeFinishedShiftRequest(
      { ...SWAP, adminNote: "Fine by me." },
      [
        step("asked", "2026-12-14T17:12:00Z", "requester"),
        step("approved", "2026-12-15T14:40:00Z", "manager", "Maria Lopez"),
      ],
      null,
      TZ,
    );
    expect(story.steps).toHaveLength(2);
    expect(story.reason).toBeNull();
  });
});
