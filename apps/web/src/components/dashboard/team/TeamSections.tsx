"use client";

import { useCallback, useMemo } from "react";
import { CalendarCheck } from "lucide-react";
import { getIsoDateInTimeZone } from "@dubgrid/schedule-core";
import {
  DEFAULT_ORGANIZATION_LABELS,
  shiftDisplayNamesById,
  singularLabelNoun,
} from "@dubgrid/domain";
import { joinAssignmentNames } from "@/lib/assignable-shifts";
import { formatDateKey, getEmployeeDisplayName } from "@/lib/utils";
import type { ShiftRequest } from "@/types";
import type { DashboardContentProps } from "../DashboardContentProps";
import { describeHomePeriod } from "../home/homeCardModel";
import CoverageByAreaCard from "./CoverageByAreaCard";
import ShortShiftsCard from "./ShortShiftsCard";
import TeamHoursCard from "./TeamHoursCard";
import TeamNeedsYouCard from "./TeamNeedsYouCard";
import { FootLink } from "./TeamParts";
import { formatLastPublished, hoursByWeek, periodWeekStarts, teamSectionTitle } from "./teamModel";

export type TeamRole = "super-admin" | "admin";

/** The request's shift as its segments name it, falling back to the cell's label. */
function requestShiftName(
  request: ShiftRequest,
  assignmentNameMap: Map<number, string>,
  shiftLabelById: ReadonlyMap<number, string>,
): string {
  const names = [
    ...new Set(
      (request.requesterPresentation?.segments ?? [])
        .map(
          (segment) =>
            (segment.shiftId != null ? shiftLabelById.get(segment.shiftId) : undefined) ??
            segment.shiftName?.trim(),
        )
        .filter((name): name is string => Boolean(name)),
    ),
  ];
  if (names.length > 0) return names.join(" + ");
  return (
    request.requesterPresentation?.shiftName?.trim() ||
    request.requesterPresentation?.label?.trim() ||
    joinAssignmentNames(request.requesterAssignmentDefinitionIds, assignmentNameMap) ||
    request.requesterShiftLabel
  );
}

/**
 * A manager's team on the Home (61d, rethought 2026-12-14): Needs you at the
 * top of the page, then Coverage by area, Short and Hours for the period on
 * screen, each naming its own period, and when it was last published.
 */
export default function TeamSections({
  role,
  part,
  ...props
}: DashboardContentProps & { role: TeamRole; part: "needs-you" | "rest" }) {
  const { org, permissions, focusAreas, periodDates, viewMode } = props;
  const isSuperAdmin = role === "super-admin";
  const canAnswer = isSuperAdmin || permissions.canApproveShiftRequests;
  const showCoverage = isSuperAdmin || permissions.canViewSchedule;
  const timeZone = org.timezone ?? null;
  const todayKey = getIsoDateInTimeZone(new Date(), timeZone);
  const dateKeys = useMemo(() => periodDates.map(formatDateKey), [periodDates]);
  const startKey = dateKeys[0] ?? todayKey;
  const endKey = dateKeys[dateKeys.length - 1] ?? todayKey;
  const periodName = describeHomePeriod(viewMode, startKey, endKey, todayKey);
  const coverageTitle = `Coverage by ${singularLabelNoun(
    org.focusAreaLabel || DEFAULT_ORGANIZATION_LABELS.focusArea,
  ).toLowerCase()}`;

  const shiftLabelById = useMemo(
    () => shiftDisplayNamesById(props.shiftCategories, focusAreas),
    [props.shiftCategories, focusAreas],
  );
  const areaNameById = useMemo(
    () => new Map(focusAreas.map((area) => [area.id, area.name])),
    [focusAreas],
  );
  const nameById = useMemo(
    () => new Map(props.employees.map((emp) => [emp.id, getEmployeeDisplayName(emp)])),
    [props.employees],
  );
  const shiftNameOf = useCallback(
    (request: ShiftRequest) => requestShiftName(request, props.assignmentNameMap, shiftLabelById),
    [props.assignmentNameMap, shiftLabelById],
  );
  const areaNameOf = useCallback(
    (id: number | null) => (id == null ? null : (areaNameById.get(id) ?? null)),
    [areaNameById],
  );
  const hours = useMemo(
    () => hoursByWeek(props.currentHours, dateKeys),
    [props.currentHours, dateKeys],
  );

  if (part === "needs-you") {
    return (
      <TeamNeedsYouCard
        requests={canAnswer ? props.shiftRequests.pendingApproval : []}
        draftTotal={props.draftNewCount + props.draftModifiedCount + props.draftDeletedCount}
        orgId={org.id}
        currentEmpId={props.currentEmpId}
        shiftNameOf={shiftNameOf}
        areaNameOf={areaNameOf}
        onResolve={canAnswer ? props.shiftRequests.resolve : undefined}
      />
    );
  }

  const published = props.publishHistory
    ? formatLastPublished(
        props.publishHistory.publishedAt,
        props.publishHistory.publishedByName,
        timeZone,
      )
    : null;

  return (
    <>
      {showCoverage ? (
        <CoverageByAreaCard
          title={coverageTitle}
          sections={props.sectionCoverage}
          dateKeys={dateKeys}
          todayKey={todayKey}
          hasRequirements={props.hasCoverageRequirements}
          canManageCoverage={permissions.canManageCoverageRequirements}
          publishedWindowState={props.publishedWindowState}
        />
      ) : null}
      <ShortShiftsCard
        title={teamSectionTitle("Short", periodName)}
        openShifts={props.openShifts}
        dateKeys={dateKeys}
        todayKey={todayKey}
        publishedWindowState={props.publishedWindowState}
        hasRequirements={props.hasCoverageRequirements}
        coverageLinkLabel={showCoverage ? coverageTitle : null}
      />
      <TeamHoursCard
        title={teamSectionTitle("Hours", periodName)}
        rows={hours}
        weekStarts={periodWeekStarts(dateKeys)}
        nameOf={(empId) => nameById.get(empId) ?? "Someone"}
      />
      {published ? (
        <div
          data-testid="team-published"
          className="dg-tabular-nums"
          style={{
            alignItems: "center",
            color: "var(--dg-color-text-muted)",
            display: "flex",
            fontSize: 13,
            gap: 8,
            padding: "0 2px",
          }}
        >
          <CalendarCheck size={15} aria-hidden style={{ color: "var(--dg-color-success)" }} />
          <span style={{ flex: 1, minWidth: 0 }}>{published}</span>
          {isSuperAdmin ? (
            <FootLink href="/settings?section=org-activity">Activity log</FootLink>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
