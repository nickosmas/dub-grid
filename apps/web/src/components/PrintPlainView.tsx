"use client";

import { Dialog } from "@base-ui/react/dialog";
import { Button } from "@/components/Button";
import { CloseButton } from "@/components/ui/CloseButton";
import { formatPrintedAt, formatPrintRange, printPeriodDates } from "@/components/print-dates";
import { printRowAwayDays } from "@/components/PrintSection";
import type { PrintScheduleViewProps } from "@/components/PrintScheduleView";
import type { Employee } from "@/types";
import { fmt12hShort, formatDateKey, getEmployeeDisplayName } from "@/lib/utils";

const COLUMN = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  month: "short",
  day: "numeric",
});

/** What a cell says when even its words can't be read, so it never looks like a free day. */
export const UNREADABLE_CELL = "See schedule";

const readable = <T,>(read: () => T, otherwise: T): T => {
  try {
    return read();
  } catch {
    return otherwise;
  }
};

function timeText(time: { start?: string | null; end?: string | null } | null | undefined) {
  return time?.start && time.end ? `${fmt12hShort(time.start)} - ${fmt12hShort(time.end)}` : "";
}

function cellLines(
  view: PrintScheduleViewProps,
  employee: Employee,
  date: Date,
  areaId: number,
): string[] {
  const { days } = printRowAwayDays(employee, [date], {
    awayRanges: view.awayRanges,
    todayKey: view.todayKey ?? formatDateKey(new Date()),
  });
  if (days?.runs[0]) return ["Away"];
  const label = view.shiftForKey(employee.id, date);
  if (!label) return [];
  const absenceNamed = (id: number | null | undefined) => {
    const absence = id != null ? view.absenceTypeMap?.get(id) : undefined;
    return absence ? absence.name || absence.label : null;
  };
  const times = view.getCustomShiftTimes?.(employee.id, date) ?? null;
  const wholeDay = absenceNamed(view.absenceTypeIdForKey?.(employee.id, date));
  const ids = view.assignmentIdsForKey?.(employee.id, date) ?? [];
  const work = wholeDay
    ? [wholeDay]
    : ids.length === 0
      ? [[label, timeText(times)].filter(Boolean).join(", ")]
      : ids.map((id, index) => {
          const shift = view.assignments.find((entry) => entry.id === id);
          const area =
            shift?.focusAreaId != null && shift.focusAreaId !== areaId
              ? view.focusAreas.find((entry) => entry.id === shift.focusAreaId)?.name
              : null;
          const time = times?.perPill?.[index] ?? (index === 0 && !times?.perPill ? times : null);
          return [shift?.name || shift?.label || label, area, timeText(time)]
            .filter(Boolean)
            .join(", ");
        });
  const beside = absenceNamed(view.restOfDayAbsenceTypeIdForKey?.(employee.id, date));
  const besideTime = view.restOfDayAbsenceLayoutForKey?.(employee.id, date)?.shortTime;
  const notes = (view.noteMarksForKey?.(employee.id, date, areaId) ?? []).map(
    (mark) =>
      view.indicatorTypes?.find((type) => type.id === mark.indicatorTypeId)?.name ??
      "Schedule note",
  );
  return [
    ...work,
    ...(beside ? [[beside, besideTime].filter(Boolean).join(", ")] : []),
    ...(notes.length > 0 ? [`Notes: ${notes.join(", ")}`] : []),
  ];
}

function worksIn(view: PrintScheduleViewProps, employee: Employee, dates: Date[], areaId: number) {
  if (employee.focusAreaIds.includes(areaId)) return true;
  return dates.some((date) =>
    (view.assignmentIdsForKey?.(employee.id, date) ?? []).some(
      (id) => view.assignments.find((entry) => entry.id === id)?.focusAreaId === areaId,
    ),
  );
}

/**
 * The schedule as plain tables, for when its full design fails to draw. It
 * measures nothing and reads each cell on its own, so one bad record costs one
 * cell and never the printout.
 */
export function PrintPlainView(view: PrintScheduleViewProps) {
  const { config, orgName, timeZone, noticesFor, onClose, returnFocus } = view;
  // A week to a table keeps seven readable columns on any paper.
  const weeks = config.starts.flatMap((start) => {
    const dates = printPeriodDates(start, config.spanWeeks);
    return config.spanWeeks === 2 ? [dates.slice(0, 7), dates.slice(7)] : [dates];
  });
  const areas = view.focusAreas.filter((area) => config.selectedFocusAreas.includes(area.name));
  const notices = readable(
    () => noticesFor?.(weeks.flat().map((date) => formatDateKey(date))) ?? [],
    [],
  );
  return (
    <Dialog.Root open disablePointerDismissal onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Popup
          className="dg-print-view dg-print-plain dg-force-light"
          finalFocus={returnFocus ?? true}
        >
          <style>{"@page { size: landscape; margin: 0.5in; }"}</style>
          <div className="dg-print-bar">
            <div className="dg-print-bar-titles">
              <Dialog.Title className="dg-print-bar-title">Print preview</Dialog.Title>
              <span className="dg-print-bar-detail" role="status">
                The usual design couldn&apos;t be drawn. This plain copy has the same shifts.
              </span>
            </div>
            <div className="dg-print-bar-actions">
              <Button onClick={() => window.print()} className="dg-btn dg-btn-primary">
                Print
              </Button>
              <CloseButton size="lg" onClick={onClose} aria-label="Close print preview" />
            </div>
          </div>
          <div className="dg-print-scroll" role="region" aria-label="Pages" tabIndex={0}>
            <h1>{[orgName, "Schedule"].filter(Boolean).join(" ")}</h1>
            <p>
              Printed {readable(() => formatPrintedAt(new Date(), timeZone), "today")}
              {notices.map((notice) => (
                <strong key={notice}> · {notice}</strong>
              ))}
            </p>
            {weeks.flatMap((dates) =>
              areas.map((area) => {
                const title = `${area.name}, ${formatPrintRange(dates[0], dates[6])}`;
                const people = view.allEmployees.filter((employee) =>
                  readable(() => worksIn(view, employee, dates, area.id), true),
                );
                if (people.length === 0) return null;
                return (
                  <section key={title}>
                    <h2>{title}</h2>
                    <table aria-label={title}>
                      <thead>
                        <tr>
                          <th scope="col">Staff</th>
                          {dates.map((date) => (
                            <th key={formatDateKey(date)} scope="col">
                              {COLUMN.format(date)}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {people.map((employee) => (
                          <tr key={employee.id}>
                            <th scope="row">
                              {readable(() => getEmployeeDisplayName(employee), UNREADABLE_CELL)}
                            </th>
                            {dates.map((date) => (
                              <td key={formatDateKey(date)}>
                                {readable(
                                  () => cellLines(view, employee, date, area.id),
                                  [UNREADABLE_CELL],
                                ).map((line, index) => (
                                  <div key={index}>{line}</div>
                                ))}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </section>
                );
              }),
            )}
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
