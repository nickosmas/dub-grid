"use client";

import { useMemo, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTheme } from "next-themes";
import { getIsoDateInTimeZone } from "@dubgrid/schedule-core";
import { Button } from "@/components/Button";
import { Skeleton } from "@/components/ui/skeleton";
import { fetchEmployeeShifts } from "@/features/employees/client";
import { useLatestRef } from "@/hooks/useLatestRef";
import {
  buildPersonStatCards,
  describeDaysAway,
  formatStatDates,
  NEXT_SHIFT_DAYS,
  personStatCardsRange,
  type PersonStatCards as PersonStats,
} from "@/lib/person-stat-cards";
import { queryKeys } from "@/lib/query-keys";
import type { ShiftRecordLookups } from "@/lib/shift-records";
import type { Employee, ShiftMap } from "@/types";
import { OTHER_WORK_COLOR, WORK_MIX_COLORS } from "./WorkMixBreakdown";

const ROW = "flex min-h-[26px] items-center gap-2 text-[length:var(--dg-fs-label)] font-medium";
const MAX_ABSENCE_ROWS = 4;

function minutesInTimeZone(now: Date, timeZone: string | null): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: timeZone ?? undefined,
  }).formatToParts(now);
  const part = (type: string) => Number(parts.find((item) => item.type === type)?.value ?? 0);
  return part("hour") * 60 + part("minute");
}

interface PersonStatCardsProps {
  employee: Employee;
  orgId: string;
  timeZone: string | null;
  /** Ticks while the page is open, so a shift that starts gives way to the one after it. */
  nowMs: number;
  lookups: ShiftRecordLookups;
  dayOffAbsenceTypeId: number | null;
  assignmentLabelMap: Parameters<typeof fetchEmployeeShifts>[2];
  absenceTypeMap: Parameters<typeof fetchEmployeeShifts>[3];
}

/** Their next shift, and this month's hours and absences, above every tab of their page. */
export function PersonStatCards({
  employee,
  orgId,
  timeZone,
  nowMs,
  lookups,
  dayOffAbsenceTypeId,
  assignmentLabelMap,
  absenceTypeMap,
}: PersonStatCardsProps) {
  const now = new Date(nowMs);
  const today = getIsoDateInTimeZone(now, timeZone);
  const nowMinutes = minutesInTimeZone(now, timeZone);
  const { startDate, endDate } = useMemo(() => personStatCardsRange(today), [today]);
  // Read through refs: the org bootstrap rebuilding the maps must not refetch.
  const labelMapRef = useLatestRef(assignmentLabelMap);
  const absenceMapRef = useLatestRef(absenceTypeMap);
  const query = useQuery<ShiftMap>({
    queryKey: [...queryKeys.shifts.all(orgId), "employee", employee.id, startDate, endDate],
    queryFn: () =>
      fetchEmployeeShifts(
        employee.id,
        orgId,
        labelMapRef.current,
        absenceMapRef.current,
        startDate,
        endDate,
      ),
  });
  const shifts = query.data;
  const stats = useMemo(
    () =>
      shifts
        ? buildPersonStatCards({
            person: employee,
            shifts,
            today,
            nowMinutes,
            lookups,
            dayOffAbsenceTypeId,
            timeZone,
          })
        : null,
    [dayOffAbsenceTypeId, employee, lookups, nowMinutes, shifts, timeZone, today],
  );

  if (query.isError && !stats) {
    return (
      <section
        aria-label="Shifts and absences"
        className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--dg-radius-md)] border border-[var(--dg-color-border)] bg-[var(--dg-color-surface)] px-4 py-3"
      >
        <p className="m-0 text-[length:var(--dg-fs-label)] text-[var(--dg-color-text-secondary)]">
          We couldn&apos;t load their shifts and absences.
        </p>
        <Button
          type="button"
          className="dg-btn dg-btn-secondary dg-btn-sm"
          onClick={() => void query.refetch()}
        >
          Try again
        </Button>
      </section>
    );
  }

  return (
    <div
      className="grid dg-stat-cards dg-stat-cards--person"
      data-tour="person-figures"
      data-testid="person-stat-cards"
      aria-busy={!stats}
    >
      {stats ? (
        <>
          <NextShiftCard nextShift={stats.nextShift} />
          <MonthCard month={stats.month} />
          <AbsencesCard
            monthName={stats.month.name}
            absences={stats.absences}
            namesDayOff={dayOffAbsenceTypeId != null}
          />
        </>
      ) : (
        ["next", "month", "absences"].map((key) => (
          <div key={key} className="dg-stat-card" aria-hidden="true">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="mt-2 h-7 w-32" />
            <Skeleton className="mt-3 h-4 w-full" />
            <Skeleton className="mt-2 mb-1 h-4 w-3/4" />
          </div>
        ))
      )}
    </div>
  );
}

function Card({
  title,
  figure,
  phrase,
  children,
}: {
  title: string;
  figure?: string;
  phrase?: string;
  children?: ReactNode;
}) {
  return (
    <section data-stat-card aria-label={title} className="dg-stat-card">
      <h2 className="dg-type-field-title m-0">{title}</h2>
      {figure ? (
        <p className="dg-stat-headline m-0">
          <span className="dg-stat-number dg-tabular-nums">{figure}</span>{" "}
          <span className="dg-stat-phrase dg-tabular-nums">{phrase}</span>
        </p>
      ) : null}
      <div className="mt-2">{children}</div>
    </section>
  );
}

function Row({ label, value, color }: { label: string; value?: string | null; color?: string }) {
  return (
    <div className={ROW}>
      {color ? (
        <span aria-hidden="true" className="dg-stat-dot" style={{ background: color }} />
      ) : null}
      <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{label}</span>
      {value ? <span className="dg-tabular-nums shrink-0">{value}</span> : null}
    </div>
  );
}

function NextShiftCard({ nextShift }: { nextShift: PersonStats["nextShift"] }) {
  if (!nextShift) {
    return (
      <Card title="Next shift">
        <p className="dg-stat-note m-0">No shifts in the next {NEXT_SHIFT_DAYS} days.</p>
      </Card>
    );
  }
  const { shiftName, jobName, focusAreaName, time, hours } = nextShift;
  const hoursText = hours > 0 ? `${hours}h` : null;
  return (
    <Card
      title="Next shift"
      figure={formatStatDates(nextShift.date, nextShift.date)}
      phrase={describeDaysAway(nextShift.daysAway)}
    >
      <Row label={[shiftName, jobName].filter(Boolean).join(", ")} value={time} />
      {focusAreaName || hoursText ? (
        <Row label={focusAreaName ?? "Hours"} value={hoursText} />
      ) : null}
      {nextShift.isDraft ? <p className="dg-stat-note m-0">Not published yet</p> : null}
    </Card>
  );
}

function MonthCard({ month }: { month: PersonStats["month"] }) {
  const { resolvedTheme } = useTheme();
  const palette = WORK_MIX_COLORS[resolvedTheme === "dark" ? "dark" : "light"];
  if (month.shiftCount === 0) {
    return (
      <Card title={month.name}>
        <p className="dg-stat-note m-0">No shifts this month.</p>
      </Card>
    );
  }
  const several = month.mix.length > 1;
  const colorOf = (slot: number | null) =>
    slot === null ? OTHER_WORK_COLOR : palette[slot % palette.length];
  return (
    <Card
      title={month.name}
      figure={`${month.hours}h`}
      phrase={`in ${month.shiftCount} ${month.shiftCount === 1 ? "shift" : "shifts"}, ${month.averagePerWeek}h a week`}
    >
      {several ? (
        <div aria-hidden="true" className="dg-stat-bar">
          {month.mix.map((item) => (
            <span
              key={item.name}
              style={{ flexGrow: item.count, background: colorOf(item.slot) }}
            />
          ))}
        </div>
      ) : null}
      {month.mix.map((item) => (
        <Row
          key={item.name}
          label={item.name}
          value={String(item.count)}
          color={several ? colorOf(item.slot) : undefined}
        />
      ))}
    </Card>
  );
}

function AbsencesCard({
  monthName,
  absences,
  namesDayOff,
}: {
  monthName: string;
  absences: PersonStats["absences"];
  /** Whether the organization has said which absence is a regular day off. */
  namesDayOff: boolean;
}) {
  const title = `Absences in ${monthName}`;
  if (absences.length === 0) {
    return (
      <Card title={title}>
        <p className="dg-stat-note m-0">
          {namesDayOff ? "None besides regular days off." : "None this month."}
        </p>
      </Card>
    );
  }
  const hidden = absences.length - MAX_ABSENCE_ROWS;
  return (
    <Card
      title={title}
      figure={String(absences.length)}
      phrase={namesDayOff ? "besides regular days off" : "this month"}
    >
      {absences.slice(0, MAX_ABSENCE_ROWS).map((absence) => (
        <Row
          key={absence.key}
          label={absence.name}
          value={formatStatDates(absence.startDate, absence.endDate)}
        />
      ))}
      {hidden > 0 ? (
        <p className="dg-stat-note dg-tabular-nums m-0">{hidden} more on the Schedule tab</p>
      ) : null}
    </Card>
  );
}
