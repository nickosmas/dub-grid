import { orgDb } from "@/lib/db/org-db";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  absenceSideOf,
  addDaysToIsoDate,
  getIsoDateInTimeZone,
  getScheduleWeekStartDate,
} from "@dubgrid/schedule-core";

import type { CalendarFeedEmployee } from "@/features/account/server/calendar-subscription";
import { generateICS } from "@/lib/ical";
import {
  fetchPublishedShiftRows,
  publishedCellText,
  resolvePublishedScheduleEntry,
  type PublishedShiftRow,
} from "@/lib/published-shifts";

function getCalendarRange(
  weeks: number,
  timeZone: string,
  now: Date,
): { startDate: string; endDateExclusive: string } {
  const startDate = getScheduleWeekStartDate(getIsoDateInTimeZone(now, timeZone));
  return {
    startDate,
    endDateExclusive: addDaysToIsoDate(startDate, weeks * 7),
  };
}

export async function renderPublishedEmployeeCalendar(
  client: SupabaseClient,
  employee: CalendarFeedEmployee,
  weeks: number,
  now = new Date(),
): Promise<string> {
  const range = getCalendarRange(weeks, employee.timeZone, now);
  const [shifts, absenceTypesResult, shiftCategoriesResult, focusAreasResult] = await Promise.all([
    fetchPublishedShiftRows(client, {
      orgId: employee.orgId,
      employeeId: employee.id,
      ...range,
    }),
    // Archived types stay: a published day that holds one still names it.
    orgDb(client, employee.orgId).query("absence_types", (rows) => rows.select("id, name, label")),
    orgDb(client, employee.orgId).query("shift_categories", (rows) =>
      rows.select("id, focus_area_id"),
    ),
    orgDb(client, employee.orgId).query("focus_areas", (rows) => rows.select("id, name")),
  ]);
  if (absenceTypesResult.error) throw absenceTypesResult.error;
  if (shiftCategoriesResult.error) throw shiftCategoriesResult.error;
  if (focusAreasResult.error) throw focusAreasResult.error;

  const focusAreaNameById = new Map(
    (focusAreasResult.data ?? []).map((row: Record<string, unknown>) => [
      row.id as number,
      row.name as string,
    ]),
  );
  const shiftFocusAreaById = new Map(
    (shiftCategoriesResult.data ?? []).map((row: Record<string, unknown>) => [
      row.id as number,
      row.focus_area_id as number | null,
    ]),
  );
  // A calendar shows one shift at a time, so it always says where: two focus
  // areas can share a shift's name.
  const focusAreasOf = (segments: ReadonlyArray<{ shiftId: number | null }> | undefined) =>
    [
      ...new Set(
        (segments ?? [])
          .map((segment) =>
            segment.shiftId != null ? shiftFocusAreaById.get(segment.shiftId) : null,
          )
          .filter((id): id is number => id != null),
      ),
    ]
      .map((id) => focusAreaNameById.get(id))
      .filter((name): name is string => Boolean(name))
      .join(", ");

  // A calendar is read away from the grid's legend, so it spells out the
  // absence ("Vacation") rather than its grid code ("X").
  const absenceTypeById = new Map(
    (absenceTypesResult.data ?? []).map((row: Record<string, unknown>) => [
      row.id as number,
      ((row.name as string | null)?.trim() || row.label) as string,
    ]),
  );
  const events = (shifts as PublishedShiftRow[])
    .map((row) => resolvePublishedScheduleEntry(row, new Map(), absenceTypeById))
    .flatMap((entry) => {
      if (!entry) return [];

      if (entry.kind === "absence") {
        return [
          {
            uid: `absence-${entry.empId}-${entry.date}-${entry.absenceTypeId}@dubgrid.com`,
            summary: `${entry.label} (DubGrid)`,
            dtstart: { date: entry.date },
            dtend: { date: addDaysToIsoDate(entry.date, 1) },
            description: `${employee.firstName} ${employee.lastName}: ${entry.label}`,
          },
        ];
      }

      if (!entry.startTime || !entry.endTime) return [];
      const work = { start: entry.startTime.slice(0, 5), end: entry.endTime.slice(0, 5) };
      const segments = entry.segments ?? [];
      // One event per shift: a day and a night shift leave hours free between
      // them, which a single event would claim (F-315).
      const pieces =
        segments.length > 1
          ? segments.map((segment) => ({
              ...entry,
              label: segment.label || "?",
              startTime: segment.startTime,
              endTime: segment.endTime,
              segments: [segment],
            }))
          : [entry];
      // The absence beside the shifts rides on the one it touches; an all-day
      // event would claim the hours worked.
      const absence =
        entry.restOfDayAbsenceStartTime && entry.restOfDayAbsenceEndTime
          ? {
              start: entry.restOfDayAbsenceStartTime.slice(0, 5),
              end: entry.restOfDayAbsenceEndTime.slice(0, 5),
            }
          : null;
      const absenceIndex = absenceSideOf(absence, work) === "arrived-late" ? 0 : pieces.length - 1;
      const seen = new Map<string, number>();

      return pieces.flatMap((piece, index) => {
        if (!piece.startTime || !piece.endTime) return [];
        const cell =
          index === absenceIndex ? publishedCellText(piece, absenceTypeById) : piece.label;
        const areas = focusAreasOf(piece.segments);
        const text = [cell, areas].filter(Boolean).join(" · ");
        const shift =
          piece.segments
            ?.map((segment) => `${segment.shiftId ?? "shiftless"}-${segment.jobId}`)
            .join("-") ?? "worked";
        const repeat = seen.get(shift) ?? 0;
        seen.set(shift, repeat + 1);
        return [
          {
            uid: `shift-${entry.empId}-${entry.date}-${shift}${repeat ? `-${repeat + 1}` : ""}@dubgrid.com`,
            summary: `${text} (DubGrid)`,
            dtstart: { date: entry.date, time: piece.startTime },
            dtend: {
              date: piece.endTime <= piece.startTime ? addDaysToIsoDate(entry.date, 1) : entry.date,
              time: piece.endTime,
            },
            timeZone: employee.timeZone,
            description: `${employee.firstName} ${employee.lastName}: ${text}`,
            ...(areas ? { location: areas } : {}),
          },
        ];
      });
    });

  return generateICS(
    events,
    `DubGrid: ${employee.firstName} ${employee.lastName}`,
    employee.timeZone,
  );
}
