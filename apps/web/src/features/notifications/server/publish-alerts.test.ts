import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ShiftChangeResolvers } from "@dubgrid/schedule-core";

interface SentAlert {
  userId: string;
  title: string;
  message: string;
  metadata?: Record<string, unknown>;
  email?: { details?: unknown[] };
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

function fakeClient(tables: Record<string, unknown>) {
  return {
    from(table: string) {
      const result = { data: tables[table] ?? [], error: null };
      const builder: Record<string, unknown> = {
        select: () => builder,
        eq: () => builder,
        in: () => builder,
        is: () => builder,
        maybeSingle: async () => result,
        then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
          Promise.resolve(result).then(resolve, reject),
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
    expect(message).toMatch(
      /^Tue, Oct 20: Day Shift .* → No shift\nThu, Oct 22: Day Shift .* → Night Shift/,
    );
    expect(metadata).toMatchObject({
      date: "2026-10-20",
      dates: ["2026-10-20", "2026-10-22"],
      publishHistoryId: "history-1",
    });
    expect((metadata?.changes as { date: string }[]).map((day) => day.date)).toEqual([
      "2026-10-20",
      "2026-10-22",
    ]);
    expect(email?.details).toHaveLength(4);
    expect(JSON.stringify(sent())).not.toContain(PUBLISHER);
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
    expect(byUser.get("user-editor")).toMatch(/Day Shift .* → Night Shift/);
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

  it("sends nothing for a publish of schedule notes only", async () => {
    await run({
      ...baseTables,
      organizations: { staff_see_shift_changes: true },
      schedule_publish_changes: [
        {
          emp_id: "emp-staff",
          date: "2026-10-22",
          kind: "new",
          from_state: null,
          to_state: {
            kind: "note",
            indicatorTypeId: 3,
            focusAreaId: null,
            indicatorName: "Float",
            indicatorColor: "#fff",
          },
        },
      ],
    });

    expect(sent()).toHaveLength(0);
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
