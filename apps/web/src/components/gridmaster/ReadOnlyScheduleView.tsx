"use client";

import { useMemo, useState } from "react";
import { useTheme } from "next-themes";
import { useQuery } from "@tanstack/react-query";
import { addDaysToIsoDate } from "@dubgrid/schedule-core";
import { DRAFT_BORDER_COLORS, FILLED_PILL_BORDER, resolveShiftPillColors } from "@/lib/colors";
import { localIsoToday } from "@/lib/person-period";
import { groupScheduleByArea } from "@/features/gridmaster/schedule-grid";
import { ScheduleStepper } from "@/components/gridmaster/ScheduleStepper";
import { PersonAvatar } from "@/components/ui/person-avatar";
import { Hint, MaybeHint } from "@/components/ui/hint";
import { hint } from "@/components/ui/hint.types";
import { coverageShortHint } from "@/features/gridmaster/gridmaster-hints";
import { EmptyState } from "@/components/EmptyState";
import { addDays, formatDateKey } from "@/lib/utils";
import { getScheduleStartForSpan } from "@/lib/schedule-view";
import { queryKeys } from "@/lib/query-keys";
import {
  formatClientErrorMessage,
  formatShiftRequestStatusLabel,
  formatShiftRequestTypeLabel,
} from "@/lib/client-facing";
import {
  fetchGridmasterReadOnlySchedule,
  type GridmasterReadOnlyShiftRow as ShiftRow,
} from "@/features/gridmaster/client";
import { tintStripeCss } from "@/lib/absence-stripes";
import { Banner } from "@/components/ui/Banner";

const parseDay = (day: string) => new Date(`${day}T00:00:00`);

function formatDate(day: string) {
  return parseDay(day).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function getAssignmentStyle(
  assignment: ShiftRow["assignmentDetails"][number],
  isDarkTheme: boolean,
) {
  if (!assignment.color) {
    return {
      background: "var(--dg-color-bg-secondary)",
      color: assignment.text ?? "var(--dg-color-text-primary)",
    };
  }
  const resolved = resolveShiftPillColors(
    {
      color: assignment.color,
      text: assignment.text ?? "var(--dg-color-text-primary)",
      border: assignment.border ?? "var(--dg-color-border)",
    },
    isDarkTheme,
  );
  return {
    background: resolved.color,
    color: resolved.text,
  };
}

function formatRequestIndicator(request: ShiftRow["requestIndicators"][number]) {
  const relation = request.relation === "target" ? "target person" : "requester";
  return `${formatShiftRequestTypeLabel(request.type)} request - ${formatShiftRequestStatusLabel(request.status).toLowerCase()} (${relation})`;
}

const STICKY =
  "sticky left-0 z-10 border-b border-[var(--dg-color-border-light)] bg-[var(--dg-color-surface)] px-3 py-2";
const CHIP =
  "rounded-[var(--dg-radius-xs)] px-1 text-center text-[length:var(--dg-fs-footnote)] font-semibold";

/** What one person has on one day: shifts, an absence, requests and any shortage. */
function DayCell({ row, isDark }: { row: ShiftRow | undefined; isDark: boolean }) {
  if (!row) return null;
  const pill = "block rounded-[var(--dg-radius-xs)] px-1 py-0.5 text-center font-semibold";
  const border = row.draftKind
    ? `2px dashed ${DRAFT_BORDER_COLORS[row.draftKind]}`
    : FILLED_PILL_BORDER;
  const short = row.assignmentDetails.some(
    ({ coverageStatus }) => coverageStatus && !coverageStatus.isMet,
  );
  return (
    <div className="flex flex-col gap-1">
      {row.assignmentDetails.map((assignment, index) => (
        <MaybeHint key={`${assignment.id}-${index}`} content={assignment.name}>
          <span className={pill} style={{ ...getAssignmentStyle(assignment, isDark), border }}>
            {assignment.label}
          </span>
        </MaybeHint>
      ))}
      {row.absenceLabel ? (
        <MaybeHint content={row.absenceName !== row.absenceLabel ? row.absenceName : null}>
          <span
            className={pill}
            style={{
              background: tintStripeCss("var(--dg-color-warning-bg)", "var(--dg-color-warning)"),
              color: "var(--dg-color-warning-text)",
              border,
            }}
          >
            {row.absenceLabel}
          </span>
        </MaybeHint>
      ) : null}
      {row.requestIndicators.map((request) => (
        <MaybeHint key={request.id} content={formatRequestIndicator(request)}>
          <span
            className={`${CHIP} bg-[var(--dg-color-today-bg)] text-[var(--dg-color-today-text)]`}
          >
            {formatShiftRequestTypeLabel(request.type)}
          </span>
        </MaybeHint>
      ))}
      {short ? (
        <Hint content={coverageShortHint(row.assignmentDetails).map(hint)}>
          <span
            className={`${CHIP} bg-[var(--dg-color-danger-bg)] text-[var(--dg-color-danger-text)]`}
          >
            Short
          </span>
        </Hint>
      ) : null}
    </div>
  );
}

export default function ReadOnlyScheduleView({
  orgId,
  payPeriodStartDate,
}: {
  orgId: string;
  payPeriodStartDate: string | null;
}) {
  const { resolvedTheme } = useTheme();
  const isDarkTheme = resolvedTheme === "dark";
  const [periodOffset, setPeriodOffset] = useState(0);

  const { startDate, endDate } = useMemo(() => {
    const baseStart = getScheduleStartForSpan({
      date: new Date(),
      span: 2,
      payPeriodStartDate,
    });
    const start = addDays(baseStart, periodOffset * 14);
    const end = addDays(start, 13);
    return {
      startDate: formatDateKey(start),
      endDate: formatDateKey(end),
    };
  }, [payPeriodStartDate, periodOffset]);

  const scheduleQuery = useQuery({
    queryKey: queryKeys.gridmaster.orgSchedule(orgId, startDate, endDate),
    queryFn: () => fetchGridmasterReadOnlySchedule({ orgId, startDate, endDate }),
    staleTime: 30_000,
  });
  const shifts = useMemo(() => scheduleQuery.data?.shifts ?? [], [scheduleQuery.data]);
  const error = scheduleQuery.error
    ? formatClientErrorMessage(scheduleQuery.error, "Couldn't load this schedule.")
    : null;

  const areas = useMemo(() => groupScheduleByArea(shifts), [shifts]);
  const days = Array.from({ length: 14 }, (_, index) => addDaysToIsoDate(startDate, index));
  const today = localIsoToday();

  return (
    <div className="flex flex-col gap-4">
      <ScheduleStepper
        label={`${formatDate(startDate)} - ${formatDate(endDate)}`}
        noun="period"
        isCurrent={periodOffset === 0}
        onStep={(step) => setPeriodOffset((current) => current + step)}
        onToday={() => setPeriodOffset(0)}
      />
      {error ? <Banner tone="danger">{error}</Banner> : null}
      {scheduleQuery.isLoading ? (
        <p className="m-0 text-[13px] text-[var(--dg-color-text-muted)]">Loading the schedule</p>
      ) : error ? null : areas.length === 0 ? (
        <EmptyState title="Nothing is scheduled in these dates" />
      ) : (
        <>
          <div className="overflow-x-auto rounded-[var(--dg-radius-lg)] border border-[var(--dg-color-border)] bg-[var(--dg-color-surface)]">
            <table className="w-full border-separate border-spacing-0 text-left text-[13px]">
              <caption className="sr-only">Schedule</caption>
              <thead>
                <tr>
                  <th scope="col" className={`${STICKY} min-w-[180px] font-medium`}>
                    Staff
                  </th>
                  {days.map((day) => (
                    <th
                      key={day}
                      scope="col"
                      className={`dg-tabular-nums min-w-[76px] border-b border-l border-[var(--dg-color-border-light)] px-1.5 py-2 text-center font-medium ${
                        day === today
                          ? "text-[var(--dg-color-today)]"
                          : "text-[var(--dg-color-text-muted)]"
                      }`}
                    >
                      {parseDay(day).toLocaleDateString("en-US", { weekday: "short" })}{" "}
                      {Number(day.slice(8))}
                    </th>
                  ))}
                </tr>
              </thead>
              {areas.map((area) => (
                <tbody key={area.name}>
                  <tr>
                    <th
                      scope="rowgroup"
                      colSpan={days.length + 1}
                      className="border-b border-[var(--dg-color-border-light)] bg-[var(--dg-color-bg-secondary)] px-3 py-2"
                    >
                      <span className="sticky left-3 font-semibold text-[var(--dg-color-text-primary)]">
                        {area.name}
                      </span>
                    </th>
                  </tr>
                  {area.people.map((person) => (
                    <tr key={person.empId}>
                      <th scope="row" className={`${STICKY} font-medium`}>
                        <span className="flex items-center gap-2">
                          <PersonAvatar
                            person={{ id: person.empId }}
                            name={person.name}
                            size={24}
                          />
                          <span className="min-w-0 break-words text-[var(--dg-color-text-primary)]">
                            {person.name}
                          </span>
                        </span>
                      </th>
                      {days.map((day) => (
                        <td
                          key={day}
                          className="border-b border-l border-[var(--dg-color-border-light)] p-1 align-top"
                        >
                          <DayCell row={person.days.get(day)} isDark={isDarkTheme} />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              ))}
            </table>
          </div>
          {shifts.some((shift) => shift.isDraft) ? (
            <p className="m-0 text-[13px] text-[var(--dg-color-text-muted)]">
              Staff can't see a change with a dashed edge until it's published.
            </p>
          ) : null}
        </>
      )}
    </div>
  );
}
