"use client";

import { useAuth } from "@/components/AuthProvider";
import { useCallback, useMemo } from "react";
import { CalendarCheck } from "lucide-react";
import { addDaysToIsoDate, getIsoDateInTimeZone } from "@dubgrid/schedule-core";
import {
  DEFAULT_ORGANIZATION_LABELS,
  peopleRequestsWaitingOn,
  singularLabelNoun,
} from "@dubgrid/domain";
import { useQuery } from "@tanstack/react-query";
import { fetchPeopleProfileChangeRequests } from "@/features/account/client";
import { queryKeys } from "@/lib/query-keys";
import type { ShiftRecordLookups } from "@/lib/shift-records";
import { formatDateKey, getEmployeeDisplayName } from "@/lib/utils";
import type { ShiftRequest } from "@/types";
import type { DashboardContentProps } from "../DashboardContentProps";
import { describeHomePeriod } from "../home/homeCardModel";
import CoverageByAreaCard from "./CoverageByAreaCard";
import ShortShiftsCard, { UPCOMING_SHORT_TITLE } from "./ShortShiftsCard";
import TeamHoursCard from "./TeamHoursCard";
import TeamNeedsYouCard from "./TeamNeedsYouCard";
import { type DayDetail, buildDayDetails } from "./teamDayModel";
import { FootLink } from "./TeamParts";
import {
  formatLastPublished,
  hoursByWeek,
  periodWeekStarts,
  describeRequestMeta,
  describeSwapMeta,
  requestShiftName,
  teamSectionTitle,
} from "./teamModel";

export type TeamRole = "super-admin" | "admin";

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
  const { user } = useAuth();
  const isSuperAdmin = role === "super-admin";
  const canAnswer = isSuperAdmin || permissions.canApproveShiftRequests;
  const canAnswerPeople = isSuperAdmin || permissions.canManageEmployees;
  const peopleRequestsQuery = useQuery({
    queryKey: queryKeys.org.peopleChangeRequests(org.id, "pending"),
    queryFn: async () => (await fetchPeopleProfileChangeRequests(org.id, "pending")).requests,
    enabled: part === "needs-you" && canAnswerPeople,
  });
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

  // Plain names: the row ends with the area.
  const shiftLabelById = useMemo(
    () => new Map(props.shiftCategories.map((shift) => [shift.id, shift.name])),
    [props.shiftCategories],
  );
  const areaNameById = useMemo(
    () => new Map(focusAreas.map((area) => [area.id, area.name])),
    [focusAreas],
  );
  const nameById = useMemo(
    () =>
      new Map(
        props.employees.map((emp) => [
          emp.id,
          emp.id === props.currentEmpId ? "You" : getEmployeeDisplayName(emp),
        ]),
      ),
    [props.employees, props.currentEmpId],
  );
  const personOf = useMemo(() => {
    const byId = new Map(
      props.employees.map((emp) => [emp.id, { ...emp, fullName: getEmployeeDisplayName(emp) }]),
    );
    return (empId: string) => byId.get(empId) ?? { id: empId };
  }, [props.employees]);
  const requestMetaOf = useCallback(
    (request: ShiftRequest) => {
      const area =
        request.requesterFocusAreaId == null
          ? null
          : (areaNameById.get(request.requesterFocusAreaId) ?? null);
      const shiftNameOf = (party: "requester" | "target") =>
        requestShiftName(request, props.assignmentNameMap, shiftLabelById, party);
      return (
        describeSwapMeta(request, shiftNameOf, area, todayKey) ??
        describeRequestMeta(request.requesterShiftDate, shiftNameOf("requester"), area)
      );
    },
    [areaNameById, props.assignmentNameMap, shiftLabelById, todayKey],
  );
  const hours = useMemo(
    () => hoursByWeek(props.currentHours, dateKeys),
    [props.currentHours, dateKeys],
  );

  const weekStarts = useMemo(() => periodWeekStarts(dateKeys), [dateKeys]);
  const lookups = useMemo<ShiftRecordLookups>(
    () => ({
      assignmentById: props.assignmentById,
      shiftById: new Map(props.shiftCategories.map((shift) => [shift.id, shift])),
      jobById: new Map(props.jobs.map((job) => [job.id, job])),
      focusAreaById: new Map(focusAreas.map((area) => [area.id, area])),
      absenceById: props.absenceTypeById,
    }),
    [props.assignmentById, props.shiftCategories, props.jobs, props.absenceTypeById, focusAreas],
  );
  const detailsOf = useMemo(() => {
    const weekDates = weekStarts.flatMap((start) =>
      Array.from({ length: 7 }, (_, offset) => addDaysToIsoDate(start, offset)),
    );
    const cache = new Map<string, ReadonlyMap<string, DayDetail>>();
    return (empId: string) => {
      let details = cache.get(empId);
      if (!details) {
        details = buildDayDetails(empId, props.allShifts, weekDates, lookups, timeZone);
        cache.set(empId, details);
      }
      return details;
    };
  }, [weekStarts, props.allShifts, lookups, timeZone]);

  if (part === "needs-you") {
    return (
      <TeamNeedsYouCard
        requests={canAnswer ? props.shiftRequests.pendingApproval : []}
        peopleRequests={
          canAnswerPeople
            ? peopleRequestsWaitingOn(peopleRequestsQuery.data ?? [], {
                userId: user?.id ?? null,
                canManageEmployees: permissions.canManageEmployees,
                isSuperAdmin,
              })
            : []
        }
        timeZone={timeZone}
        draftTotal={props.draftNewCount + props.draftModifiedCount + props.draftDeletedCount}
        orgId={org.id}
        currentEmpId={props.currentEmpId}
        requestMetaOf={requestMetaOf}
        personOf={personOf}
        onResolve={canAnswer ? props.shiftRequests.resolve : undefined}
      />
    );
  }

  const publisherName =
    props.publishHistory?.publishedBy != null && props.publishHistory.publishedBy === user?.id
      ? "you"
      : (props.publishHistory?.publishedByName ?? null);
  const published = props.publishHistory
    ? formatLastPublished(props.publishHistory.publishedAt, publisherName, timeZone)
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
        title={UPCOMING_SHORT_TITLE}
        openShifts={props.openShifts}
        todayKey={todayKey}
        publishedWindowState={props.publishedWindowState}
        hasRequirements={props.hasCoverageRequirements}
      />
      <TeamHoursCard
        title={teamSectionTitle("Hours", periodName)}
        rows={hours}
        weekStarts={weekStarts}
        nameOf={(empId) => nameById.get(empId) ?? "Someone"}
        personOf={personOf}
        detailsOf={detailsOf}
        todayKey={todayKey}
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
