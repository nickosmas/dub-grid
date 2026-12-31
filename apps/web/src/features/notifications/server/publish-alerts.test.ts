import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ShiftChangeResolvers } from "@dubgrid/schedule-core";

interface SentAlert {
  userId: string;
  title: string;
  message: string;
  metadata?: Record<string, unknown>;
  email?: { days?: { date: string }[] };
}
const sendNotificationsToMany =
  vi.fn<(orgId: string, type: string, items: SentAlert[]) => Promise<void>>();
const loggerError = vi.fn();

vi.mock("./sender", () => ({
  sendNotificationsToMany: (orgId: string, type: string, items: SentAlert[]) =>
    sendNotificationsToMany(orgId, type, items),
}));

function sent(): SentAlert[] {
  return sendNotificationsToMany.mock.calls.flatMap((call) => call[2]);
}
vi.mock("@/lib/logger", () => ({
  default: { error: (...args: unknown[]) => loggerError(...args) },
}));

const resolvers: ShiftChangeResolvers = {
  segment: (shiftId) =>
    shiftId === 1
      ? {
          shiftName: "Day Shift",
          jobName: "Registered Nurse",
          focusAreaId: 5,
          defaultStart: "07:00",
          defaultEnd: "15:00",
        }
      : {
          shiftName: "Night Shift",
          jobName: "Registered Nurse",
          focusAreaId: 5,
          defaultStart: "23:00",
          defaultEnd: "07:00",
        },
  absenceType: () => ({ name: "Sick" }),
  focusArea: () => "Skilled Nursing",
};

import { notifyPublishedShiftChanges } from "./publish-alerts";

const ORG = "org-1";
const PUBLISHER = "user-publisher";

const worked = (shiftId: number) => ({
  kind: "worked",
  segments: [{ shiftId, jobId: 7, position: 0 }],
  absenceTypeId: null,
  customStartTime: null,
  customEndTime: null,
  seriesId: null,
  fromRecurring: false,
});

function changeRow(empId: string, date: string, from: unknown, to: unknown) {
  return {
    emp_id: empId,
    date,
    kind: from ? (to ? "modified" : "deleted") : "new",
    from_state: from,
    to_state: to,
  };
}

/** Answers as PostgREST does: at most 1,000 rows, and no URL naming over 200 ids. */
function fakeClient(tables: Record<string, unknown>) {
  return {
    from(table: string) {
      let rows = tables[table] ?? [];
      let error: { message: string } | null = null;
      const result = () => ({
        data: error ? null : Array.isArray(rows) ? rows.slice(0, 1_000) : rows,
        error,
      });
      const builder: Record<string, unknown> = {
        select: () => builder,
        neq: () => builder,
        lte: () => builder,
        gte: () => builder,
        eq: () => builder,
        order: () => builder,
        range: (from: number, to: number) => {
          rows = (rows as unknown[]).slice(from, to + 1);
          return builder;
        },
        in: (column: string, ids: string[]) => {
          if (ids.length > 200) error = { message: "URI too long" };
          rows = (rows as Record<string, unknown>[]).filter((row) =>
            ids.includes(row[column] as string),
          );
          return builder;
        },
        is: () => builder,
        maybeSingle: async () => result(),
        then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
          Promise.resolve(result()).then(resolve, reject),
      };
      return builder;
    },
  } as never;
}

function run(tables: Record<string, unknown>) {
  return notifyPublishedShiftChanges({
    serviceClient: fakeClient(tables),
    orgId: ORG,
    publishHistoryId: "history-1",
    actorId: PUBLISHER,
    loadResolvers: async () => resolvers,
  });
}

const baseTables = {
  // Everything these cases publish had been published before.
  publish_history: [{ start_date: "2026-01-01", end_date: "2026-12-31" }],
  employees: [
    { id: "emp-staff", user_id: "user-staff" },
    { id: "emp-editor", user_id: "user-editor" },
    { id: "emp-publisher", user_id: PUBLISHER },
    { id: "emp-unlinked", user_id: null },
  ],
  organization_memberships: [
    { user_id: "user-staff", org_role: "user", admin_permissions: null },
    { user_id: "user-editor", org_role: "admin", admin_permissions: { canEditShifts: true } },
  ],
};

describe("notifyPublishedShiftChanges", () => {
  beforeEach(() => {
    sendNotificationsToMany.mockReset().mockResolvedValue(undefined);
    loggerError.mockReset();
  });

  it("sends each changed person one alert with every day, and nobody else", async () => {
    await run({
      ...baseTables,
      organizations: { staff_see_shift_changes: true },
      schedule_publish_changes: [
        changeRow("emp-staff", "2026-10-22", worked(1), worked(2)),
        changeRow("emp-staff", "2026-10-20", worked(1), null),
        changeRow("emp-publisher", "2026-10-22", null, worked(1)),
        changeRow("emp-unlinked", "2026-10-22", null, worked(1)),
      ],
    });

    expect(sendNotificationsToMany).toHaveBeenCalledTimes(1);
    const [orgId, type] = sendNotificationsToMany.mock.calls[0]!;
    expect([orgId, type]).toEqual([ORG, "shift_change"]);
    expect(sent()).toHaveLength(1);
    const { userId, title, message, metadata, email } = sent()[0]!;
    expect([userId, title]).toEqual(["user-staff", "Your schedule changed on 2 days"]);
    expect(message).toBe("On Tue, Oct 20 and Thu, Oct 22.");
    expect(metadata).toMatchObject({
      date: "2026-10-20",
      dates: ["2026-10-20", "2026-10-22"],
      publishHistoryId: "history-1",
    });
    expect((metadata?.changes as { date: string }[]).map((day) => day.date)).toEqual([
      "2026-10-20",
      "2026-10-22",
    ]);
    expect(email?.days?.map((day) => day.date)).toEqual(["2026-10-20", "2026-10-22"]);
    expect(JSON.stringify(sent())).not.toContain(PUBLISHER);
  });

  it("announces days nobody had been shown as a published schedule, not a change (F-340)", async () => {
    await run({
      ...baseTables,
      publish_history: [{ start_date: "2026-10-18", end_date: "2026-10-24" }],
      organizations: { staff_see_shift_changes: false },
      schedule_publish_changes: [
        changeRow("emp-staff", "2026-10-26", null, worked(1)),
        changeRow("emp-staff", "2026-10-28", null, worked(2)),
        changeRow("emp-editor", "2026-10-22", worked(1), worked(2)),
        changeRow("emp-editor", "2026-10-26", null, worked(1)),
      ],
    });

    const alerts = sendNotificationsToMany.mock.calls.map(([, type, items]) => ({
      type,
      userId: items[0]!.userId,
      title: items[0]!.title,
      message: items[0]!.message,
    }));
    expect(alerts).toEqual([
      {
        type: "shift_change",
        userId: "user-editor",
        title: "Your schedule for Thu, Oct 22 changed",
        message:
          "Now Night Shift · 11:00 PM - 7:00 AM, was Day Shift · 7:00 AM - 3:00 PM. Your schedule for Mon, Oct 26 is published too.",
      },
      {
        type: "schedule_published",
        userId: "user-staff",
        title: "Your schedule is published",
        message: "Your shifts for Mon, Oct 26 to Wed, Oct 28 are ready to view.",
      },
    ]);
    const staff = sent().find((alert) => alert.userId === "user-staff")!;
    expect(staff.metadata).toMatchObject({ startDate: "2026-10-26" });
    expect(staff.metadata).not.toHaveProperty("changes");
    expect(staff.email?.days?.map((day) => day.date)).toEqual(["2026-10-26", "2026-10-28"]);
    expect(JSON.stringify(staff.email?.days)).not.toMatch(/New|Before/);
  });

  it("names only the days to staff when the organization hides what changed, but not to an editor", async () => {
    await run({
      ...baseTables,
      organizations: { staff_see_shift_changes: false },
      schedule_publish_changes: [
        changeRow("emp-staff", "2026-10-22", worked(1), worked(2)),
        changeRow("emp-editor", "2026-10-22", worked(1), worked(2)),
      ],
    });

    const byUser = new Map(sent().map((alert) => [alert.userId, alert.message]));
    expect(byUser.get("user-staff")).toBe("Open the schedule to see what changed.");
    expect(byUser.get("user-editor")).toBe(
      "Now Night Shift · 11:00 PM - 7:00 AM, was Day Shift · 7:00 AM - 3:00 PM",
    );
  });

  it("hands a large publish's alerts over in one batch, every one of them (F-146)", async () => {
    const people = Array.from({ length: 30 }, (_, index) => index);

    await run({
      employees: people.map((index) => ({ id: `emp-${index}`, user_id: `user-${index}` })),
      organization_memberships: people.map((index) => ({
        user_id: `user-${index}`,
        org_role: "user",
        admin_permissions: null,
      })),
      organizations: { staff_see_shift_changes: true },
      schedule_publish_changes: people.map((index) =>
        changeRow(`emp-${index}`, "2026-10-22", worked(1), worked(2)),
      ),
    });

    expect(sendNotificationsToMany).toHaveBeenCalledTimes(1);
    expect(sent()).toHaveLength(30);
  });

  it("alerts everyone about every day when a publish passes 1,000 changes (F-303)", async () => {
    const people = Array.from({ length: 260 }, (_, index) => index);
    const days = ["2026-10-19", "2026-10-20", "2026-10-21", "2026-10-22", "2026-10-23"];

    await run({
      employees: people.map((index) => ({ id: `emp-${index}`, user_id: `user-${index}` })),
      organization_memberships: people.map((index) => ({
        user_id: `user-${index}`,
        org_role: "user",
        admin_permissions: null,
      })),
      organizations: { staff_see_shift_changes: true },
      schedule_publish_changes: people.flatMap((index) =>
        days.map((day) => changeRow(`emp-${index}`, day, worked(1), worked(2))),
      ),
    });

    expect(loggerError).not.toHaveBeenCalled();
    expect(sent()).toHaveLength(260);
    expect(sent().every((alert) => (alert.metadata?.dates as string[]).length === 5)).toBe(true);
  });

  const noteRow = (empId: string, date: string, kind: "new" | "deleted") => {
    const state = {
      type: "note",
      indicatorTypeId: 3,
      focusAreaId: 5,
      shiftId: 1,
      jobId: 7,
      indicatorName: "Float",
      indicatorColor: "#fff",
    };
    return {
      emp_id: empId,
      date,
      kind,
      from_state: kind === "deleted" ? state : null,
      to_state: kind === "deleted" ? null : state,
    };
  };

  it("tells each person about the notes on their shifts, and not the publisher", async () => {
    await run({
      ...baseTables,
      organizations: { staff_see_shift_changes: true },
      schedule_publish_changes: [
        noteRow("emp-staff", "2026-10-22", "new"),
        noteRow("emp-publisher", "2026-10-22", "new"),
        noteRow("emp-unlinked", "2026-10-22", "new"),
      ],
    });

    expect(sendNotificationsToMany).toHaveBeenCalledTimes(1);
    expect(sendNotificationsToMany.mock.calls[0]![1]).toBe("schedule_note_published");
    expect(sent().map(({ userId, title, message }) => [userId, title, message])).toEqual([
      ["user-staff", "Schedule note added for Thu, Oct 22", "Float added."],
    ]);
  });

  it("puts a note in the alert about the person's shifts, never a second alert", async () => {
    await run({
      ...baseTables,
      organizations: { staff_see_shift_changes: true },
      schedule_publish_changes: [
        changeRow("emp-staff", "2026-10-20", worked(1), worked(2)),
        noteRow("emp-staff", "2026-10-22", "new"),
      ],
    });

    expect(sendNotificationsToMany).toHaveBeenCalledTimes(1);
    expect(sendNotificationsToMany.mock.calls[0]![1]).toBe("shift_change");
    expect(sent()).toHaveLength(1);
    expect(sent()[0]!.metadata).toMatchObject({
      dates: ["2026-10-20"],
      note: "Float added on Thu, Oct 22",
    });
    expect(sent()[0]!.message).toMatch(/ Note: Float added on Thu, Oct 22\.$/);
    expect(sent()[0]!.email?.days?.at(-1)).toMatchObject({
      date: "2026-10-22",
      rows: [{ label: "Note", items: [{ lines: [[{ text: "Float added" }]] }] }],
    });
  });

  it("says nothing about a note that went with its removed shift", async () => {
    await run({
      ...baseTables,
      organizations: { staff_see_shift_changes: true },
      schedule_publish_changes: [
        changeRow("emp-staff", "2026-10-22", worked(1), null),
        noteRow("emp-staff", "2026-10-22", "deleted"),
      ],
    });

    expect(sent()).toHaveLength(1);
    expect(sent()[0]!.metadata).not.toHaveProperty("note");
  });

  it("logs a failed send without throwing", async () => {
    sendNotificationsToMany.mockRejectedValueOnce(new Error("push down"));
    await expect(
      run({
        ...baseTables,
        organizations: { staff_see_shift_changes: true },
        schedule_publish_changes: [changeRow("emp-staff", "2026-10-22", worked(1), worked(2))],
      }),
    ).resolves.toBeUndefined();
    expect(loggerError).toHaveBeenCalled();
  });
});
