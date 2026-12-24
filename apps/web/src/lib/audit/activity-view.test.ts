import { describe, expect, it } from "vitest";
import { describeShiftChange } from "@dubgrid/schedule-core";
import { dayChangeLine, describeActivityItem, describeDays } from "./activity-view";
import { dayChangeKind, type ActivityDayChange } from "./day-changes";
import { toActivityGroup } from "./grouping";
import type { FullAuditLogEntry } from "@/types";

type ShiftChangeCell = Parameters<typeof describeShiftChange>[0];

function shift(shiftName: string, start = "07:00", end = "15:00") {
  return {
    kind: "shift" as const,
    key: shiftName,
    shiftName,
    jobName: "Nurse",
    focusAreaName: null,
    start,
    end,
  };
}

function day(before: ShiftChangeCell, after: ShiftChangeCell): ActivityDayChange {
  const change = describeShiftChange(before, after, { date: "2026-11-03" });
  return { empId: "e1", date: "2026-11-03", change, kind: dayChangeKind(change) };
}

describe("a day's folded line", () => {
  it("names what a new day holds", () => {
    expect(dayChangeLine(day({ items: [] }, { items: [shift("Day Shift")] }))).toEqual({
      kind: "text",
      text: "Day Shift · Nurse",
    });
  });

  it("names what a removed day lost", () => {
    expect(dayChangeLine(day({ items: [shift("Day Shift")] }, { items: [] }))).toEqual({
      kind: "text",
      text: "Day Shift · Nurse",
    });
  });

  it("reads a changed day as before and after", () => {
    expect(
      dayChangeLine(day({ items: [shift("Day Shift")] }, { items: [shift("Night Shift")] })),
    ).toMatchObject({ kind: "change", before: "Day Shift · Nurse", after: "Night Shift · Nurse" });
  });

  it("adds the times when the names alone would match", () => {
    const line = dayChangeLine(
      day({ items: [shift("Day Shift")] }, { items: [shift("Day Shift", "07:00", "13:00")] }),
    );
    expect(line).toMatchObject({ kind: "change" });
    if (line.kind !== "change") throw new Error("expected a change");
    expect(line.before).not.toBe(line.after);
    expect(line.after).toContain("1:00 PM");
  });
});

describe("a person's folded count", () => {
  it("names each kind of change", () => {
    const added = day({ items: [] }, { items: [shift("Day Shift")] });
    const removed = day({ items: [shift("Day Shift")] }, { items: [] });
    expect(describeDays([added, added])).toBe("2 days added");
    expect(describeDays([added, added, removed])).toBe("2 days added and 1 removed");
  });
});

describe("a run on a person's own page", () => {
  const entry = (id: number): FullAuditLogEntry => ({
    id,
    orgId: "org-1",
    orgName: null,
    actorId: "user-1",
    actorEmail: null,
    actorName: null,
    action: "employee.updated",
    resourceType: "employee",
    resourceId: "emp-1",
    targetLabel: "Nico Kosmas",
    targetEmail: null,
    createdAt: new Date(Date.UTC(2026, 11, 4, 17, id)).toISOString(),
    details: {},
  });
  const names = (subjectIsPage: boolean) => {
    const group = toActivityGroup([entry(2), entry(1)]);
    const view = describeActivityItem(group, { viewerId: null, subjectIsPage });
    return view.runRows?.map((row) => row.name) ?? [];
  };

  it("names the person elsewhere and leaves the name out there", () => {
    expect(names(false)).toEqual(["Nico Kosmas", "Nico Kosmas"]);
    expect(names(true)).toHaveLength(2);
    expect(names(true).join(" ")).not.toContain("Nico");
  });
});
