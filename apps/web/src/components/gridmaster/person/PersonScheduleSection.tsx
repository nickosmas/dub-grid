"use client";

import { useState, type ReactNode } from "react";
import { ShiftChangeCard } from "@/components/shift-change/ShiftChangeCard";
import { useTheme } from "next-themes";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { addDaysToIsoDate, formatScheduleTimeRange } from "@dubgrid/schedule-core";
import { Button } from "@/components/Button";
import { EmptyState } from "@/components/EmptyState";
import { ScheduleStepper } from "@/components/gridmaster/ScheduleStepper";
import {
  MonthGrid,
  monthLabel,
  stepMonth,
  type MonthGridPill,
} from "@/components/staff-detail/MonthGrid";
import { StatusPill } from "@/components/ui/status-pill";
import { fetchGridmasterStaffActivity } from "@/features/gridmaster/client";
import type {
  GridmasterPersonSchedule,
  GridmasterScheduledDay,
  GridmasterShiftRequest,
} from "@/features/gridmaster/person-record";
import { absenceStripeFill } from "@/lib/absence-stripes";
import { DRAFT_BORDER_COLORS, FILLED_PILL_BORDER, resolveShiftPillColors } from "@/lib/colors";
import { localIsoToday } from "@/lib/person-period";
import { queryKeys } from "@/lib/query-keys";
import { formatDay, formatMoment } from "./person-format";

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const REQUEST_TYPES: Record<GridmasterShiftRequest["type"], string> = {
  pickup: "Pickup",
  swap: "Swap",
  calloff: "Call-off",
};
const SOURCES: Record<GridmasterScheduledDay["source"], string> = {
  recurring: "From the recurring schedule",
  series: "From a series",
  manual: "Added by hand",
};
const DRAFTS = {
  new: "Not published yet",
  modified: "Changed, not published yet",
  deleted: "Removed, not published yet",
};
const FIRST_ROWS = 5;

function words(value: string): string {
  const spaced = value.replace(/_/g, " ");
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

function actor(schedule: GridmasterPersonSchedule, id: string | null): string | null {
  return id ? (schedule.actors[id] ?? id) : null;
}

function Group({
  title,
  empty,
  children,
}: {
  title: string;
  empty: string;
  children: ReactNode[];
}) {
  const [all, setAll] = useState(false);
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <h3 className="dg-type-field-title m-0">{title}</h3>
      {children.length === 0 ? (
        <EmptyState size="inline" title={empty} />
      ) : (
        <ul className="flex flex-col divide-y divide-[var(--dg-color-border-light)]">
          {all ? children : children.slice(0, FIRST_ROWS)}
        </ul>
      )}
      {!all && children.length > FIRST_ROWS ? (
        <Button className="dg-btn dg-btn-ghost dg-btn-sm self-start" onClick={() => setAll(true)}>
          Show all {children.length}
        </Button>
      ) : null}
    </div>
  );
}

function Row({ primary, secondary }: { primary: ReactNode; secondary?: ReactNode }) {
  return (
    <li className="flex flex-col gap-0.5 py-2 first:pt-0 last:pb-0">
      <div className="text-[13px] text-[var(--dg-color-text-primary)]">{primary}</div>
      {secondary ? (
        <div className="dg-tabular-nums text-[12px] text-[var(--dg-color-text-muted)]">
          {secondary}
        </div>
      ) : null}
    </li>
  );
}

/** A day's shifts and absence as cards; a dashed edge is a change staff can't see yet. */
function dayPills(day: GridmasterScheduledDay, isDark: boolean): MonthGridPill[] {
  const more = [
    day.draftKind ? DRAFTS[day.draftKind] : null,
    day.publishedNames.length > 0 ? `Staff see ${day.publishedNames.join(", ")}` : null,
    SOURCES[day.source],
  ].filter((line): line is string => line !== null);
  return day.items.map((item, index) => {
    const time = formatScheduleTimeRange(item.start, item.end, day.date);
    const shared = {
      key: `${item.kind}-${index}`,
      name: item.name,
      lines: [item.job, time, item.focusArea].filter((line): line is string => Boolean(line)),
      more,
      border: day.draftKind
        ? `2px dashed ${DRAFT_BORDER_COLORS[day.draftKind]}`
        : FILLED_PILL_BORDER,
    };
    if (!item.colors) {
      return {
        ...shared,
        background: "var(--dg-color-bg-secondary)",
        text: "var(--dg-color-text-primary)",
      };
    }
    if (item.kind === "absence") {
      const fill = absenceStripeFill(item.colors.color, isDark);
      return { ...shared, background: fill.background, text: fill.text };
    }
    const colors = resolveShiftPillColors(item.colors, isDark);
    return { ...shared, background: colors.color, text: colors.text };
  });
}

function ScheduleMonth({
  month,
  today,
  schedule,
}: {
  month: string;
  today: string;
  /** Undefined while a month loads: its days show, still empty. */
  schedule: GridmasterPersonSchedule | undefined;
}) {
  const isDark = useTheme().resolvedTheme === "dark";
  const days = new Map(schedule?.shifts.map((day) => [day.date, day]));
  const notes = new Map<string, string[]>();
  for (const { date, name, status } of schedule?.indicators ?? []) {
    const label =
      status === "published" ? name : `${name} (${status === "draft" ? "draft" : "draft removal"})`;
    notes.set(date, [...(notes.get(date) ?? []), label]);
  }
  const hasDrafts = schedule?.shifts.some((day) => day.draftKind) ?? false;
  return (
    <div className="flex flex-col gap-2">
      <div className="dg-no-scrollbar overflow-x-auto" aria-busy={!schedule}>
        <MonthGrid
          month={month}
          today={today}
          pillsFor={(date) => {
            const day = days.get(date);
            return day ? dayPills(day, isDark) : [];
          }}
          extraFor={(date) =>
            notes.get(date)?.map((note) => (
              <span
                key={note}
                className="break-words text-[length:var(--dg-type-metadata-size)] text-[var(--dg-color-text-muted)]"
              >
                {note}
              </span>
            ))
          }
        />
      </div>
      {hasDrafts ? (
        <p className="m-0 text-[13px] text-[var(--dg-color-text-muted)]">
          Staff can't see a change with a dashed edge until it's published.
        </p>
      ) : null}
      {schedule && schedule.shifts.length === 0 && notes.size === 0 ? (
        <p className="m-0 text-[13px] text-[var(--dg-color-text-muted)]">
          Nothing is scheduled in {monthLabel(month)}.
        </p>
      ) : null}
    </div>
  );
}

function ScheduleHistory({ schedule }: { schedule: GridmasterPersonSchedule }) {
  return (
    <div className="grid items-start gap-x-8 gap-y-6 lg:grid-cols-2">
      <Group title="Recurring schedule" empty="No recurring shifts or series">
        {[
          ...schedule.recurring.map((shift) => (
            <Row
              key={`recurring-${shift.id}`}
              primary={`${WEEKDAYS[shift.dayOfWeek] ?? `Day ${shift.dayOfWeek}`}: ${shift.label || "Nothing scheduled"}`}
              secondary={[
                `From ${formatDay(shift.effectiveFrom)}`,
                shift.effectiveUntil ? `until ${formatDay(shift.effectiveUntil)}` : null,
                shift.archivedAt ? `archived ${formatDay(shift.archivedAt)}` : null,
              ]
                .filter(Boolean)
                .join(", ")}
            />
          )),
          ...schedule.series.map((series) => (
            <Row
              key={`series-${series.id}`}
              primary={`${words(series.frequency)} series: ${series.label || "Nothing scheduled"}`}
              secondary={[
                series.daysOfWeek.length > 0
                  ? series.daysOfWeek.map((day) => WEEKDAYS[day] ?? day).join(", ")
                  : null,
                `from ${formatDay(series.startDate)}`,
                series.endDate ? `until ${formatDay(series.endDate)}` : null,
                series.maxOccurrences ? `${series.maxOccurrences} times` : null,
                series.archivedAt ? `archived ${formatDay(series.archivedAt)}` : null,
              ]
                .filter(Boolean)
                .join(", ")}
            />
          )),
        ]}
      </Group>

      <Group title="Publish changes, last 90 days" empty="No published changes">
        {schedule.publishChanges.map((change, index) => (
          <Row
            key={`${change.publishedAt}-${change.date}-${index}`}
            primary={
              change.change && change.change.kind !== "none" ? (
                <div className="flex flex-col gap-1.5">
                  <span className="font-semibold">{formatDay(change.date)}</span>
                  <ShiftChangeCard change={change.change} layout="stacked" />
                </div>
              ) : (
                `${formatDay(change.date)}: ${change.from ?? "Nothing"} to ${change.to ?? "nothing"}`
              )
            }
            secondary={[
              `Published ${formatMoment(change.publishedAt)}`,
              actor(schedule, change.publishedBy)
                ? `by ${actor(schedule, change.publishedBy)}`
                : null,
            ]
              .filter(Boolean)
              .join(" ")}
          />
        ))}
      </Group>

      <Group title="Shift requests, open and last 90 days" empty="No shift requests">
        {schedule.shiftRequests.map((request) => (
          <Row
            key={request.id}
            primary={
              <span className="flex flex-wrap items-center gap-2">
                <StatusPill tone="neutral">{words(request.status)}</StatusPill>
                {REQUEST_TYPES[request.type] ?? words(request.type)}
                {request.side === "requester" ? " they asked for" : " asked of them"}
                {request.partner ? `, with ${request.partner}` : ""}
              </span>
            }
            secondary={[
              request.shiftDate ? `Their shift ${formatDay(request.shiftDate)}` : null,
              request.partnerShiftDate ? `partner's ${formatDay(request.partnerShiftDate)}` : null,
              `asked ${formatMoment(request.createdAt)}`,
              request.resolvedAt ? `settled ${formatMoment(request.resolvedAt)}` : null,
              actor(schedule, request.settledBy)
                ? `by ${actor(schedule, request.settledBy)}`
                : null,
              request.adminNote ? `note: ${request.adminNote}` : null,
            ]
              .filter(Boolean)
              .join(", ")}
          />
        ))}
      </Group>

      <Group
        title="Profile change requests, open and last 90 days"
        empty="No profile change requests"
      >
        {schedule.profileChangeRequests.map((request) => (
          <Row
            key={request.id}
            primary={
              <span className="flex flex-wrap items-center gap-2">
                <StatusPill tone="neutral">{words(request.status)}</StatusPill>
                {words(request.type)}:{" "}
                {Object.entries(request.requested)
                  .map(([field, value]) => `${words(field)} ${String(value)}`)
                  .join(", ") || "no fields"}
              </span>
            }
            secondary={[
              `asked ${formatMoment(request.createdAt)}`,
              request.note ? `note: ${request.note}` : null,
              request.resolvedAt ? `settled ${formatMoment(request.resolvedAt)}` : null,
              actor(schedule, request.resolvedBy)
                ? `by ${actor(schedule, request.resolvedBy)}`
                : null,
              request.resolverNote ? `reply: ${request.resolverNote}` : null,
            ]
              .filter(Boolean)
              .join(", ")}
          />
        ))}
      </Group>
    </div>
  );
}

/** One staff record's schedule a month at a time, with what repeats and what changed under it. */
export function PersonScheduleSection({ employeeId }: { employeeId: string }) {
  const today = localIsoToday();
  const thisMonth = today.slice(0, 7);
  const [month, setMonth] = useState(thisMonth);
  const query = useQuery({
    queryKey: queryKeys.gridmaster.personActivity(employeeId, month),
    queryFn: () =>
      fetchGridmasterStaffActivity(employeeId, {
        from: `${month}-01`,
        to: addDaysToIsoDate(`${stepMonth(month, 1)}-01`, -1),
      }),
    staleTime: 30_000,
    // What repeats and what changed read the same whichever month is on screen.
    placeholderData: keepPreviousData,
  });
  const schedule = query.data?.schedule;

  return (
    <div className="flex flex-col gap-4">
      <ScheduleStepper
        label={monthLabel(month)}
        noun="month"
        isCurrent={month === thisMonth}
        onStep={(step) => setMonth((shown) => stepMonth(shown, step))}
        onToday={() => setMonth(thisMonth)}
      />
      {query.isError ? (
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-[13px] text-[var(--dg-color-danger-text)]">
            {query.error instanceof Error ? query.error.message : "Couldn't load this schedule."}
          </p>
          <Button
            className="dg-btn dg-btn-secondary dg-btn-sm"
            onClick={() => void query.refetch()}
          >
            Try again
          </Button>
        </div>
      ) : (
        <>
          <ScheduleMonth
            month={month}
            today={today}
            schedule={query.isPlaceholderData ? undefined : schedule}
          />
          {schedule ? <ScheduleHistory schedule={schedule} /> : null}
        </>
      )}
    </div>
  );
}
