"use client";

import { useMemo, type ReactNode } from "react";
import { computePeriodHours, computeWorkMix } from "@/lib/staff-detail-stats";
import type {
  AssignmentDefinition,
  Employee,
  FocusArea,
  JobDefinition,
  ShiftCategory,
  ShiftMap,
} from "@/types";
import { WorkMixBreakdown } from "../WorkMixBreakdown";

interface StaffOverviewTabProps {
  employee: Employee;
  /** The period's shifts; undefined while they load. */
  periodShifts: ShiftMap | undefined;
  range: { startDate: string; endDate: string };
  /** The organization's zone, so a night across a DST change counts real hours. */
  timeZone: string | null;
  /** "this pay period", "between Sep 1 and Oct 15". */
  periodPhrase: string;
  assignments: AssignmentDefinition[];
  shiftCategories: ShiftCategory[];
  jobs: JobDefinition[];
  focusAreas: FocusArea[];
  /** "About", or "About you" on your own profile. */
  aboutTitle?: string;
  /** "What they work", or "What you work" on your own profile. */
  mixTitle?: string;
  /** Work, Access and the record line, where the page has nowhere else for them. */
  about?: ReactNode;
}

const sentence = (phrase: string) => phrase.charAt(0).toUpperCase() + phrase.slice(1);

/** The glance: the period's numbers and what they work. */
export function StaffOverviewTab({
  employee,
  periodShifts,
  range,
  periodPhrase,
  assignments,
  shiftCategories,
  jobs,
  focusAreas,
  about,
  aboutTitle = "About",
  mixTitle,
  timeZone,
}: StaffOverviewTabProps) {
  const assignmentById = useMemo(() => new Map(assignments.map((a) => [a.id, a])), [assignments]);
  const shiftById = useMemo(
    () => new Map(shiftCategories.map((shift) => [shift.id, shift])),
    [shiftCategories],
  );
  const jobById = useMemo(() => new Map(jobs.map((job) => [job.id, job])), [jobs]);
  const focusAreaById = useMemo(
    () => new Map(focusAreas.map((area) => [area.id, area])),
    [focusAreas],
  );

  const summary = useMemo(
    () =>
      periodShifts
        ? computePeriodHours(
            employee.id,
            periodShifts,
            assignmentById,
            range,
            shiftById,
            undefined,
            timeZone,
          )
        : null,
    [assignmentById, employee.id, periodShifts, range, shiftById, timeZone],
  );
  const mix = useMemo(
    () =>
      periodShifts
        ? computeWorkMix(
            employee.id,
            periodShifts,
            assignmentById,
            shiftById,
            jobById,
            range,
            focusAreaById,
          )
        : [],
    [assignmentById, employee.id, focusAreaById, jobById, periodShifts, range, shiftById],
  );

  const nothingInPeriod = summary?.shiftCount === 0 && summary.hours === 0;
  const stats = [
    { label: "Hours", value: summary ? `${summary.hours}h` : "-" },
    { label: "Shifts", value: summary ? String(summary.shiftCount) : "-" },
    { label: "Average per week", value: summary ? `${summary.averagePerWeek}h` : "-" },
  ];

  return (
    <div className="flex flex-col gap-4">
      {nothingInPeriod ? null : (
        <section
          data-testid="overview-summary"
          aria-label={`${sentence(periodPhrase)} in numbers`}
          className="dg-card"
        >
          <div className="grid grid-cols-3">
            {stats.map((stat, index) => (
              <div
                key={stat.label}
                className={`min-w-0 px-5 py-4 ${index > 0 ? "border-l border-[var(--dg-color-border-light)]" : ""}`}
              >
                <div className="text-[13px] font-medium text-[var(--dg-color-text-secondary)]">
                  {stat.label}
                </div>
                <div className="dg-tabular-nums mt-1 text-[28px] font-bold leading-[1.1] tracking-tight text-[var(--dg-color-text-primary)]">
                  {stat.value}
                </div>
              </div>
            ))}
          </div>
          {mix.length > 0 ? (
            <div className="border-t border-[var(--dg-color-border-light)] px-5 py-4">
              <WorkMixBreakdown mix={mix} periodPhrase={periodPhrase} title={mixTitle} />
            </div>
          ) : null}
        </section>
      )}

      {about ? (
        <>
          <h2 className="dg-section-heading" style={{ marginTop: 24 }}>
            {aboutTitle}
          </h2>
          {about}
        </>
      ) : null}
    </div>
  );
}
