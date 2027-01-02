import { describe, expect, it } from "vitest";
import { describeAction, type ActivityViewer } from "@/lib/activity-log-utils";
import { AuditDetails } from "@/lib/audit/details";
import { AUDIT_ACTIONS } from "@/lib/audit/registry";
import type { FullAuditLogEntry } from "@/types";

type Entry = Partial<FullAuditLogEntry> & { action: string };

const nico = {
  targetLabel: "Nico Kosmas",
  targetUserId: "user-nico",
  createdAt: "2026-12-04T17:43:00Z",
};
const onPage: ActivityViewer = { subjectIsPage: true };
const asNico: ActivityViewer = { viewerId: "user-nico" };

function both(entry: Entry): [string, string] {
  return [describeAction({ ...nico, ...entry }), describeAction({ ...nico, ...entry }, onPage)];
}

const side = (...kinds: string[]) => ({ items: kinds.map((kind) => ({ kind })) });
const change = (before: string[], after: string[]) =>
  ({
    kind: "single",
    date: "2026-12-07",
    before: side(...before),
    after: side(...after),
    barScale: null,
  }) as unknown as FullAuditLogEntry["shiftChange"];
const cell = (resourceId: string) => ({ resourceType: "shift", resourceId });

describe("schedule headlines say what happened to the day", () => {
  it("reads a delete followed by a fill as what the day became, not the action name", () => {
    expect(
      both({
        action: "shift.updated",
        ...cell("emp:2026-12-07"),
        details: { before: null },
        shiftChange: change([], ["shift"]),
      }),
    ).toEqual(["Added Nico Kosmas's shift on Dec 7", "Added a shift on Dec 7"]);
    expect(
      both({
        action: "shift.updated",
        ...cell("emp:2026-12-07"),
        details: {},
        shiftChange: change(["shift"], ["shift"]),
      }),
    ).toEqual(["Changed Nico Kosmas's shift on Dec 7", "Changed the shift on Dec 7"]);
  });

  it("names a removed two-shift day as shifts", () => {
    expect(
      both({
        action: "shift.deleted",
        ...cell("emp:2026-12-10"),
        details: {},
        shiftChange: change(["shift", "shift"], []),
      }),
    ).toEqual(["Removed Nico Kosmas's shifts on Dec 10", "Removed shifts on Dec 10"]);
  });

  it("falls back to the stored cell for a row saved before Before was kept", () => {
    expect(
      both({
        action: "shift.created",
        ...cell("emp:2026-12-11"),
        details: { input: { kind: "absence" } },
      }),
    ).toEqual(["Added Nico Kosmas's absence on Dec 11", "Added an absence on Dec 11"]);
  });

  it("keeps the year only for a day outside the year the row was written", () => {
    expect(
      describeAction({
        ...nico,
        action: "shift.deleted",
        ...cell("emp:2027-01-02"),
        details: {},
        shiftChange: change(["shift"], []),
      }),
    ).toBe("Removed Nico Kosmas's shift on Jan 2, 2027");
  });

  it("reads a move from where it was to where it went", () => {
    expect(
      both({
        action: "shift.moved",
        ...cell("emp:2026-12-10"),
        details: {
          before: { kind: "worked", segments: [{}] },
          targetDate: "2026-12-08",
          dragMode: "move",
        },
      }),
    ).toEqual([
      "Moved Nico Kosmas's shift from Dec 10 to Dec 8",
      "Moved the shift from Dec 10 to Dec 8",
    ]);
  });

  it("says which days a previous schedule was imported into", () => {
    expect(
      describeAction({
        action: "schedule.imported",
        details: {
          sourceStartDate: "2026-12-06",
          sourceEndDate: "2026-12-12",
          startDate: "2026-12-13",
          endDate: "2026-12-19",
          importedCount: 12,
        },
      }),
    ).toMatch(/^Imported the previous schedule into Dec 13/);
  });

  it("says draft changes were discarded for the period, never 'their own'", () => {
    expect(
      describeAction({
        action: "schedule.drafts_discarded",
        details: { scope: "mine", startDate: "2026-12-06", endDate: "2026-12-12" },
      }),
    ).toMatch(/^Discarded draft changes for Dec 6/);
  });
});

describe("schedule note headlines name the note and its shift", () => {
  const note = {
    action: "schedule_note.upserted",
    resourceType: "schedule_note",
    resourceId: "emp_2026-12-07",
    details: { status: "draft" },
    noteLabel: { note: "Reading", shift: "Day Shift" },
  };
  it("adds a note to a named shift", () => {
    expect(both(note)).toEqual([
      "Added a Reading note to Nico Kosmas's Day Shift on Dec 7",
      "Added a Reading note to the Day Shift on Dec 7",
    ]);
  });
  it("removes a named note", () => {
    expect(
      both({
        ...note,
        action: "schedule_note.deleted",
        noteLabel: { note: "Fall risk", shift: null },
      }),
    ).toEqual([
      "Removed Nico Kosmas's Fall risk note on Dec 7",
      "Removed the Fall risk note on Dec 7",
    ]);
  });
});

describe("people headlines leave the page's own person unnamed", () => {
  it.each([
    ["employee.created", {}, "Added Nico Kosmas", "Added to the team"],
    ["employee.updated", {}, "Updated Nico Kosmas's details", "Updated details"],
    [
      "employee.deactivated",
      { awayUntil: "2026-12-28", note: "Family" },
      "Marked Nico Kosmas away until Dec 28, 2026",
      "Marked away until Dec 28, 2026",
    ],
    [
      "employee.last_day_set",
      { lastDay: "2026-12-31" },
      "Set Nico Kosmas's last day to Dec 31, 2026",
      "Set last day to Dec 31, 2026",
    ],
    [
      "employee.activated",
      { awayUntil: "2026-12-28" },
      "Nico Kosmas came back from away on Dec 28, 2026",
      "Came back from away on Dec 28, 2026",
    ],
    [
      "employee.suspended",
      { note: "Under review" },
      "Suspended Nico Kosmas's access",
      "Suspended access",
    ],
    ["user.name_changed", {}, "Changed Nico Kosmas's account name", "Changed the account name"],
    ["user.mfa_reset", {}, "Reset Nico Kosmas's two-factor sign-in", "Reset two-factor sign-in"],
  ])("%s", (action, details, named, page) => {
    expect(both({ action, details })).toEqual([named, page]);
  });

  it("says you when the row is about the reader", () => {
    expect(describeAction({ ...nico, action: "employee.updated", details: {} }, asNico)).toBe(
      "Updated your details",
    );
    expect(
      describeAction(
        { ...nico, action: "employee.activated", details: { awayUntil: "2026-12-28" } },
        asNico,
      ),
    ).toBe("You came back from away on Dec 28, 2026");
  });
});

describe("impersonation headlines carry no raw values", () => {
  it("keeps the reason code and justification out of the sentence", () => {
    expect(
      describeAction({
        action: "impersonation.ended",
        orgName: "Calm Haven",
        details: { reason: "manual" },
      }),
    ).toBe("Stopped viewing Calm Haven as another person");
    expect(
      both({
        action: "impersonation.started",
        orgName: "Calm Haven",
        details: { justification: "Checking roles" },
      }),
    ).toEqual([
      "Started viewing Calm Haven as Nico Kosmas",
      "Started viewing Calm Haven as this person",
    ]);
  });
});

describe("access headlines", () => {
  it("names whose role changed, or says your, or drops the name on their page", () => {
    const entry = { action: "role.changed", details: { fromRole: "user", toRole: "admin" } };
    expect(both(entry)).toEqual(["Changed Nico Kosmas's role to Admin", "Changed role to Admin"]);
    expect(describeAction({ ...nico, ...entry }, asNico)).toBe("Changed your role to Admin");
  });

  it("still reads as a sentence on their own page, where their name is left out", () => {
    const permissions = { action: "permissions.updated", details: {} };
    expect(both(permissions)).toEqual([
      "Changed what Nico Kosmas can do",
      "Changed what they can do",
    ]);
    expect(describeAction({ ...nico, ...permissions }, asNico)).toBe("Changed what you can do");

    const assigned = { action: "role.assigned", details: { toRole: "admin" } };
    expect(both(assigned)).toEqual(["Gave Nico Kosmas the Admin role", "Gave them the Admin role"]);
    expect(describeAction({ ...nico, ...assigned }, asNico)).toBe("Gave you the Admin role");
  });
});

describe("request headlines name the request by who asked", () => {
  const request = (details: Record<string, unknown>, actorId: string | null = "user-maria") =>
    describeAction({
      action: "shift_request.created",
      resourceType: "shift_request",
      resourceId: "req-1",
      actorId,
      createdAt: "2026-12-14T17:00:00Z",
      details: {
        type: "swap",
        first_name: "Maria",
        last_name: "Garcia",
        target_name: "Owen Lee",
        shift_date: "2026-12-15",
        target_shift_date: "2026-12-17",
        ...details,
      },
    } as Entry);

  it("says what was asked, with its days", () => {
    expect(request({})).toBe("Asked to swap shifts with Owen Lee for Dec 15 and Dec 17");
    expect(request({ type: "calloff", target_name: null, target_shift_date: null })).toBe(
      "Asked to call off a shift for Dec 15",
    );
    expect(request({ type: "pickup", open_shift: true, target_shift_date: null })).toBe(
      "Asked to pick up an open shift for Dec 15",
    );
    expect(request({ type: "pickup", cover: true, target_shift_date: null })).toBe(
      "Asked Owen Lee to cover a shift for Dec 15",
    );
    expect(
      request({ type: "pickup", target_name: null, target_shift_date: null, status: "open" }),
    ).toBe("Offered a shift for pickup for Dec 15");
  });

  it("names the request in every answer, decision and ending", () => {
    const row = (action: string, details: Record<string, unknown>, actorId: string | null) =>
      describeAction({
        action,
        resourceType: "shift_request",
        resourceId: "req-1",
        actorId,
        createdAt: "2026-12-14T17:00:00Z",
        details: {
          type: "pickup",
          first_name: "Maria",
          last_name: "Garcia",
          shift_date: "2026-12-15",
          ...details,
        },
      } as Entry);

    expect(row("shift_request.claimed", {}, "user-owen")).toBe(
      "Claimed Maria Garcia's shift for Dec 15",
    );
    expect(row("shift_request.responded", { type: "swap", accept: true }, "user-owen")).toBe(
      "Accepted Maria Garcia's swap request for Dec 15",
    );
    expect(row("shift_request.responded", { type: "swap", accept: false }, "user-owen")).toBe(
      "Declined Maria Garcia's swap request for Dec 15",
    );
    expect(row("shift_request.resolved", { approved: true }, "user-sam")).toBe(
      "Approved Maria Garcia's pickup request for Dec 15",
    );
    expect(row("shift_request.resolved", { type: "calloff", approved: false }, "user-sam")).toBe(
      "Declined Maria Garcia's call-off request for Dec 15",
    );
    expect(
      row(
        "shift_request.resolved",
        { approved: false, claim: true, target_name: "Ana Diaz" },
        "user-sam",
      ),
    ).toBe("Declined Ana Diaz's claim on Maria Garcia's shift for Dec 15");
    expect(row("shift_request.resolved", { approved: true, automatic: true }, "user-maria")).toBe(
      "Maria Garcia's pickup request for Dec 15 was approved automatically",
    );
    expect(row("shift_request.canceled", {}, "user-maria")).toBe(
      "Canceled Maria Garcia's pickup request for Dec 15",
    );
    expect(
      row("shift_request.canceled", { reason: "Auto-cancelled: shift was called off" }, null),
    ).toBe("Maria Garcia's pickup request for Dec 15 was canceled automatically");
    expect(
      describeAction(
        {
          action: "shift_request.resolved",
          targetUserId: "user-nico",
          details: { type: "swap", approved: true, shift_date: "2026-12-15" },
          createdAt: "2026-12-14T17:00:00Z",
        } as Entry,
        asNico,
      ),
    ).toBe("Approved your swap request for Dec 15");
    expect(row("shift_request.expired", {}, null)).toBe(
      "Maria Garcia's pickup request for Dec 15 expired before it was decided",
    );
  });
});

describe("headlines never say more than what happened", () => {
  const headline = (action: string, details: Record<string, unknown>) =>
    describeAction({ action, details });

  it.each([
    [
      "security.auth.recovery",
      { outcome: "succeeded", reason: "accepted" },
      "Asked for a password reset",
    ],
    [
      "security.auth.recovery",
      { outcome: "succeeded", reason: "recovery_completed" },
      "Reset their password",
    ],
    ["coverage_requirements.saved", { count: 7 }, "Updated a coverage requirement"],
    ["coverage_requirements.saved", { count: 0 }, "Cleared a coverage requirement"],
    [
      "certifications.saved",
      { created: 0, updated: 0, archived: 0, deleted: 1 },
      "Updated certifications: 1 deleted",
    ],
    ["recurring_shift.upserted", { changed: 2, cleared: 2 }, "Removed 2 recurring shifts"],
    [
      "recurring_shift.upserted",
      { changed: 5, cleared: 1 },
      "Saved 4 recurring shifts and removed 1",
    ],
    ["recurring_shift.upserted", { changed: 1, cleared: 0 }, "Saved 1 recurring shift"],
    [
      "shift_series.updated",
      { input: { kind: "worked" }, fromDate: "2026-12-01" },
      "Changed shifts in a repeating series",
    ],
    [
      "shift_series.updated",
      { frequency: "weekly", shiftsRemoved: 3 },
      "Changed when a repeating shift repeats",
    ],
    [
      "billing.payment_method_updated",
      { stripe_event_type: "payment_method.detached" },
      "Removed a payment method",
    ],
    [
      "billing.payment_method_updated",
      { stripe_event_type: "payment_method.attached" },
      "Updated the payment method",
    ],
  ])("%s %j", (action, details, expected) => {
    expect(headline(action, details)).toBe(expected);
  });

  it("tells a note put back from a new one", () => {
    expect(headline("schedule_note.upserted", { status: "published" })).toMatch(/^Kept /);
    expect(headline("schedule_note.upserted", { status: "draft" })).toMatch(/^Added /);
  });

  it("lists how many people each day needs", () => {
    const rows = AUDIT_ACTIONS["coverage_requirements.saved"]!.details!(
      new AuditDetails({
        count: 2,
        requirements: [
          { dayOfWeek: null, minStaff: 5, maxStaff: null },
          { dayOfWeek: 1, minStaff: 1, maxStaff: 3 },
        ],
      }),
      {} as never,
    );
    expect(rows).toEqual([
      { label: "Every day", value: "5 people" },
      { label: "Every Monday", value: "1 to 3 people" },
    ]);
  });
});
