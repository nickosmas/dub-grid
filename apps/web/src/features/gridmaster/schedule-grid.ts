import type { GridmasterReadOnlyShiftRow } from "./client";

export interface ScheduleGridPerson {
  empId: string;
  name: string;
  /** Their days in this area, by date. */
  days: Map<string, GridmasterReadOnlyShiftRow>;
}

export interface ScheduleGridArea {
  name: string;
  people: ScheduleGridPerson[];
}

export const NO_SCHEDULE_AREA = "No schedule area";

/**
 * An organization's days as a grid: people by schedule area, as the Schedule
 * groups them. Someone who works in two areas has a row in each, holding only
 * that area's shifts; a day off has no area, so it goes in each of their rows.
 */
export function groupScheduleByArea(
  rows: readonly GridmasterReadOnlyShiftRow[],
): ScheduleGridArea[] {
  const areasOf = (row: GridmasterReadOnlyShiftRow) => [
    ...new Set(
      row.assignmentDetails.map(
        ({ focusAreaName }) => focusAreaName ?? row.focusAreaName ?? NO_SCHEDULE_AREA,
      ),
    ),
  ];
  const workedIn = new Map<string, Set<string>>();
  const cellArea = new Map<string, string>();
  for (const row of rows) {
    const areas = workedIn.get(row.empId) ?? new Set<string>();
    for (const area of areasOf(row)) areas.add(area);
    workedIn.set(row.empId, areas);
    if (row.focusAreaName && !cellArea.has(row.empId)) cellArea.set(row.empId, row.focusAreaName);
  }

  const areas = new Map<string, Map<string, ScheduleGridPerson>>();
  for (const row of rows) {
    const worked = workedIn.get(row.empId)!;
    const home = worked.size > 0 ? [...worked] : [cellArea.get(row.empId) ?? NO_SCHEDULE_AREA];
    const dayAreas = row.assignmentDetails.length > 0 ? areasOf(row) : home;
    for (const area of dayAreas) {
      const people = areas.get(area) ?? new Map<string, ScheduleGridPerson>();
      areas.set(area, people);
      const person = people.get(row.empId) ?? {
        empId: row.empId,
        name: row.empName,
        days: new Map<string, GridmasterReadOnlyShiftRow>(),
      };
      people.set(row.empId, person);
      person.days.set(row.date, {
        ...row,
        assignmentDetails: row.assignmentDetails.filter(
          ({ focusAreaName }) => (focusAreaName ?? row.focusAreaName ?? NO_SCHEDULE_AREA) === area,
        ),
      });
    }
  }

  return [...areas]
    .map(([name, people]) => ({
      name,
      people: [...people.values()].sort((a, b) => a.name.localeCompare(b.name)),
    }))
    .sort((a, b) =>
      a.name === NO_SCHEDULE_AREA
        ? 1
        : b.name === NO_SCHEDULE_AREA
          ? -1
          : a.name.localeCompare(b.name),
    );
}
