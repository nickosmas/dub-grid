import { describe, expect, it } from "vitest";
import type { GridmasterReadOnlyShiftRow } from "./client";
import { groupScheduleByArea, NO_SCHEDULE_AREA } from "./schedule-grid";

function row(
  empName: string,
  date: string,
  areas: (string | null)[],
  extra: Partial<GridmasterReadOnlyShiftRow> = {},
): GridmasterReadOnlyShiftRow {
  return {
    empId: empName,
    empName,
    date,
    assignments: [],
    assignmentDetails: areas.map(
      (focusAreaName, id) => ({ id, label: "D", name: "Day", focusAreaName }) as never,
    ),
    requestIndicators: [],
    absenceLabel: null,
    focusAreaName: null,
    isDraft: false,
    draftKind: null,
    ...extra,
  };
}

const shape = (rows: GridmasterReadOnlyShiftRow[]) =>
  groupScheduleByArea(rows).map(({ name, people }) => [
    name,
    people.map((person) => [person.name, [...person.days.keys()]]),
  ]);

describe("groupScheduleByArea", () => {
  it("puts people under the areas they work in, by name", () => {
    expect(
      shape([
        row("Zoe", "2026-12-01", ["North"]),
        row("Ada", "2026-12-01", ["North"]),
        row("Ada", "2026-12-02", ["East"]),
      ]),
    ).toEqual([
      ["East", [["Ada", ["2026-12-02"]]]],
      [
        "North",
        [
          ["Ada", ["2026-12-01"]],
          ["Zoe", ["2026-12-01"]],
        ],
      ],
    ]);
  });

  it("splits a day worked in two areas, each row holding its own shift", () => {
    const areas = groupScheduleByArea([row("Ada", "2026-12-01", ["North", "East"])]);
    expect(
      areas.map(({ people }) => people[0].days.get("2026-12-01")!.assignmentDetails.length),
    ).toEqual([1, 1]);
  });

  it("shows a day off in every area the person works", () => {
    expect(
      shape([
        row("Ada", "2026-12-01", ["North"]),
        row("Ada", "2026-12-02", ["East"]),
        row("Ada", "2026-12-03", [], { absenceLabel: "Sick" }),
      ]).map(([, people]) => people),
    ).toEqual([[["Ada", ["2026-12-02", "2026-12-03"]]], [["Ada", ["2026-12-01", "2026-12-03"]]]]);
  });

  it("keeps work without an area last", () => {
    expect(
      shape([row("Ada", "2026-12-01", [null]), row("Zoe", "2026-12-01", ["North"])]).map(
        ([name]) => name,
      ),
    ).toEqual(["North", NO_SCHEDULE_AREA]);
  });
});
