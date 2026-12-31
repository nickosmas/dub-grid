import Link from "next/link";
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { toast } from "sonner";
import { useTheme } from "next-themes";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import type { DashboardContentProps } from "./DashboardContentProps";
import HomeSideCard from "./home/HomeSideCard";
import HomeShiftCard from "./home/HomeShiftCard";
import ScheduleChangesNotice from "./home/ScheduleChangesNotice";
import HomeStaffLists, { HomeNeedsYouList } from "./home/HomeStaffLists";
import { HomeWhoIsWorkingRow } from "./home/HomeWhoIsWorking";
import { homeDayWord, whoIsWorking } from "./home/homeWhoIsWorkingModel";
import HomeMonthGrid from "./home/HomeMonthGrid";
import ConfirmDialog from "@/components/ConfirmDialog";
import Modal from "@/components/Modal";
import {
  buildHomeMonthLegend,
  buildHomeMonthWeeks,
  monthName,
  type HomeMonthItem,
} from "./home/homeMonthModel";
import { formatHomeDay } from "./home/homeShiftCardModel";
import { buildHomeStaffLists } from "./home/homeStaffListsModel";
import {
  buildHomeShiftCard,
  defaultHomeCardDate,
  type HomeCardItem,
} from "./home/homeShiftCardModel";
import {
  buildHomeWeekRows,
  type HomeApprovedOutcome,
  type HomeWaitingMark,
  type HomeWeekItem,
} from "./home/homeWeekRows";
import {
  describeHomePeriod,
  formatHomeCardCaption,
  homePeriodStepLabel,
  toHomeWaitingMark,
} from "./home/homeCardModel";
import { Hint, MaybeHint } from "@/components/ui/hint";
import { RequestFace } from "@/components/shift-requests/RequestFace";
import { RequestsLoadError } from "@/components/shift-requests/RequestsLoadError";
import { hint } from "@/components/ui/hint.types";
import { buildRequestMarks } from "@/lib/request-marks";
import {
  describeSwapShifts,
  describeSwapSide,
  requestShiftHours,
  type SwapSide,
} from "@/lib/shift-request-rows";
import { useQuery } from "@tanstack/react-query";
import { fetchMyCorrectedDates, fetchScheduleActorNames } from "@/features/schedule/client";
import { queryKeys } from "@/lib/query-keys";
import { useShiftRequestStories } from "@/hooks/useShiftRequestStories";
import {
  approvedDayOutcome,
  approvedRequestOutcome,
  approvedShiftOutcomes,
} from "@/lib/approved-request-outcome";
import { formatCompactRangeLabel } from "@/lib/period-presets";
import {
  capitalizeFirst,
  DEFAULT_ORGANIZATION_LABELS,
  describeAcceptApproval,
  describeClaimApproval,
  describeShiftRequestMark,
  formatHomeDateLine,
  pickHomeGreeting,
  singularLabelNoun,
  splitHoursFigure,
} from "@dubgrid/domain";
import { resolveDayOffAbsenceType } from "@dubgrid/schedule-core";
import { EmptyState } from "@/components/EmptyState";
import type { ScheduleNoteMark } from "@/components/schedule-grid/noteDots";
import { scheduleNoteMarksBySegment, scheduleNoteMarksLabel } from "./dashboardScheduleNotes";
import { noteShiftOf } from "@/app/(app)/schedule/_lib/editor-session";
import {
  resolveCellChangeBadges,
  type CellChangeBadge,
} from "@/components/schedule-grid/cellChangeBadges";
import { Button } from "@/components/Button";
import { formatDateKey } from "@/lib/utils";
import { resolveShiftPillColors } from "@/lib/colors";
import { absenceStripeFill } from "@/lib/absence-stripes";
import { shouldShowJobOnGrid } from "@/lib/job-placement";
import { createAssignmentDefinitionIdByPairMap } from "@/lib/shift-job-segments";
import { toPublishedShiftMap } from "@/lib/schedule-cells";
import type { ShiftChange, ShiftChangeResolvers } from "@dubgrid/schedule-core";
import {
  buildShiftChangeResolvers,
  describeCellStateChange,
  formatShiftChangeWasText,
  publishChangeHasStates,
} from "@/lib/shift-change-web";
import {
  getCurrentTimeValueInTimeZone,
  getIsoDateInTimeZone,
  hasShiftRequestStarted,
  hasShiftStartedAtTimeRanges,
  splitPipeParts,
} from "@dubgrid/schedule-core";
import type { OpenShiftVisibility } from "@dubgrid/domain";
import { resolveAvatarSeed, type JobChipTone } from "@dubgrid/design-tokens";
import { isEmployeeEligibleForOpenShift } from "@/app/(app)/schedule/_lib/open-shifts";
import type {
  AbsenceType,
  AssignmentDefinition,
  Employee,
  FocusArea,
  JobDefinition,
  ScheduleCellInput,
  ScheduleCellStateEntry,
  ShiftCategory,
  ShiftJobSegment,
  ShiftMap,
  ShiftRequest,
  PublishChange,
} from "@/types";

type DashboardScheduleSegment = {
  assignment: AssignmentDefinition | null;
  backgroundColor: string;
  borderColor: string;
  chipLabel: string;
  dateKey: string;
  endTime: string | null;
  focusAreaId: number | null;
  focusAreaName: string | null;
  isAbsence: boolean;
  isGeneral: boolean;
  isMentored: boolean;
  jobAbbr: string | null;
  jobId: number | null;
  jobName: string | null;
  shiftAbbr: string | null;
  shiftId: number | null;
  /** The shift's lasting key (item 65a); null for an absence. */
  shiftKey: string | null;
  shiftName: string | null;
  sortTime: string;
  startTime: string | null;
  textColor: string;
  title: string;
  typeLabel: string | null;
};

type DashboardScheduleItem = {
  /** Resolved where the employee record is in hand, so a shiftmate with an
   *  account matches the color presence gives them. */
  avatarSeed: string;
  date: Date;
  dateKey: string;
  employeeId: string;
  employeeName: string;
  entry: ScheduleCellStateEntry;
  key: string;
  segment: DashboardScheduleSegment;
  segmentIndex: number;
  /** The change chip this pill carries, resolved the way the grid resolves it. */
  changeBadge: CellChangeBadge | null;
  isDeletedHistory: boolean;
  /** A removal the organization hides the details of (item 46f): "Shift removed" only. */
  removalHidden?: boolean;
  /** The older summary, for changes stored without their cell states. */
  previousLabel: string | null;
  /** The cell's change against its original, for the Was card. */
  previousChange: ShiftChange | null;
  /** The same change as one block of text, starting "Was", for one-line places. */
  previousText: string | null;
  /** This pill's schedule notes, by the one-half rule. */
  noteMarks: ScheduleNoteMark[];
  /** Every schedule note of the person's day, for the hero. */
  dayNoteMarks: ScheduleNoteMark[];
};

interface HomeConfirmation {
  title: string;
  message: string;
  confirmLabel: string;
  onConfirm: () => Promise<unknown>;
}

type AvailableShiftItem =
  | {
      date: Date;
      dateKey: string;
      id: string;
      kind: "pickup";
      /** Shown under the organization's Always setting though the viewer works then. */
      overlapsMine: boolean;
      request: ShiftRequest;
      subtitle: string;
      timeRange: string | null;
      title: string;
    }
  | {
      assignment: AssignmentDefinition | null;
      date: Date;
      dateKey: string;
      id: string;
      kind: "coverage";
      openShift: DashboardContentProps["openShifts"][number];
      overlapsMine: boolean;
      subtitle: string;
      timeRange: string | null;
      title: string;
    };

const NO_PUBLISHED_RANGES: NonNullable<DashboardContentProps["publishedDateRanges"]> = [];
// Padding lives inside the desktop scroll panes (not on the outer area) so the
// panes run edge-to-edge under the sticky header and to the bottom of the
// screen, while their scrollable content still has breathing room at the very
// top and bottom of the scroll. Scrolling slides content under the header.
const PANE_SCROLL_PADDING = 32;
// Horizontal inset inside the scroll panes so card borders/shadows clear the
// container's clipping edge (a vertical scroll container also clips the x-axis).
const PANE_SCROLL_GUTTER = 16;

export default function UserDashboard(props: DashboardContentProps) {
  const { resolvedTheme } = useTheme();
  const isDarkTheme = resolvedTheme === "dark";
  const {
    allShifts: scheduleShifts,
    assignmentById,
    currentEmpId,
    currentEmployee,
    currentHours,
    viewerHours,
    jobRankById,
    currentPeriodShifts: periodScheduleShifts,
    recentPublishedChanges = new Map(),
    publishedDateRanges = NO_PUBLISHED_RANGES,
    publishedAssignmentIdByPair,
    permissions,
    employees,
    focusAreas,
    isMobile,
    isTablet,
    jobs,
    openShifts,
    org,
    periodDates,
    scheduleNotes,
    indicatorTypes,
    shiftCategories,
    shiftRequests,
    absenceTypeById,
    viewMode,
    periodLabel,
    greetingName = null,
    team = null,
    needsYou = null,
    teamFigure = null,
    onPrevPeriod,
    onNextPeriod,
    onThisPeriod,
    onViewModeChange,
  } = props;
  // An editor's schedule arrives with drafts; the Home shows what staff see.
  const allShifts = useMemo(() => toPublishedShiftMap(scheduleShifts), [scheduleShifts]);
  const currentPeriodShifts = useMemo(
    () => toPublishedShiftMap(periodScheduleShifts),
    [periodScheduleShifts],
  );
  const isScheduleEditor = permissions.canEditShifts || permissions.canEditNotes;
  const now = useMinuteNow();
  // "Today" and the current clock are evaluated in the organization's timezone,
  // not the viewer's browser timezone, so the hero highlights the right day and
  // detects an in-progress shift correctly for staff in other timezones.
  const timeZone = org.timezone ?? null;
  const todayKey = getIsoDateInTimeZone(now, timeZone);
  // Managers keep a past day's edits and removals; staff see none (owner, #806).
  const showPastChanges = team != null;
  const nowMinutes = hhmmToMinutes(getCurrentTimeValueInTimeZone(now, timeZone));
  // Drawn once per visit, as on the phone, so the greeting holds still.
  const [greetingDraw] = useState(Math.random);
  const greetingHour = Math.floor(nowMinutes / 60);
  const homeGreeting = useMemo(
    () =>
      pickHomeGreeting({
        isoDate: todayKey,
        hour: greetingHour,
        timeZone,
        random: () => greetingDraw,
      }).greeting,
    [greetingDraw, greetingHour, timeZone, todayKey],
  );
  const periodStartKey = periodDates[0] ? formatDateKey(periodDates[0]) : "";
  const periodEndKey = periodDates[periodDates.length - 1]
    ? formatDateKey(periodDates[periodDates.length - 1])
    : "";
  const focusAreaById = useMemo(
    () => new Map(focusAreas.map((focusArea) => [focusArea.id, focusArea])),
    [focusAreas],
  );
  const shiftById = useMemo(
    () => new Map(shiftCategories.map((shift) => [shift.id, shift])),
    [shiftCategories],
  );
  const jobById = useMemo(() => new Map(jobs.map((job) => [job.id, job])), [jobs]);
  const employeeById = useMemo(
    () => new Map(employees.map((employee) => [employee.id, employee])),
    [employees],
  );
  const assignmentIdByPair = useMemo(
    () =>
      publishedAssignmentIdByPair ??
      createAssignmentDefinitionIdByPairMap([...assignmentById.values()], {
        includeArchived: true,
      }),
    [assignmentById, publishedAssignmentIdByPair],
  );
  const shiftChangeResolvers = useMemo(
    () =>
      buildShiftChangeResolvers({
        assignments: [...assignmentById.values()],
        shiftCategories,
        jobs,
        absenceTypes: [...absenceTypeById.values()],
        focusAreas,
      }),
    [assignmentById, shiftCategories, jobs, absenceTypeById, focusAreas],
  );
  const allScheduleItems = useMemo(
    () =>
      buildScheduleItemsFromShiftMap({
        absenceTypeById,
        assignmentById,
        assignmentIdByPair,
        currentPeriodShifts,
        recentPublishedChanges,
        employeeById,
        focusAreaById,
        jobById,
        shiftById,
        isDarkTheme,
        scheduleNotes,
        isScheduleEditor,
        shiftChangeResolvers,
        todayKey,
        showPastChanges,
      }),
    [
      todayKey,
      showPastChanges,
      absenceTypeById,
      assignmentById,
      assignmentIdByPair,
      currentPeriodShifts,
      employeeById,
      focusAreaById,
      jobById,
      recentPublishedChanges,
      shiftById,
      isDarkTheme,
      scheduleNotes,
      isScheduleEditor,
      shiftChangeResolvers,
    ],
  );
  const myScheduleItems = useMemo(
    () => (currentEmpId ? allScheduleItems.filter((item) => item.employeeId === currentEmpId) : []),
    [allScheduleItems, currentEmpId],
  );
  // The hero highlights your current/next shift, which can fall outside the
  // period being browsed (e.g. next week). Build its candidate pool from the
  // wider, forward-looking `allShifts` window (see HERO_LOOKAHEAD_DAYS in
  // DashboardView), anchored to today, so it never falls back to a past shift.
  const upcomingAllItems = useMemo(
    () =>
      buildScheduleItemsFromShiftMap({
        absenceTypeById,
        assignmentById,
        assignmentIdByPair,
        currentPeriodShifts: allShifts,
        recentPublishedChanges,
        employeeById,
        focusAreaById,
        jobById,
        shiftById,
        isDarkTheme,
        scheduleNotes,
        isScheduleEditor,
        shiftChangeResolvers,
        todayKey,
        showPastChanges,
      }).filter((item) => item.dateKey >= todayKey && !item.isDeletedHistory),
    [
      absenceTypeById,
      allShifts,
      assignmentById,
      assignmentIdByPair,
      employeeById,
      focusAreaById,
      jobById,
      recentPublishedChanges,
      shiftById,
      todayKey,
      showPastChanges,
      isDarkTheme,
      scheduleNotes,
      isScheduleEditor,
      shiftChangeResolvers,
    ],
  );
  const heroItems = useMemo(
    () => (currentEmpId ? upcomingAllItems.filter((item) => item.employeeId === currentEmpId) : []),
    [upcomingAllItems, currentEmpId],
  );
  const hasScheduleItems = myScheduleItems.length > 0 || heroItems.length > 0;
  const weeklyHours = useMemo(
    () => viewerHours ?? currentHours.find((row) => row.empId === currentEmpId)?.totalHours ?? 0,
    [currentEmpId, currentHours, viewerHours],
  );
  const coverRequests = useMemo(
    () =>
      currentEmpId
        ? shiftRequests.myRequests
            .filter(
              (request) =>
                request.status === "open" &&
                request.targetEmpId === currentEmpId &&
                isDateInCurrentOrFutureRange(
                  getRelevantRequestDateKey(request, currentEmpId),
                  periodStartKey,
                  periodEndKey,
                  todayKey,
                ),
            )
            .sort(compareRequestsByDate)
        : [],
    [currentEmpId, periodEndKey, periodStartKey, shiftRequests.myRequests, todayKey],
  );
  const availableShiftItems = useMemo(
    () =>
      buildAvailableShiftItems({
        assignmentById,
        currentEmpId,
        currentEmployee,
        currentPeriodShifts,
        jobs,
        openPickups: shiftRequests.openPickups,
        openShifts,
        now,
        periodEndKey,
        periodStartKey,
        shiftById,
        shiftCategories,
        todayKey,
        timeZone: org.timezone ?? null,
        visibility: org.openShiftVisibility,
      }),
    [
      assignmentById,
      currentEmpId,
      currentEmployee,
      currentPeriodShifts,
      jobs,
      now,
      openShifts,
      org.openShiftVisibility,
      org.timezone,
      periodEndKey,
      periodStartKey,
      shiftById,
      shiftCategories,
      shiftRequests.openPickups,
      todayKey,
    ],
  );

  const homePeriodStart = periodDates[0] ? formatDateKey(periodDates[0]) : todayKey;
  const homePeriodEnd = periodDates.length
    ? formatDateKey(periodDates[periodDates.length - 1])
    : todayKey;
  const correctedDatesQuery = useQuery({
    queryKey: [
      ...queryKeys.shifts.all(org.id),
      "my-corrected-dates",
      homePeriodStart,
      homePeriodEnd,
    ],
    queryFn: () => fetchMyCorrectedDates(org.id, homePeriodStart, homePeriodEnd),
    enabled: Boolean(currentEmpId) && homePeriodStart <= todayKey,
    staleTime: 60_000,
  });
  const correctedDatesFailed = correctedDatesQuery.isError && !correctedDatesQuery.data;
  useEffect(() => {
    if (!correctedDatesFailed) return;
    toast.error("Couldn't load which days were corrected. Refresh to see them.", {
      id: "corrections-load",
    });
  }, [correctedDatesFailed]);
  const correctedDates = useMemo(
    () => new Set(correctedDatesQuery.data ?? []),
    [correctedDatesQuery.data],
  );
  const { requestResultForShift, departedShiftsFor } = useShiftRequestStories(
    org.id,
    { startDate: periodStartKey, endDate: periodEndKey },
    timeZone,
  );
  const homeRows = useMemo(() => {
    const absenceNameById = new Map(
      [...absenceTypeById.values()].map((absence) => [
        absence.id,
        absence.name ?? absence.label ?? "",
      ]),
    );
    const items: HomeWeekItem[] = myScheduleItems.map((item) => ({
      dateKey: item.dateKey,
      isAbsence: item.segment.isAbsence,
      absenceTypeId:
        item.segment.isAbsence && item.segment.startTime == null
          ? (item.entry.absenceTypeId ?? null)
          : null,
      title: item.segment.title,
      jobName: item.segment.isAbsence ? null : item.segment.jobName,
      jobTone: jobToneOf(item.segment),
      focusAreaName: item.segment.isAbsence ? null : item.segment.focusAreaName,
      startTime: item.segment.startTime,
      endTime: item.segment.endTime,
      sortTime: item.segment.sortTime,
      shiftKey: item.segment.shiftKey,
      isDeletedHistory: item.isDeletedHistory,
      removalHidden: item.removalHidden,
      changeKind:
        item.changeBadge?.kind === "new"
          ? "new"
          : item.changeBadge?.kind === "deleted"
            ? "deleted"
            : item.changeBadge
              ? "modified"
              : null,
      hasNotes: item.noteMarks.length > 0,
      noteCount: item.noteMarks.length,
      noteMarks: item.noteMarks,
    }));
    const approvedByDate = new Map<string, HomeApprovedOutcome>();
    if (currentEmpId) {
      for (const [key, change] of recentPublishedChanges) {
        if (!key.startsWith(`${currentEmpId}_`)) continue;
        const outcome = approvedDayOutcome(change, () => null);
        if (outcome) approvedByDate.set(change.date, { label: outcome.label, kind: outcome.kind });
      }
    }
    const waitingByDate = new Map<string, HomeWaitingMark[]>();
    const marks = buildRequestMarks(shiftRequests.requests);
    const describeWouldGet = (state: {
      segments: Array<{ shiftId: number | null }>;
      customStartTime: string | null;
      customEndTime: string | null;
    }) => {
      const shift =
        state.segments[0]?.shiftId != null
          ? shiftCategories.find((item) => item.id === state.segments[0].shiftId)
          : undefined;
      if (!shift) return null;
      return {
        title: shift.name,
        startTime: state.customStartTime ?? shift.startTime ?? null,
        endTime: state.customEndTime ?? shift.endTime ?? null,
      };
    };
    for (const dateKey of periodDates.map(formatDateKey)) {
      const cellMarks = currentEmpId ? marks.byCell.get(`${currentEmpId}_${dateKey}`) : undefined;
      if (cellMarks?.length) {
        waitingByDate.set(
          dateKey,
          cellMarks.map((mark) => toHomeWaitingMark(mark, describeWouldGet)),
        );
      }
    }
    return buildHomeWeekRows({
      dateKeys: periodDates.map(formatDateKey),
      todayKey,
      items,
      absenceNameById,
      dayOffAbsenceTypeId:
        resolveDayOffAbsenceType(org.coverageRuleConfig, [...absenceTypeById.values()])?.absenceType
          .id ?? null,
      person: currentEmployee ?? null,
      approvedByDate,
      resultForShift: (_dateKey, shiftKey) =>
        currentEmpId ? requestResultForShift(currentEmpId, shiftKey) : null,
      departedResultFor: (dateKey, shiftKey) =>
        currentEmpId
          ? (departedShiftsFor(currentEmpId, dateKey).find((entry) => entry.shiftKey === shiftKey)
              ?.lines ?? null)
          : null,
      waitingByDate,
      correctedDates,
      showPastChanges,
    });
  }, [
    absenceTypeById,
    correctedDates,
    showPastChanges,
    currentEmpId,
    currentEmployee,
    departedShiftsFor,
    myScheduleItems,
    org.coverageRuleConfig,
    periodDates,
    recentPublishedChanges,
    requestResultForShift,
    shiftCategories,
    shiftRequests.allRequests,
    todayKey,
  ]);
  // The card's pool: the browsed period, plus the days ahead it can open on.
  const homeCardItems = useMemo(() => {
    const seen = new Set<string>();
    const pool: HomeCardItem<ShiftChange | null, ScheduleNoteMark>[] = [];
    for (const item of [...allScheduleItems, ...upcomingAllItems]) {
      if (seen.has(item.key)) continue;
      seen.add(item.key);
      pool.push({
        key: item.key,
        employeeId: item.employeeId,
        employeeUserId: employeeById.get(item.employeeId)?.userId ?? null,
        employeeAvatarColor: employeeById.get(item.employeeId)?.avatarColor ?? null,
        employeeName: item.employeeName,
        dateKey: item.dateKey,
        isAbsence: item.segment.isAbsence,
        absenceTypeId:
          item.segment.isAbsence && item.segment.startTime == null
            ? (item.entry.absenceTypeId ?? null)
            : null,
        title: item.segment.title,
        startTime: item.segment.startTime,
        endTime: item.segment.endTime,
        sortTime: item.segment.sortTime,
        shiftId: item.segment.shiftId,
        shiftKey: item.segment.shiftKey,
        focusAreaId: item.segment.focusAreaId,
        focusAreaName: item.segment.focusAreaName,
        jobName: item.segment.jobName,
        jobTone: jobToneOf(item.segment),
        jobRank: item.segment.jobId != null ? (jobRankById?.get(item.segment.jobId) ?? null) : null,
        employeeSeniority: employeeById.get(item.employeeId)?.seniority ?? null,
        isMentored: item.segment.isMentored,
        isGeneral: item.segment.isGeneral,
        isDeletedHistory: item.isDeletedHistory,
        removalHidden: item.removalHidden,
        changeKind:
          item.changeBadge?.kind === "new"
            ? "new"
            : item.changeBadge?.kind === "deleted"
              ? "deleted"
              : item.changeBadge
                ? "modified"
                : null,
        previous: item.previousChange,
        previousText:
          !item.previousChange && showsPreviousLabel(item) ? `Was ${item.previousLabel}` : null,
        notes: item.noteMarks,
      });
    }
    return pool;
  }, [allScheduleItems, employeeById, jobRankById, upcomingAllItems]);
  const [pickedDate, setPickedDate] = useState<string | null>(null);
  const periodDateKeys = useMemo(() => periodDates.map(formatDateKey), [periodDates]);
  // The card opens on the current or next shift; a day someone picks, past
  // days included, shows in full.
  const cardIsPicked = Boolean(pickedDate && periodDateKeys.includes(pickedDate));
  const cardDate =
    pickedDate && cardIsPicked
      ? pickedDate
      : defaultHomeCardDate(homeCardItems, currentEmpId, todayKey, nowMinutes);
  // The card's day: an approved request's outcome and who approved it (57b).
  const cardOutcome = useMemo(() => {
    if (!currentEmpId) return null;
    const change = recentPublishedChanges.get(`${currentEmpId}_${cardDate}`);
    if (!change) return null;
    const outcome = approvedRequestOutcome(change, () => null);
    if (!outcome) return null;
    const approverId =
      "publishedBy" in change
        ? ((change as { publishedBy?: string | null }).publishedBy ?? null)
        : null;
    return {
      label: outcome.label,
      kind: outcome.kind,
      approverId,
      byShiftKey: approvedShiftOutcomes(change),
    };
  }, [cardDate, currentEmpId, recentPublishedChanges]);
  const actorIds = useMemo(() => {
    const ids = new Set<string>();
    for (const range of publishedDateRanges) {
      if (range.publishedBy && range.startDate <= cardDate && cardDate <= range.endDate) {
        ids.add(range.publishedBy);
      }
    }
    if (cardOutcome?.approverId) ids.add(cardOutcome.approverId);
    return [...ids].sort();
  }, [cardDate, cardOutcome, publishedDateRanges]);
  const actorNamesQuery = useQuery({
    queryKey: [...queryKeys.shifts.all(org.id), "home-card-actor-names", actorIds],
    queryFn: () => fetchScheduleActorNames({ ids: actorIds, orgId: org.id }),
    enabled: actorIds.length > 0,
    staleTime: 5 * 60_000,
  });
  // The viewer's own publish or approval reads "by you".
  const viewerUserId = currentEmployee?.userId ?? null;
  const actorNames = useMemo(() => {
    const names = new Map(Object.entries(actorNamesQuery.data?.names ?? {}));
    if (viewerUserId) names.set(viewerUserId, "you");
    return names;
  }, [actorNamesQuery.data, viewerUserId]);
  const homeCard = useMemo(
    () =>
      buildHomeShiftCard({
        dateKey: cardDate,
        hideDone: !cardIsPicked,
        todayKey,
        nowMinutes,
        viewerId: currentEmpId,
        items: homeCardItems,
        absenceNameById: new Map(
          [...absenceTypeById.values()].map((absence) => [
            absence.id,
            absence.name ?? absence.label ?? "",
          ]),
        ),
        dayOffAbsenceTypeId:
          resolveDayOffAbsenceType(org.coverageRuleConfig, [...absenceTypeById.values()])
            ?.absenceType.id ?? null,
        person: currentEmployee ?? null,
        publishes: publishedDateRanges,
        nameById: actorNames,
        timeZone: org.timezone ?? null,
        areaLabel: capitalizeFirst(
          singularLabelNoun(org.focusAreaLabel || DEFAULT_ORGANIZATION_LABELS.focusArea),
        ),
        requests: shiftRequests.myRequests.map((request) => ({
          ...request,
          shiftLabel: formatRequestShiftLabel(request, shiftById),
          swapFor: describeSwapReturn(request, shiftById, todayKey),
        })),
        outcome: cardOutcome
          ? {
              label: cardOutcome.label,
              kind: cardOutcome.kind,
              approvedBy: cardOutcome.approverId
                ? (actorNames.get(cardOutcome.approverId) ?? null)
                : null,
              byShiftKey: cardOutcome.byShiftKey,
            }
          : null,
        resultForShift: currentEmpId
          ? (shiftKey, removed) =>
              removed
                ? (departedShiftsFor(currentEmpId, cardDate).find(
                    (entry) => entry.shiftKey === shiftKey,
                  )?.lines ?? null)
                : requestResultForShift(currentEmpId, shiftKey)
          : undefined,
      }),
    [
      absenceTypeById,
      actorNames,
      cardOutcome,
      departedShiftsFor,
      requestResultForShift,
      publishedDateRanges,
      org.timezone,
      org.focusAreaLabel,
      shiftRequests.myRequests,
      cardDate,
      cardIsPicked,
      currentEmpId,
      currentEmployee,
      homeCardItems,
      nowMinutes,
      org.coverageRuleConfig,
      shiftById,
      todayKey,
    ],
  );
  // Month (61f): the viewer's month in the shifts' own colors, and its legend.
  const isMonth = viewMode === "month";
  const [monthDayOpen, setMonthDayOpen] = useState(false);
  const [confirming, setConfirming] = useState<HomeConfirmation | null>(null);
  const monthItems = useMemo<HomeMonthItem[]>(
    () =>
      myScheduleItems.map((item) => ({
        key: item.key,
        dateKey: item.dateKey,
        isAbsence: item.segment.isAbsence,
        absenceTypeId:
          item.segment.isAbsence && item.segment.startTime == null
            ? (item.entry.absenceTypeId ?? null)
            : null,
        title: item.segment.title,
        startTime: item.segment.startTime,
        endTime: item.segment.endTime,
        sortTime: item.segment.sortTime,
        focusAreaName: item.segment.focusAreaName,
        fill: item.segment.backgroundColor,
        ink: item.segment.textColor,
        isDeletedHistory: item.isDeletedHistory,
        changeKind:
          item.changeBadge?.kind === "new"
            ? "new"
            : item.changeBadge?.kind === "deleted"
              ? "deleted"
              : item.changeBadge
                ? "modified"
                : null,
        noteMarks: item.isDeletedHistory ? [] : item.noteMarks,
      })),
    [myScheduleItems],
  );
  const monthAbsenceNames = useMemo(
    () =>
      new Map(
        [...absenceTypeById.values()].map((absence) => [
          absence.id,
          absence.name ?? absence.label ?? "",
        ]),
      ),
    [absenceTypeById],
  );
  const monthKey = periodStartKey || todayKey;
  const monthWeeks = useMemo(
    () =>
      isMonth
        ? buildHomeMonthWeeks({
            monthKey,
            todayKey,
            items: monthItems,
            absenceNameById: monthAbsenceNames,
          })
        : [],
    [isMonth, monthAbsenceNames, monthItems, monthKey, todayKey],
  );
  const nextShiftItem = homeCardItems
    .filter(
      (item) =>
        item.employeeId === currentEmpId &&
        !item.isAbsence &&
        !item.isDeletedHistory &&
        item.dateKey > todayKey,
    )
    .sort((a, b) => a.dateKey.localeCompare(b.dateKey) || a.sortTime.localeCompare(b.sortTime))[0];
  const monthLegend = isMonth
    ? {
        heading: `In ${monthName(monthKey)}`,
        rows: buildHomeMonthLegend({
          monthKey,
          items: monthItems,
          absenceNameById: monthAbsenceNames,
        }),
        next: nextShiftItem
          ? [
              formatHomeDay(nextShiftItem.dateKey),
              nextShiftItem.title,
              nextShiftItem.focusAreaName?.trim(),
            ]
              .filter(Boolean)
              .join(" · ")
          : null,
      }
    : null;
  const homeShiftCount = myScheduleItems.filter(
    (item) => !item.isDeletedHistory && !item.segment.isAbsence,
  ).length;

  // A manager with nothing of their own to show: no card, only their team
  // (owner, 2026-12-01, item 61d).
  const teamPeriodName = describeHomePeriod(viewMode, periodStartKey, periodEndKey, todayKey);
  const teamPeriodDates = formatCompactRangeLabel({
    startDate: periodStartKey,
    endDate: periodEndKey,
  });
  const requestsLoadError = shiftRequests.error ? (
    <RequestsLoadError
      hasRequests={shiftRequests.requests.length > 0}
      onRetry={shiftRequests.refetch}
    />
  ) : null;
  const teamOnly = team ? (
    <div
      data-testid="user-dashboard-team-only"
      style={{
        display: "flex",
        flex: 1,
        flexDirection: "column",
        gap: "var(--dg-space-xl)",
        minHeight: 0,
        overflowY: isMobile || isTablet ? undefined : "auto",
        overscrollBehavior: "contain",
        paddingBottom: 20,
      }}
    >
      {requestsLoadError}
      {needsYou}
      {/* With no card, the period controls sit above the team. */}
      <div
        data-testid="user-dashboard-team-period"
        style={{ alignItems: "center", display: "flex", flexWrap: "wrap", gap: 8, paddingTop: 8 }}
      >
        <Hint content={hint(homePeriodStepLabel(viewMode, "previous"))}>
          <button
            type="button"
            aria-label="Go to previous period"
            className="dg-btn dg-btn-secondary"
            onClick={() => onPrevPeriod?.()}
            style={{ flexShrink: 0, height: 34, padding: 0, width: 34 }}
          >
            <ChevronLeft size={14} strokeWidth={2.5} aria-hidden />
          </button>
        </Hint>
        <Hint content={hint(homePeriodStepLabel(viewMode, "next"))}>
          <button
            type="button"
            aria-label="Go to next period"
            className="dg-btn dg-btn-secondary"
            onClick={() => onNextPeriod?.()}
            style={{ flexShrink: 0, height: 34, padding: 0, width: 34 }}
          >
            <ChevronRight size={14} strokeWidth={2.5} aria-hidden />
          </button>
        </Hint>
        {todayKey >= periodStartKey && todayKey <= periodEndKey ? null : (
          <button
            type="button"
            className="dg-btn dg-btn-secondary"
            onClick={() => onThisPeriod?.()}
            style={{ height: 34 }}
          >
            Today
          </button>
        )}
        <div
          className="dg-tabular-nums"
          style={{
            color: "var(--dg-color-text-primary)",
            flex: "1 1 200px",
            fontSize: 15,
            fontWeight: 600,
          }}
        >
          {teamPeriodName}
          {/* The dates follow a name such as "These 2 weeks", never themselves. */}
          {teamPeriodName === teamPeriodDates ? null : (
            <span style={{ color: "var(--dg-color-text-muted)", fontWeight: 500 }}>
              {isMobile ? <br /> : " · "}
              {teamPeriodDates}
            </span>
          )}
        </div>
        <Link
          href="/schedule?view=day"
          className="dg-btn dg-btn-ghost"
          style={{
            alignItems: "center",
            display: "inline-flex",
            height: 34,
            // The label, not the button's hidden padding, meets the cards' edge.
            marginInline: -12,
            paddingInline: 12,
          }}
        >
          {"See who's working today"}
        </Link>
      </div>
      {team}
    </div>
  ) : null;

  if (!currentEmpId || !currentEmployee) {
    if (teamOnly) return teamOnly;
    // Impersonating or viewing applies someone's permissions to the team
    // member's own account, so there is no staff row to show here. Say that, rather than
    // telling a support engineer their account needs linking.
    const impersonating = permissions.isImpersonating;
    return (
      <section className="dg-card" data-testid="user-dashboard-unlinked">
        <div className="dg-card-body" style={{ padding: "18px" }}>
          <EmptyState
            size="inline"
            title={
              impersonating
                ? "No personal schedule"
                : "Your account isn't linked to a staff profile"
            }
            description={
              impersonating ? "Open Schedule to see everyone's shifts." : "Ask an Admin to link it."
            }
          />
        </div>
      </section>
    );
  }

  // Below the tablet breakpoint the dashboard stacks in normal flow and the
  // page scrolls. Above it, it becomes a viewport-locked two-pane layout: the
  // main column and the open-shifts rail each scroll on their own and the page
  // itself never scrolls.
  const stackLayout = isMobile || isTablet;

  const renderAskActions = (request: ShiftRequest) => (
    <>
      <AsyncActionButton
        label="Accept"
        onClick={() =>
          setConfirming({
            title:
              request.type === "swap"
                ? `Accept the swap with ${request.requesterName}?`
                : `Cover this shift for ${request.requesterName}?`,
            message: `${describeAskShifts(request, shiftById, todayKey)}. ${describeAcceptApproval({
              viewerCanApprove: permissions.canApproveShiftRequests,
              impersonating: permissions.isImpersonating,
              approvalRequired: org.requestsNeedApproval,
            })}`,
            confirmLabel: "Accept",
            onConfirm: () => shiftRequests.respond(request.id, currentEmpId, true),
          })
        }
        variant="primary"
      />
      <AsyncActionButton
        label="Decline"
        onClick={() => shiftRequests.respond(request.id, currentEmpId, false)}
        variant="secondary"
      />
    </>
  );

  // Staff answer the period's asks in Needs you, above the card. Month has no
  // list and a manager's holds only approvals, so there the card answers them.
  const asksListedAbove = new Set(isMonth || team ? [] : coverRequests.map((ask) => ask.id));
  const cardAsks = currentEmpId
    ? shiftRequests.myRequests.filter(
        (request) =>
          request.status === "open" &&
          request.targetEmpId === currentEmpId &&
          getRelevantRequestDateKey(request, currentEmpId) === cardDate &&
          !asksListedAbove.has(request.id),
      )
    : [];
  const cardAsk =
    cardAsks.length > 0 && currentEmpId ? (
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {cardAsks.map((request) => (
          <div
            key={request.id}
            data-testid="home-shift-card-ask"
            style={{
              alignItems: "center",
              border: "1px solid var(--dg-color-border)",
              borderRadius: 10,
              display: "flex",
              flexWrap: "wrap",
              gap: "10px 16px",
              justifyContent: "space-between",
              padding: 14,
            }}
          >
            <RequestFace
              person={{
                ...(employeeById.get(request.requesterEmpId) ?? { id: request.requesterEmpId }),
                name: request.requesterName,
              }}
              mark={describeShiftRequestMark(request)}
              size={36}
            />
            <div style={{ flex: "1 1 160px", minWidth: 0 }}>
              <div style={{ color: "var(--dg-color-text-primary)", fontSize: 14, fontWeight: 600 }}>
                {askTitle(request)}
              </div>
              <div
                className="dg-tabular-nums"
                style={{ color: "var(--dg-color-text-muted)", fontSize: 13 }}
              >
                {describeAskShifts(request, shiftById, todayKey)}
              </div>
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {renderAskActions(request)}
            </div>
          </div>
        ))}
      </div>
    ) : null;

  const shiftCard = (
    <HomeShiftCard
      card={homeCard}
      todayKey={todayKey}
      onCancelRequest={(requestId) =>
        currentEmpId ? shiftRequests.cancel(requestId, currentEmpId) : Promise.resolve(false)
      }
      renderNotes={(notes, where) => (
        <ScheduleNotesLine
          compact={where === "mate"}
          marks={notes as ScheduleNoteMark[]}
          indicatorTypes={indicatorTypes}
          testId={where === "mate" ? "home-shift-card-mate-notes" : "home-shift-card-notes"}
        />
      )}
      // In Month the card is a popup titled with the day: the popup is the card.
      bare={isMonth}
      ask={cardAsk}
      style={{ width: "100%" }}
    />
  );

  const staffListsModel = buildHomeStaffLists({
    viewerId: currentEmpId,
    open: availableShiftItems.map((item) => ({
      key: item.id,
      dateKey: item.dateKey,
      title: item.title,
      time: item.timeRange,
      detail: item.subtitle,
      sortTime: getAvailableShiftSortTime(item),
      payload: item,
    })),
    asks: coverRequests.map((request) => ({
      key: request.id,
      dateKey: getRelevantRequestDateKey(request, currentEmpId),
      requesterName: request.requesterName,
      requester: employeeById.get(request.requesterEmpId) ?? { id: request.requesterEmpId },
      type: request.type,
      shiftLabel: formatRequestShiftLabel(request, shiftById),
      time: formatRequestTimeRange(request),
      swap: request.type === "swap" ? describeAskShifts(request, shiftById, todayKey) : null,
      payload: request,
    })),
    own: shiftRequests.myRequests.map((request) => ({
      id: request.id,
      type: request.type,
      status: request.status,
      requesterEmpId: request.requesterEmpId,
      requesterShiftDate: request.requesterShiftDate,
      targetName: request.targetName,
      parentRequestId: request.parentRequestId,
      absenceTypeId: request.absenceTypeId,
      shiftLabel: formatRequestShiftLabel(request, shiftById),
      swapFor: describeSwapReturn(request, shiftById, todayKey),
    })),
  });
  const staffLists = (
    <HomeStaffLists
      stacked={stackLayout}
      lists={staffListsModel}
      renderOpenAction={(item) => {
        const volunteerInput =
          item.kind === "coverage"
            ? buildVolunteerInput(item.assignment, item.openShift.focusAreaId)
            : null;
        return (
          <AsyncActionButton
            disabled={item.overlapsMine || (item.kind === "coverage" && !volunteerInput)}
            disabledReason={
              item.overlapsMine
                ? "You already have a shift during that time"
                : "This open shift has no job set, so it can't be claimed yet"
            }
            label="Claim"
            onClick={() =>
              setConfirming({
                title: `Claim ${item.title} on ${formatHomeDay(item.dateKey)}?`,
                message: `${
                  item.kind === "pickup" && item.request.parentRequestId != null
                    ? "This shift was called off. "
                    : ""
                }${describeClaimApproval({
                  viewerCanApprove: permissions.canApproveShiftRequests,
                  posterApprovalCounts:
                    item.kind === "pickup" && item.request.parentRequestId == null,
                  impersonating: permissions.isImpersonating,
                  approvalRequired: org.requestsNeedApproval,
                })}`,
                confirmLabel: "Claim",
                onConfirm: () =>
                  item.kind === "pickup"
                    ? shiftRequests.claim(item.request.id, currentEmpId)
                    : volunteerInput
                      ? shiftRequests.volunteer(
                          currentEmpId,
                          item.dateKey,
                          volunteerInput,
                          item.openShift.focusAreaId,
                        )
                      : Promise.resolve(false),
              })
            }
            variant="secondary"
          />
        );
      }}
      renderAskActions={renderAskActions}
    />
  );
  // A manager's own requests stay on the Home; open shifts are their team's
  // Short card, not a list to claim from (2026-12-14).
  const managerLists = team ? (
    <HomeStaffLists
      stacked={stackLayout}
      lists={{ ...staffListsModel, open: [] }}
      renderOpenAction={() => null}
      renderAskActions={renderAskActions}
    />
  ) : null;
  const teamHeading = (
    <h2
      data-testid="user-dashboard-team-heading"
      className="dg-tabular-nums"
      style={{
        color: "var(--dg-color-text-primary)",
        fontSize: 17,
        fontWeight: 600,
        margin: "8px 0 -4px",
      }}
    >
      Your team
      <span style={{ color: "var(--dg-color-text-muted)", fontWeight: 500 }}>
        {` · ${teamPeriodName}`}
        {teamPeriodName === teamPeriodDates ? null : ` · ${teamPeriodDates}`}
      </span>
    </h2>
  );
  // What waits on you opens the Home: a manager's queue, or teammates' asks.
  const needsYouFirst = (
    <>
      {requestsLoadError}
      {team ? (
        needsYou
      ) : (
        <HomeNeedsYouList asks={staffListsModel.asks} renderAskActions={renderAskActions} />
      )}
      {confirming ? (
        <ConfirmDialog
          title={confirming.title}
          message={confirming.message}
          confirmLabel={confirming.confirmLabel}
          variant="info"
          onConfirm={async () => {
            await confirming.onConfirm();
            setConfirming(null);
          }}
          onCancel={() => setConfirming(null)}
        />
      ) : null}
    </>
  );

  const periodStartKeyForCard = periodDates[0] ? formatDateKey(periodDates[0]) : todayKey;
  const periodEndKeyForCard = periodDates.length
    ? formatDateKey(periodDates[periodDates.length - 1])
    : todayKey;
  const periodHoldsToday = todayKey >= periodStartKeyForCard && todayKey <= periodEndKeyForCard;
  // Who else works, as a row opening the Schedule: the Home lists nobody.
  const periodPeople = whoIsWorking(
    homeCardItems,
    periodStartKeyForCard,
    periodEndKeyForCard,
    currentEmpId,
  );
  const periodWho =
    periodPeople.length > 0 ? (
      <HomeWhoIsWorkingRow
        title={`${periodEndKeyForCard < todayKey ? "Who worked" : "Who's working"} ${periodLabel}`}
        people={periodPeople}
        href={`/schedule?date=${periodHoldsToday ? todayKey : periodStartKeyForCard}`}
      />
    ) : null;
  // A day with nothing of yours reads as the empty period does, filling the
  // height the lists leave, with who works it (owner, 2026-12-08).
  const dayWord = homeDayWord(cardDate, todayKey);
  const dayEmpty = !isMonth && homeCard.kind === "empty" && homeCard.requests.length === 0;
  const dayPeople = dayEmpty ? whoIsWorking(homeCardItems, cardDate, cardDate, currentEmpId) : [];
  const dayEmptyState = dayEmpty ? (
    <EmptyState
      data-testid="home-day-empty"
      icon={<CalendarDays size={24} />}
      title={`Nothing scheduled ${dayWord}`}
      description={homeCard.summary?.line}
      action={
        dayPeople.length > 0 ? (
          <HomeWhoIsWorkingRow
            title={cardDate < todayKey ? `Who worked ${dayWord}` : `Who's working ${dayWord}`}
            people={dayPeople}
            href={`/schedule?view=day&date=${cardDate}`}
          />
        ) : null
      }
      style={{ minHeight: 320, width: "100%" }}
    />
  ) : null;
  const hoursFigure = splitHoursFigure(weeklyHours);
  const sideCard = (
    <HomeSideCard
      dateLine={formatHomeDateLine(todayKey, "long")}
      greeting={homeGreeting}
      name={greetingName}
      periodLabel={describeHomePeriod(
        viewMode,
        periodStartKeyForCard,
        periodEndKeyForCard,
        todayKey,
      )}
      hoursWhole={hoursFigure.whole}
      hoursRest={hoursFigure.rest}
      hoursLabel={`${hoursFigure.whole}${hoursFigure.rest === "h" ? "" : hoursFigure.rest.slice(0, -1)} hours scheduled`}
      caption={formatHomeCardCaption(
        homeShiftCount,
        viewMode,
        periodStartKeyForCard,
        periodEndKeyForCard,
        todayKey,
      )}
      rows={homeRows}
      isCurrentPeriod={periodHoldsToday}
      viewMode={viewMode}
      isDark={isDarkTheme}
      stacked={stackLayout}
      onPrev={() => onPrevPeriod?.()}
      onNext={() => onNextPeriod?.()}
      onThisWeek={() => onThisPeriod?.()}
      pickedDate={cardDate}
      todayKey={todayKey}
      onPickDate={setPickedDate}
      onViewModeChange={onViewModeChange}
      legend={monthLegend}
      team={teamFigure}
      indicatorTypes={indicatorTypes}
    />
  );

  // Nothing scheduled at all: no card and the empty state filling the page,
  // with the shifts to take and requests still under it (owner, 2026-12-02).
  // Only on a period holding today: one stepped to keeps the card and its
  // arrows, so an empty period never leaves the way back off the page.
  const changesNotice = <ScheduleChangesNotice orgId={org.id} timeZone={timeZone} />;
  if (!hasScheduleItems && teamOnly) return teamOnly;
  if (!hasScheduleItems && periodDateKeys.includes(todayKey)) {
    return (
      <div
        data-testid="user-dashboard-me-layout"
        style={{
          display: "flex",
          flex: 1,
          flexDirection: "column",
          gap: "var(--dg-space-xl)",
          minHeight: 0,
          overflowY: stackLayout ? undefined : "auto",
          overscrollBehavior: "contain",
          paddingBottom: 20,
        }}
      >
        {needsYouFirst}
        {changesNotice}
        <ScheduleEmptyState
          isMobile={isMobile}
          periodLabel={periodLabel}
          action={periodWho}
          style={{
            flex: 1,
            minHeight: stackLayout
              ? "calc(100dvh - var(--dg-app-shell-header-height) - 48px)"
              : 320,
          }}
        />
        {staffLists}
      </div>
    );
  }

  const mainContent = isMonth ? (
    <>
      {needsYouFirst}
      {changesNotice}
      <HomeMonthGrid
        style={{ flex: 1 }}
        title={monthName(monthKey)}
        year={monthKey.slice(0, 4)}
        weeks={monthWeeks}
        indicatorTypes={indicatorTypes}
        isDark={isDarkTheme}
        onPickDay={(dateKey) => {
          setPickedDate(dateKey);
          setMonthDayOpen(true);
        }}
      />
      {monthDayOpen ? (
        <Modal
          title={formatHomeDay(cardDate)}
          onClose={() => setMonthDayOpen(false)}
          style={{
            maxWidth: "calc(100vw - 32px)",
            minWidth: "min(480px, calc(100vw - 32px))",
            width: 720,
          }}
        >
          {shiftCard}
        </Modal>
      ) : null}
    </>
  ) : (
    <>
      {changesNotice}
      {needsYouFirst}
      {dayEmptyState ?? shiftCard}
      {team ? (
        <>
          {managerLists}
          {teamHeading}
          {team}
        </>
      ) : (
        staffLists
      )}
    </>
  );

  return (
    <div
      data-testid="user-dashboard-me-layout"
      style={
        stackLayout
          ? { display: "flex", flexDirection: "column", gap: "var(--dg-space-xl)" }
          : { display: "flex", flex: 1, gap: "var(--dg-space-xl)", minHeight: 0 }
      }
    >
      {stackLayout ? (
        <>
          {sideCard}
          <div
            data-testid="user-dashboard-content-grid"
            style={{ display: "flex", flexDirection: "column", gap: "var(--dg-space-xl)" }}
          >
            {mainContent}
          </div>
        </>
      ) : (
        <>
          <div
            data-testid="user-dashboard-card-pane"
            style={{
              display: "flex",
              flexDirection: "column",
              flexShrink: 0,
              minHeight: 0,
              paddingBottom: 20,
              paddingTop: 8,
            }}
          >
            {sideCard}
          </div>
          <div
            className="dg-no-scrollbar"
            data-testid="user-dashboard-main-pane"
            style={{
              flex: 1,
              minHeight: 0,
              minWidth: 0,
              overflowY: "auto",
              overscrollBehavior: "contain",
              marginLeft: -PANE_SCROLL_GUTTER,
              paddingLeft: PANE_SCROLL_GUTTER,
              paddingRight: PANE_SCROLL_GUTTER,
              scrollbarWidth: "none",
            }}
          >
            {/* An inner block flex column so children keep their natural
                height; the scroll container itself must not be the flex
                parent, or its children shrink to fit instead of overflowing. */}
            <div
              data-testid="user-dashboard-content-grid"
              style={{
                boxSizing: "border-box",
                display: "flex",
                flexDirection: "column",
                gap: "var(--dg-space-xl)",
                // Month fills the page: its weeks share the pane's height,
                // as an empty day does.
                minHeight: isMonth || dayEmpty ? "100%" : undefined,
                paddingBottom: isMonth ? 20 : PANE_SCROLL_PADDING,
                paddingTop: 8,
              }}
            >
              {mainContent}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function useMinuteNow(): Date {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    let timeoutId: number | undefined;

    function scheduleNextTick() {
      const current = new Date();
      const delay = 60_000 - current.getSeconds() * 1000 - current.getMilliseconds();
      timeoutId = window.setTimeout(
        () => {
          setNow(new Date());
          scheduleNextTick();
        },
        Math.max(250, delay),
      );
    }

    scheduleNextTick();

    return () => {
      if (timeoutId != null) {
        window.clearTimeout(timeoutId);
      }
    };
  }, []);

  return now;
}

function buildScheduleItemsFromShiftMap(input: {
  absenceTypeById: Map<number, AbsenceType>;
  assignmentById: Map<number, AssignmentDefinition>;
  assignmentIdByPair: Map<string, number>;
  currentPeriodShifts: ShiftMap;
  employeeById: Map<string, Employee>;
  focusAreaById: Map<number, FocusArea>;
  jobById: Map<number, JobDefinition>;
  shiftById: Map<number, { abbr?: string | null; name: string }>;
  isDarkTheme: boolean;
  recentPublishedChanges: Map<string, PublishChange>;
  scheduleNotes: DashboardContentProps["scheduleNotes"];
  isScheduleEditor: boolean;
  shiftChangeResolvers: ShiftChangeResolvers;
  /** Days before it are done: they carry no change and no removed shift. */
  todayKey: string;
  /** A manager still sees a past day's edits and removals, never "new". */
  showPastChanges: boolean;
}): DashboardScheduleItem[] {
  const items: DashboardScheduleItem[] = [];

  const entries = new Map(Object.entries(input.currentPeriodShifts));
  // Cells a publication removed have no shift-map row, so their last
  // published presentation is rebuilt here for the history line.
  const historyKeys = new Set<string>();
  const hiddenRemovals: string[] = [];
  for (const [key, change] of input.recentPublishedChanges) {
    if (change.kind !== "deleted" || entries.has(key)) continue;
    const removedDate = parseShiftMapKey(key)?.dateKey;
    if (removedDate && removedDate < input.todayKey && !input.showPastChanges) continue;
    if (change.detailsHidden) {
      hiddenRemovals.push(key);
      continue;
    }
    historyKeys.add(key);
    entries.set(key, {
      label: "",
      assignmentIds: change.from ?? [],
      isDraft: false,
      draftKind: null,
      publishedAssignmentDefinitionIds: [],
      publishedLabel: "",
      segments:
        change.fromSegments ??
        (change.fromState?.kind === "worked"
          ? (change.fromState.segments as ShiftJobSegment[])
          : []),
      absenceTypeId:
        change.fromAbsenceTypeId ??
        (change.fromState?.kind === "absence" ? change.fromState.absenceTypeId : null),
      customStartTime: change.fromCustomStart ?? null,
      customEndTime: change.fromCustomEnd ?? null,
    });
  }

  for (const [key, entry] of entries) {
    if (entry.isDelete) {
      continue;
    }

    const parsedKey = parseShiftMapKey(key);
    if (!parsedKey) {
      continue;
    }

    const employee = input.employeeById.get(parsedKey.employeeId);
    const employeeName = employee ? formatEmployeeName(employee) : "Staff";
    const avatarSeed = employee ? resolveAvatarSeed(employee) : parsedKey.employeeId;
    const date = new Date(`${parsedKey.dateKey}T00:00:00`);
    const absenceTypeId = entry.absenceTypeId ?? null;
    const recentChange = input.recentPublishedChanges.get(key) ?? null;
    const publishedChange =
      parsedKey.dateKey >= input.todayKey || (input.showPastChanges && recentChange?.kind !== "new")
        ? recentChange
        : null;
    const isDeletedHistory = historyKeys.has(key);
    const previousChange =
      publishedChange && !publishedChange.detailsHidden && publishChangeHasStates(publishedChange)
        ? describeCellStateChange(
            publishedChange.fromState,
            publishedChange.toState,
            parsedKey.dateKey,
            input.shiftChangeResolvers,
          )
        : null;
    const legacySummary =
      previousChange || publishedChange?.detailsHidden
        ? null
        : getPreviousChangeSummary({
            absenceTypeById: input.absenceTypeById,
            assignmentById: input.assignmentById,
            change: publishedChange,
            focusAreaById: input.focusAreaById,
            jobById: input.jobById,
            shiftById: input.shiftById,
          });
    const previousLabel = legacySummary;
    const previousText = previousChange ? formatShiftChangeWasText(previousChange) : null;

    const rawSegments = absenceTypeId != null ? [] : getWorkedSegments(entry);
    // A worked cell's absence for the rest of the day (item 45), its last item.
    // A removed cell's history line already names it in "Was ...".
    const restOfDayAbsenceTypeId =
      absenceTypeId == null && rawSegments.length > 0 && !isDeletedHistory
        ? (entry.restOfDayAbsenceTypeId ?? null)
        : null;
    const badges = resolveCellChangeBadges({
      entry: isDeletedHistory ? null : entry,
      publishChange: publishedChange,
      pillCount:
        absenceTypeId != null ? 1 : rawSegments.length + (restOfDayAbsenceTypeId != null ? 1 : 0),
      publishedAssignmentIdByPair: input.assignmentIdByPair,
      resolveAssignmentLabel: (assignmentId) => {
        const assignment = input.assignmentById.get(assignmentId);
        return assignment ? assignment.name || assignment.label : "?";
      },
      resolveAbsenceLabel: (id) => input.absenceTypeById.get(id)?.name ?? "?",
    });
    const badgeForPill = (index: number) => badges.pillBadges[index] ?? null;

    if (absenceTypeId != null) {
      const absence = input.absenceTypeById.get(absenceTypeId) ?? null;
      items.push({
        avatarSeed,
        date,
        dateKey: parsedKey.dateKey,
        employeeId: parsedKey.employeeId,
        employeeName,
        entry,
        key: `${key}:absence`,
        segment: buildAbsenceSegment(entry, absence, parsedKey.dateKey, input.isDarkTheme),
        segmentIndex: 0,
        changeBadge: badgeForPill(0),
        isDeletedHistory,
        previousLabel,
        previousChange,
        previousText,
        noteMarks: [],
        dayNoteMarks: [],
      });
      continue;
    }

    // A shift removed in the last publish keeps no notes.
    const marksBySegment = isDeletedHistory
      ? []
      : scheduleNoteMarksBySegment({
          notes: input.scheduleNotes,
          empId: parsedKey.employeeId,
          dateKey: parsedKey.dateKey,
          segments: rawSegments.map((rawSegment) => ({ shift: noteShiftOf(rawSegment) })),
          isScheduleEditor: input.isScheduleEditor,
        });
    const dayNoteMarks = marksBySegment.flat();

    rawSegments.forEach((rawSegment, segmentIndex) => {
      const segment = buildWorkedSegment({
        assignmentById: input.assignmentById,
        dateKey: parsedKey.dateKey,
        entry,
        focusAreaById: input.focusAreaById,
        jobById: input.jobById,
        rawSegment,
        segmentCount: rawSegments.length,
        segmentIndex,
        shiftById: input.shiftById,
        isDarkTheme: input.isDarkTheme,
      });

      if (!segment) {
        return;
      }

      items.push({
        avatarSeed,
        date,
        dateKey: parsedKey.dateKey,
        employeeId: parsedKey.employeeId,
        employeeName,
        entry,
        key: `${key}:${segmentIndex}`,
        segment,
        segmentIndex,
        changeBadge: badgeForPill(segmentIndex),
        isDeletedHistory,
        previousLabel,
        previousChange,
        previousText,
        noteMarks: marksBySegment[segmentIndex] ?? [],
        dayNoteMarks,
      });
    });

    if (restOfDayAbsenceTypeId != null) {
      const absence = input.absenceTypeById.get(restOfDayAbsenceTypeId) ?? null;
      items.push({
        avatarSeed,
        date,
        dateKey: parsedKey.dateKey,
        employeeId: parsedKey.employeeId,
        employeeName,
        entry,
        key: `${key}:rest-of-day-absence`,
        segment: buildAbsenceSegment(
          entry,
          absence,
          parsedKey.dateKey,
          input.isDarkTheme,
          entry.restOfDayAbsenceStartTime && entry.restOfDayAbsenceEndTime
            ? { start: entry.restOfDayAbsenceStartTime, end: entry.restOfDayAbsenceEndTime }
            : null,
        ),
        segmentIndex: rawSegments.length,
        changeBadge: badgeForPill(rawSegments.length),
        isDeletedHistory,
        previousLabel,
        previousChange,
        previousText,
        noteMarks: [],
        dayNoteMarks,
      });
    }
  }

  for (const key of hiddenRemovals) {
    const parsedKey = parseShiftMapKey(key);
    if (!parsedKey) continue;
    const employee = input.employeeById.get(parsedKey.employeeId);
    const entry: ScheduleCellStateEntry = {
      label: "",
      assignmentIds: [],
      isDraft: false,
      draftKind: null,
      publishedAssignmentDefinitionIds: [],
      publishedLabel: "",
    };
    items.push({
      avatarSeed: employee ? resolveAvatarSeed(employee) : parsedKey.employeeId,
      date: new Date(`${parsedKey.dateKey}T00:00:00`),
      dateKey: parsedKey.dateKey,
      employeeId: parsedKey.employeeId,
      employeeName: employee ? formatEmployeeName(employee) : "Staff",
      entry,
      key: `${key}:removed`,
      segment: buildAbsenceSegment(entry, null, parsedKey.dateKey, input.isDarkTheme),
      segmentIndex: 0,
      changeBadge: null,
      isDeletedHistory: true,
      removalHidden: true,
      previousLabel: null,
      previousChange: null,
      previousText: null,
      noteMarks: [],
      dayNoteMarks: [],
    });
  }

  // A day's change is told once, on its first changed item, rather than
  // repeated beside every shift of a double or its absence.
  const toldCells = new Set<string>();
  for (const item of items) {
    if (!item.previousChange || item.isDeletedHistory) continue;
    const cellKey = `${item.employeeId}_${item.dateKey}`;
    if (!showsPreviousLabel(item)) continue;
    if (toldCells.has(cellKey)) {
      item.previousChange = null;
      item.previousText = null;
    } else {
      toldCells.add(cellKey);
    }
  }

  return items.sort(compareScheduleItems);
}

function parseShiftMapKey(key: string): { employeeId: string; dateKey: string } | null {
  const splitIndex = key.indexOf("_");
  if (splitIndex <= 0) {
    return null;
  }

  return {
    employeeId: key.slice(0, splitIndex),
    dateKey: key.slice(splitIndex + 1),
  };
}

function getPreviousChangeSummary(input: {
  absenceTypeById: Map<number, AbsenceType>;
  assignmentById: Map<number, AssignmentDefinition>;
  change: PublishChange | null;
  focusAreaById: Map<number, FocusArea>;
  jobById: Map<number, JobDefinition>;
  shiftById: Map<number, { abbr?: string | null; name: string; focusAreaId?: number | null }>;
}): string | null {
  const change = input.change;
  if (!change || change.kind === "new") return null;
  if (change.fromAbsenceTypeId != null) {
    return input.absenceTypeById.get(change.fromAbsenceTypeId)?.name ?? "Away";
  }

  const summaries = (change.from ?? [])
    .map((assignmentId) => input.assignmentById.get(assignmentId) ?? null)
    .filter((assignment): assignment is AssignmentDefinition => assignment !== null)
    .map((assignment) => {
      // Shift, then focus area, then time, as every shift is named.
      const area =
        !assignment.isGeneral && assignment.focusAreaId != null
          ? (input.focusAreaById.get(assignment.focusAreaId)?.name ?? null)
          : null;
      return [assignment.name, area, formatAssignmentTimeRange(assignment)]
        .filter((part): part is string => Boolean(part))
        .join(" · ");
    });

  // A worked cell's absence for the rest of the day (item 45) ends the summary.
  const restOfDay =
    change.fromRestOfDayAbsenceTypeId != null
      ? `${input.absenceTypeById.get(change.fromRestOfDayAbsenceTypeId)?.name ?? "Absence"} for part of the day`
      : null;
  const withRestOfDay = (parts: string[]) =>
    [...parts, ...(restOfDay ? [restOfDay] : [])].join("; ");

  if (summaries.length > 0) return withRestOfDay(summaries);

  const previousSegments = change.fromState?.segments ?? [];
  const stateSummaries = previousSegments.map((segment) => {
    const shift = segment.shiftId != null ? (input.shiftById.get(segment.shiftId) ?? null) : null;
    const job = segment.jobId != null ? (input.jobById.get(segment.jobId) ?? null) : null;
    // Named as the assignment summaries above are: the focus area follows.
    const area =
      shift?.focusAreaId != null ? input.focusAreaById.get(shift.focusAreaId)?.name : undefined;
    const name = shift?.name ?? job?.name ?? "Shift";
    return area ? `${name} · ${area}` : name;
  });
  return stateSummaries.length > 0 ? withRestOfDay(stateSummaries) : null;
}

/** The colors the grid gives this shift and job; none when it has no assignment. */
function jobToneOf(segment: DashboardScheduleSegment): JobChipTone | null {
  return segment.assignment
    ? {
        backgroundColor: segment.backgroundColor,
        borderColor: segment.borderColor,
        textColor: segment.textColor,
      }
    : null;
}

function getWorkedSegments(entry: ScheduleCellStateEntry): Array<Partial<ShiftJobSegment>> {
  const explicitSegments = [...(entry.segments ?? [])].sort(
    (left, right) => (left.position ?? 0) - (right.position ?? 0),
  );

  if (explicitSegments.length > 0) {
    return explicitSegments;
  }

  return entry.assignmentIds.map((assignmentId, index) => ({
    assignmentId,
    position: index,
  }));
}

// "Was …" explains a chip; a pill the change left alone has nothing to explain.
function showsPreviousLabel(item: DashboardScheduleItem): boolean {
  if (item.previousChange?.kind === "none") return false;
  const hasPrevious = item.previousChange ? !!item.previousText : !!item.previousLabel;
  return hasPrevious && !!item.changeBadge && item.changeBadge.kind !== "new";
}

function buildAbsenceSegment(
  entry: ScheduleCellStateEntry,
  absence: AbsenceType | null,
  dateKey: string,
  isDarkTheme: boolean,
  /** The time an absence beside a shift covers (item 50d); none for a whole day. */
  times: { start: string; end: string } | null = null,
): DashboardScheduleSegment {
  const label = absence?.name ?? absence?.label ?? entry.label ?? "Away";
  const resolved = absence ? absenceStripeFill(absence.color, isDarkTheme) : null;
  return {
    assignment: null,
    backgroundColor: resolved?.background ?? "var(--dg-color-bg-secondary)",
    borderColor: resolved?.border ?? "var(--dg-color-border)",
    chipLabel: label,
    dateKey,
    endTime: times?.end ?? null,
    focusAreaId: null,
    focusAreaName: null,
    isAbsence: true,
    isGeneral: false,
    isMentored: false,
    jobAbbr: null,
    jobId: null,
    jobName: null,
    shiftAbbr: null,
    shiftId: null,
    shiftKey: null,
    shiftName: null,
    sortTime: times ? `${times.start}:00` : "99:99:99",
    startTime: times?.start ?? null,
    textColor: resolved?.text ?? "var(--dg-color-text-secondary)",
    title: label,
    typeLabel: "Absence",
  };
}

function buildWorkedSegment(input: {
  assignmentById: Map<number, AssignmentDefinition>;
  dateKey: string;
  entry: ScheduleCellStateEntry;
  focusAreaById: Map<number, FocusArea>;
  jobById: Map<number, JobDefinition>;
  rawSegment: Partial<ShiftJobSegment>;
  segmentCount: number;
  segmentIndex: number;
  shiftById: Map<number, { abbr?: string | null; name: string }>;
  isDarkTheme: boolean;
}): DashboardScheduleSegment | null {
  const assignmentId =
    input.rawSegment.assignmentId ?? input.entry.assignmentIds[input.segmentIndex];
  const assignment = assignmentId != null ? (input.assignmentById.get(assignmentId) ?? null) : null;
  const shiftId = input.rawSegment.shiftId ?? assignment?.shiftId ?? assignment?.categoryId ?? null;
  const jobId = input.rawSegment.jobId ?? assignment?.jobId ?? null;

  if (jobId == null && assignment == null && !input.rawSegment.label) {
    return null;
  }

  const focusAreaId = input.rawSegment.focusAreaId ?? assignment?.focusAreaId ?? null;
  const focusAreaName =
    focusAreaId != null ? (input.focusAreaById.get(focusAreaId)?.name ?? null) : null;
  const rawShiftLabel =
    input.rawSegment.shiftName ??
    input.rawSegment.shiftAbbr ??
    input.rawSegment.label ??
    assignment?.label ??
    input.entry.label ??
    null;
  const shift =
    (shiftId != null ? (input.shiftById.get(shiftId) ?? null) : null) ??
    findShiftByDisplayLabel({
      rawLabel: rawShiftLabel,
      shiftAbbr: input.rawSegment.shiftAbbr ?? null,
      focusAreaId,
      shiftById: input.shiftById,
    });
  const shiftName = input.rawSegment.shiftName ?? shift?.name ?? null;
  const shiftAbbr = input.rawSegment.shiftAbbr ?? shift?.abbr ?? null;
  const resolvedJob = jobId != null ? (input.jobById.get(jobId) ?? null) : null;
  // Hide the placeholder "Default shift job" (and any other job explicitly
  // configured show_on_grid: false) the same way MyScheduleRow.tsx and the
  // mobile app's own dashboard payload builder do — never surface its name,
  // whether it arrives via the resolved job record or the raw segment's own
  // (redundant) jobName/jobAbbr fields.
  const showJobName = resolvedJob == null || shouldShowJobOnGrid(resolvedJob);
  const jobName = showJobName ? (input.rawSegment.jobName ?? resolvedJob?.name ?? null) : null;
  const jobAbbr = showJobName ? (input.rawSegment.jobAbbr ?? resolvedJob?.abbr ?? null) : null;
  const isGeneral = assignment?.isGeneral === true || (shiftId == null && shift == null);
  const rawChipLabel =
    jobName ?? input.rawSegment.label ?? assignment?.label ?? input.entry.label ?? "Shift";
  const chipLabel = isGeneral
    ? rawChipLabel
    : deriveJobPillLabel({
        isShiftOnly: input.rawSegment.isShiftOnly === true,
        jobAbbr,
        jobName,
        rawLabel: rawChipLabel,
        shiftAbbr,
        shiftName,
      });
  const title = isGeneral
    ? rawChipLabel
    : (shiftName ?? assignment?.name ?? input.entry.label ?? "Shift");
  const customStartTime = getDelimitedValue(
    input.entry.customStartTime,
    input.segmentIndex,
    input.segmentCount,
  );
  const customEndTime = getDelimitedValue(
    input.entry.customEndTime,
    input.segmentIndex,
    input.segmentCount,
  );
  const startTime =
    customStartTime ?? input.rawSegment.startTime ?? assignment?.defaultStartTime ?? null;
  const endTime = customEndTime ?? input.rawSegment.endTime ?? assignment?.defaultEndTime ?? null;
  const resolved = assignment
    ? resolveShiftPillColors(
        { color: assignment.color, text: assignment.text, border: assignment.border },
        input.isDarkTheme,
      )
    : null;

  return {
    assignment,
    backgroundColor: resolved?.color ?? "var(--dg-color-bg-secondary)",
    borderColor: resolved?.border ?? "var(--dg-color-border)",
    chipLabel: isGeneral ? chipLabel : chipLabel || title,
    dateKey: input.dateKey,
    endTime,
    focusAreaId,
    focusAreaName,
    isAbsence: false,
    isGeneral,
    isMentored: input.rawSegment.isMentored === true,
    jobAbbr,
    jobId,
    jobName,
    shiftAbbr,
    shiftId,
    shiftKey: input.rawSegment.shiftKey ?? null,
    shiftName,
    sortTime: startTime ?? "99:99:99",
    startTime,
    textColor: resolved?.text ?? "var(--dg-color-text-primary)",
    title,
    typeLabel: null,
  };
}

function getDelimitedValue(
  value: string | null | undefined,
  index: number,
  count: number,
): string | null {
  const parts = splitPipeParts(value);
  if (parts.length > 1) {
    return parts[index] ?? null;
  }

  return count <= 1 ? (parts[0] ?? null) : null;
}

function compareScheduleItems(left: DashboardScheduleItem, right: DashboardScheduleItem): number {
  if (left.dateKey !== right.dateKey) {
    return left.dateKey.localeCompare(right.dateKey);
  }
  if (left.segment.sortTime !== right.segment.sortTime) {
    return left.segment.sortTime.localeCompare(right.segment.sortTime);
  }
  return left.employeeName.localeCompare(right.employeeName);
}

function compareRequestsByDate(left: ShiftRequest, right: ShiftRequest): number {
  if (left.requesterShiftDate !== right.requesterShiftDate) {
    return left.requesterShiftDate.localeCompare(right.requesterShiftDate);
  }

  return getRequestStartTime(left).localeCompare(getRequestStartTime(right));
}

function getRelevantRequestDateKey(request: ShiftRequest, currentEmpId: string | null): string {
  if (
    request.type === "swap" &&
    currentEmpId != null &&
    request.targetEmpId === currentEmpId &&
    request.targetShiftDate
  ) {
    return request.targetShiftDate;
  }

  return request.requesterShiftDate;
}

function getAvailableShiftSortTime(item: AvailableShiftItem): string {
  if (item.kind === "pickup") {
    return getRequestStartTime(item.request);
  }

  return item.assignment?.defaultStartTime ?? "99:99:99";
}

function expandShiftDisplayLabel(input: {
  isShiftOnly?: boolean;
  jobAbbr?: string | null;
  jobName?: string | null;
  rawLabel: string;
  shiftAbbr?: string | null;
  shiftName?: string | null;
}): string {
  const rawLabel = input.rawLabel.trim();
  const shiftName = input.shiftName?.trim() ?? "";
  const shiftAbbr = input.shiftAbbr?.trim() ?? "";

  if (!shiftName) {
    return rawLabel;
  }

  if (!rawLabel || input.isShiftOnly || labelsEqual(rawLabel, shiftAbbr)) {
    return shiftName;
  }

  const suffix = getLabelSuffixAfterShiftCode(rawLabel, shiftAbbr);
  if (suffix == null) {
    return rawLabel;
  }

  if (!suffix) {
    return shiftName;
  }

  const expandedSuffix =
    input.jobName && labelsEqual(suffix, input.jobAbbr) ? input.jobName : suffix;

  return `${shiftName} · ${expandedSuffix}`;
}

// Job pill text (ShiftPill) shows only the job, never the shift — the shift
// name is already the heading it sits under, so repeating it here would just
// duplicate what the user already read a line above.
function deriveJobPillLabel(input: {
  isShiftOnly?: boolean;
  jobAbbr?: string | null;
  jobName?: string | null;
  rawLabel: string;
  shiftAbbr?: string | null;
  shiftName?: string | null;
}): string {
  const jobName = input.jobName?.trim();
  if (jobName) {
    return jobName;
  }

  const rawLabel = input.rawLabel.trim();
  const shiftAbbr = input.shiftAbbr?.trim() ?? "";
  const shiftName = input.shiftName?.trim() ?? "";

  if (!rawLabel || input.isShiftOnly || labelsEqual(rawLabel, shiftAbbr)) {
    return shiftName || rawLabel;
  }

  const suffix = getLabelSuffixAfterShiftCode(rawLabel, shiftAbbr);
  if (suffix == null) {
    return rawLabel;
  }

  return suffix || shiftName || rawLabel;
}

function getLabelSuffixAfterShiftCode(rawLabel: string, shiftAbbr?: string | null): string | null {
  const normalizedShiftAbbr = shiftAbbr?.trim();
  if (!normalizedShiftAbbr) {
    return null;
  }

  const normalizedRaw = rawLabel.trim();
  if (
    normalizedRaw.localeCompare(normalizedShiftAbbr, undefined, {
      sensitivity: "accent",
    }) === 0
  ) {
    return "";
  }

  if (!normalizedRaw.toLowerCase().startsWith(normalizedShiftAbbr.toLowerCase())) {
    return null;
  }

  const nextCharacter = normalizedRaw[normalizedShiftAbbr.length] ?? "";
  if (nextCharacter && !/[\s·•/|+.-]/.test(nextCharacter)) {
    return null;
  }

  return normalizedRaw
    .slice(normalizedShiftAbbr.length)
    .replace(/^[\s·•/|+.-]+/, "")
    .trim();
}

export function findShiftByDisplayLabel(input: {
  rawLabel: string | null;
  shiftAbbr: string | null;
  focusAreaId: number | null;
  shiftById: Map<number, { abbr?: string | null; name: string; focusAreaId?: number | null }>;
}): { abbr?: string | null; name: string } | null {
  const rawLabel = input.rawLabel?.trim() ?? "";
  const shiftAbbr = input.shiftAbbr?.trim() ?? "";
  // Focus areas can share a name or code, so the segment's own area wins a tie.
  const shifts = [...input.shiftById.values()].sort(
    (left, right) =>
      Number(right.focusAreaId === input.focusAreaId) -
      Number(left.focusAreaId === input.focusAreaId),
  );

  for (const shift of shifts) {
    if (shiftAbbr && labelsEqual(shift.abbr, shiftAbbr)) {
      return shift;
    }
  }

  if (!rawLabel) {
    return null;
  }

  for (const shift of shifts) {
    if (labelsEqual(rawLabel, shift.name)) {
      return shift;
    }

    if (getLabelSuffixAfterShiftCode(rawLabel, shift.abbr) != null) {
      return shift;
    }
  }

  return null;
}

function labelsEqual(left: string | null | undefined, right: string | null | undefined): boolean {
  return Boolean(
    left?.trim() && right?.trim() && left.trim().toLowerCase() === right.trim().toLowerCase(),
  );
}

function hhmmToMinutes(time: string): number {
  const [hours, minutes] = time.split(":").map(Number);
  return (hours || 0) * 60 + (minutes || 0);
}

function buildAvailableShiftItems(input: {
  assignmentById: Map<number, AssignmentDefinition>;
  currentEmpId: string | null;
  currentEmployee: Employee | undefined;
  currentPeriodShifts: ShiftMap;
  jobs: JobDefinition[];
  now: Date;
  openPickups: ShiftRequest[];
  openShifts: DashboardContentProps["openShifts"];
  periodEndKey: string;
  periodStartKey: string;
  shiftById: Map<number, { abbr?: string | null; name: string }>;
  shiftCategories: ShiftCategory[];
  todayKey: string;
  timeZone?: string | null;
  visibility?: OpenShiftVisibility;
}): AvailableShiftItem[] {
  const currentEmpId = input.currentEmpId;
  if (!currentEmpId) {
    return [];
  }

  const eligibilityContext = {
    assignmentById: input.assignmentById,
    shiftCategories: input.shiftCategories,
    jobs: input.jobs,
  };
  const isEligible = (candidateAssignmentIds: number[]) =>
    isEmployeeEligibleForOpenShift(
      candidateAssignmentIds,
      input.currentEmployee ?? null,
      eligibilityContext,
    );

  // Visibility governs the staff view only; this dashboard is never the
  // scheduler tool. `always` shows every open shift regardless of the viewer's
  // own schedule; `hidden` drops the source entirely; `matched` (default)
  // keeps the conflict filter so a user only sees shifts they could take.
  // Either way, a shift the viewer isn't personally qualified for (focus
  // area / role / certification) is never shown — they could never claim it.
  const coverageGapVisibility = input.visibility?.coverageGap ?? "matched";
  const calloffVisibility = input.visibility?.calloff ?? "matched";

  const pickupItems: AvailableShiftItem[] = input.openPickups.flatMap((request) => {
    // The setting is about the open shifts call-offs leave, not ones teammates offer.
    const visibility = request.parentRequestId != null ? calloffVisibility : "matched";
    if (
      visibility === "hidden" ||
      !isDateInCurrentOrFutureRange(
        request.requesterShiftDate,
        input.periodStartKey,
        input.periodEndKey,
        input.todayKey,
      ) ||
      hasShiftRequestStarted(request, input.now, input.timeZone ?? null) ||
      !isEligible(request.requesterAssignmentDefinitionIds)
    ) {
      return [];
    }
    const overlapsMine = overlapsMySchedule({
      assignmentById: input.assignmentById,
      currentEmpId,
      currentPeriodShifts: input.currentPeriodShifts,
      dateKey: request.requesterShiftDate,
      ranges: requestTimeRanges(request, input.assignmentById),
    });
    if (overlapsMine && visibility !== "always") return [];
    return [
      {
        date: new Date(`${request.requesterShiftDate}T00:00:00`),
        dateKey: request.requesterShiftDate,
        id: `pickup-${request.id}`,
        kind: "pickup" as const,
        overlapsMine,
        request,
        subtitle: request.requesterName,
        timeRange: formatRequestTimeRange(request),
        title: formatRequestShiftLabel(request, input.shiftById) || "Open shift",
      },
    ];
  });

  const coverageOverlapsMine = (openShift: DashboardContentProps["openShifts"][number]) =>
    overlapsMySchedule({
      assignmentById: input.assignmentById,
      currentEmpId,
      currentPeriodShifts: input.currentPeriodShifts,
      dateKey: formatDateKey(openShift.date),
      ranges: assignmentTimeRanges(
        [openShift.preferredOpenAssignmentDefinitionId],
        input.assignmentById,
      ),
    });
  const coverageItems: AvailableShiftItem[] =
    coverageGapVisibility === "hidden"
      ? []
      : input.openShifts
          .filter((openShift) => {
            const dateKey = formatDateKey(openShift.date);
            if (
              !isDateInCurrentOrFutureRange(
                dateKey,
                input.periodStartKey,
                input.periodEndKey,
                input.todayKey,
              )
            ) {
              return false;
            }
            if (
              hasDashboardOpenShiftStarted({
                assignmentById: input.assignmentById,
                now: input.now,
                openShift,
                timeZone: input.timeZone ?? null,
              })
            ) {
              return false;
            }
            const candidateAssignmentIds = openShift.eligibleAssignmentDefinitionIds?.length
              ? openShift.eligibleAssignmentDefinitionIds
              : [openShift.preferredOpenAssignmentDefinitionId];
            if (!isEligible(candidateAssignmentIds)) {
              return false;
            }
            return coverageGapVisibility === "always" || !coverageOverlapsMine(openShift);
          })
          .map((openShift) => {
            const assignment =
              input.assignmentById.get(openShift.preferredOpenAssignmentDefinitionId) ?? null;
            return {
              assignment,
              date: openShift.date,
              dateKey: formatDateKey(openShift.date),
              id: `coverage-${openShift.id}`,
              kind: "coverage" as const,
              openShift,
              overlapsMine: coverageOverlapsMine(openShift),
              subtitle: [
                openShift.focusAreaName,
                openShift.needed === 1
                  ? "1 teammate needed"
                  : `${openShift.needed} teammates needed`,
              ]
                .filter(Boolean)
                .join(" · "),
              timeRange: openShift.timeRange || formatAssignmentTimeRange(assignment),
              title: formatOpenShiftTitle(openShift, assignment, input.shiftById, input.jobs),
            };
          });

  return [...pickupItems, ...coverageItems].sort((left, right) => {
    if (left.dateKey !== right.dateKey) {
      return left.dateKey.localeCompare(right.dateKey);
    }

    return (left.timeRange ?? "").localeCompare(right.timeRange ?? "");
  });
}

function hasDashboardOpenShiftStarted(input: {
  assignmentById: Map<number, AssignmentDefinition>;
  now: Date;
  openShift: DashboardContentProps["openShifts"][number];
  timeZone?: string | null;
}): boolean {
  const assignment = input.assignmentById.get(input.openShift.preferredOpenAssignmentDefinitionId);

  return hasShiftStartedAtTimeRanges({
    shiftDate: formatDateKey(input.openShift.date),
    timeRanges: [{ start: assignment?.defaultStartTime ?? "" }],
    now: input.now,
    timeZone: input.timeZone ?? null,
  });
}

interface ShiftHours {
  start: string;
  end: string;
}

function assignmentTimeRanges(
  assignmentIds: readonly number[],
  assignmentById: Map<number, AssignmentDefinition>,
): ShiftHours[] {
  return assignmentIds.flatMap((id) => {
    const assignment = assignmentById.get(id);
    return assignment?.defaultStartTime && assignment.defaultEndTime
      ? [{ start: assignment.defaultStartTime, end: assignment.defaultEndTime }]
      : [];
  });
}

function requestTimeRanges(
  request: ShiftRequest,
  assignmentById: Map<number, AssignmentDefinition>,
): ShiftHours[] {
  const { requesterCustomStartTime: start, requesterCustomEndTime: end } = request;
  if (start && end) return [{ start, end }];
  const segments = (request.requesterSegments ?? []).flatMap(({ startTime, endTime }) =>
    startTime && endTime ? [{ start: startTime, end: endTime }] : [],
  );
  return segments.length > 0
    ? segments
    : assignmentTimeRanges(request.requesterAssignmentDefinitionIds, assignmentById);
}

/** Whether an open shift runs while the viewer already works that day. */
function overlapsMySchedule(input: {
  assignmentById: Map<number, AssignmentDefinition>;
  currentEmpId: string;
  currentPeriodShifts: ShiftMap;
  dateKey: string;
  ranges: readonly ShiftHours[];
}): boolean {
  const entry = input.currentPeriodShifts[`${input.currentEmpId}_${input.dateKey}`];
  if (!entry || entry.isDelete || entry.absenceTypeId != null) {
    return false;
  }

  const rawSegments = getWorkedSegments(entry);

  if (input.ranges.length === 0) {
    return rawSegments.length > 0;
  }

  return rawSegments.some((segment, index) => {
    const assignmentId = segment.assignmentId ?? entry.assignmentIds[index];
    const assignment = assignmentId != null ? input.assignmentById.get(assignmentId) : null;
    const start =
      getDelimitedValue(entry.customStartTime, index, rawSegments.length) ??
      segment.startTime ??
      assignment?.defaultStartTime ??
      null;
    const end =
      getDelimitedValue(entry.customEndTime, index, rawSegments.length) ??
      segment.endTime ??
      assignment?.defaultEndTime ??
      null;

    return Boolean(
      start &&
      end &&
      input.ranges.some((open) => timeRangesOverlap(open.start, open.end, start, end)),
    );
  });
}

function timeRangesOverlap(
  leftStart: string,
  leftEnd: string,
  rightStart: string,
  rightEnd: string,
): boolean {
  const left = normalizeRangeMinutes(leftStart, leftEnd);
  const right = normalizeRangeMinutes(rightStart, rightEnd);
  return left.start < right.end && right.start < left.end;
}

function normalizeRangeMinutes(start: string, end: string): { start: number; end: number } {
  const startMinutes = parseTimeToMinutes(start);
  const endMinutes = parseTimeToMinutes(end);
  return {
    start: startMinutes,
    end: endMinutes <= startMinutes ? endMinutes + 24 * 60 : endMinutes,
  };
}

function isDateInRange(dateKey: string, startKey: string, endKey: string): boolean {
  if (!startKey || !endKey) {
    return true;
  }

  return dateKey >= startKey && dateKey <= endKey;
}

function isDateInCurrentOrFutureRange(
  dateKey: string,
  startKey: string,
  endKey: string,
  todayKey: string,
): boolean {
  return dateKey >= todayKey && isDateInRange(dateKey, startKey, endKey);
}

function ScheduleEmptyState({
  isMobile,
  periodLabel,
  action,
  style,
}: {
  isMobile: boolean;
  periodLabel: string;
  action?: ReactNode;
  style?: CSSProperties;
}) {
  return (
    <EmptyState
      data-testid="user-dashboard-empty-schedule"
      icon={<CalendarDays size={24} />}
      title={`You're not scheduled ${periodLabel}`}
      description="When your shifts get published, they'll show up right here."
      action={action}
      style={{
        minHeight: isMobile ? 260 : 360,
        width: "100%",
        boxSizing: "border-box",
        ...style,
      }}
    />
  );
}

/**
 * A shift's notes under "Schedule note(s)", spelled out: dots stay on the
 * schedule grid, where space is tight. Wraps rather than truncates; a
 * teammate's are one compact line.
 */
function ScheduleNotesLine({
  compact = false,
  indicatorTypes,
  marks,
  testId,
}: {
  compact?: boolean;
  indicatorTypes: DashboardContentProps["indicatorTypes"];
  marks: ScheduleNoteMark[];
  testId: string;
}) {
  if (marks.length === 0) return null;
  const label = marks.length === 1 ? "Schedule note" : "Schedule notes";
  const names = (
    <span style={{ overflowWrap: "anywhere" }}>
      {scheduleNoteMarksLabel(marks, indicatorTypes)}
    </span>
  );

  if (compact) {
    return (
      <div
        data-testid={testId}
        style={{
          color: "var(--dg-color-text-muted)",
          fontSize: 12,
          marginTop: 4,
          minWidth: 0,
        }}
      >
        {label}: {names}
      </div>
    );
  }

  return (
    <div data-testid={testId} style={{ minWidth: 0 }}>
      <div
        style={{
          alignItems: "center",
          color: "var(--dg-color-text-label)",
          display: "flex",
          fontSize: 12,
          marginBottom: 6,
        }}
      >
        {label}
        <span className="sr-only">: </span>
      </div>
      <div
        style={{
          color: "var(--dg-color-text-primary)",
          fontSize: 15,
          fontWeight: 500,
          minWidth: 0,
        }}
      >
        {names}
      </div>
    </div>
  );
}

function AsyncActionButton({
  disabled = false,
  disabledReason,
  label,
  onClick,
  variant,
}: {
  disabled?: boolean;
  /** Why it can't be used, shown on hover while `disabled`. */
  disabledReason?: string;
  label: string;
  onClick: () => Promise<unknown> | void;
  variant: "primary" | "secondary";
}) {
  const [isRunning, setIsRunning] = useState(false);
  const isDisabled = disabled || isRunning;

  return (
    <MaybeHint content={disabled ? disabledReason : null}>
      <Button
        className={variant === "primary" ? "dg-btn dg-btn-primary" : "dg-btn dg-btn-secondary"}
        disabled={isDisabled}
        onClick={() => {
          if (isDisabled) {
            return;
          }
          const running = onClick();
          if (!running) return;
          setIsRunning(true);
          void running.finally(() => setIsRunning(false));
        }}
        style={{
          height: 30,
          padding: "0 10px",
          whiteSpace: "nowrap",
        }}
        type="button"
      >
        {isRunning ? "Working" : label}
      </Button>
    </MaybeHint>
  );
}

function buildVolunteerInput(
  assignment: AssignmentDefinition | null,
  focusAreaId: number,
): ScheduleCellInput | null {
  if (!assignment?.jobId) {
    return null;
  }

  return {
    absenceTypeId: null,
    customEndTime: null,
    customStartTime: null,
    focusAreaId,
    fromRecurring: false,
    kind: "worked",
    segments: [
      {
        isMentored: false,
        jobId: assignment.jobId,
        position: 0,
        shiftId: assignment.shiftId ?? assignment.categoryId ?? null,
      },
    ],
    seriesId: null,
  };
}

function formatAssignmentTimeRange(assignment: AssignmentDefinition | null): string | null {
  return assignment?.defaultStartTime && assignment.defaultEndTime
    ? `${formatTime12h(assignment.defaultStartTime)} - ${formatTime12h(assignment.defaultEndTime)}`
    : null;
}

function formatOpenShiftTitle(
  openShift: DashboardContentProps["openShifts"][number],
  assignment: AssignmentDefinition | null,
  shiftById: Map<number, { abbr?: string | null; name: string }>,
  jobs: JobDefinition[] = [],
): string {
  const shiftId = assignment?.shiftId ?? assignment?.categoryId ?? null;
  const shift = shiftId != null ? (shiftById.get(shiftId) ?? null) : null;

  // Coverage is required per shift and job, so each open shift is one slot:
  // name the job asked for beside the shift when the org shows that job,
  // otherwise a Supervisor gap and the shift's default gap both read "Day
  // Shift" and someone deciding whether to volunteer cannot tell them apart.
  const job = assignment?.jobId != null ? jobs.find((item) => item.id === assignment.jobId) : null;
  if (shift && job && shouldShowJobOnGrid(job)) {
    return labelsEqual(job.name, shift.name) ? shift.name : `${shift.name} \u00b7 ${job.name}`;
  }

  const assignmentJobName = getAssignmentJobName(assignment, shift?.name ?? null);

  return expandShiftDisplayLabel({
    jobName: assignmentJobName,
    rawLabel: openShift.assignmentLabel || assignment?.label || assignment?.name || "Open shift",
    shiftAbbr: shift?.abbr ?? null,
    shiftName: shift?.name ?? null,
  });
}

function formatRequestTimeRange(request: ShiftRequest): string | null {
  return requestShiftHours(request, "requester");
}

function getRequestStartTime(request: ShiftRequest): string {
  return (
    request.requesterCustomStartTime ??
    request.requesterPresentation?.segments?.[0]?.startTime ??
    request.requesterSegments?.[0]?.startTime ??
    "99:99:99"
  );
}

function formatRequestShiftLabel(
  request: ShiftRequest,
  shiftById: Map<number, { abbr?: string | null; name: string }>,
  party: "requester" | "target" = "requester",
): string {
  const asker = party === "requester";
  const presentation = asker ? request.requesterPresentation : request.targetPresentation;
  const resolved = (asker ? request.requesterSegments : request.targetSegments)?.[0];
  const segment = presentation?.segments?.[0] ?? resolved ?? null;
  const shiftId =
    segment?.shiftId ??
    (asker ? request.requesterShiftIds : request.targetShiftIds)?.[0] ??
    (asker ? request.requesterState : request.targetState)?.segments?.[0]?.shiftId ??
    null;
  const shift = shiftId != null ? (shiftById.get(shiftId) ?? null) : null;

  return expandShiftDisplayLabel({
    // The abbreviation is what lets the raw label's job suffix expand to a
    // name; only the resolved segments carry it.
    jobAbbr: resolved?.jobAbbr ?? null,
    jobName: segment?.jobName ?? null,
    rawLabel: (asker ? request.requesterShiftLabel : request.targetShiftLabel) ?? "",
    shiftAbbr: shift?.abbr ?? resolved?.shiftAbbr ?? null,
    shiftName: segment?.shiftName ?? shift?.name ?? null,
  });
}

function swapSide(
  request: ShiftRequest,
  shiftById: Map<number, { abbr?: string | null; name: string }>,
  party: "requester" | "target",
): SwapSide {
  return {
    shift: formatRequestShiftLabel(request, shiftById, party),
    time: requestShiftHours(request, party),
    date:
      party === "requester"
        ? request.requesterShiftDate
        : (request.targetShiftDate ?? request.requesterShiftDate),
  };
}

function askTitle(request: ShiftRequest): string {
  return request.type === "swap"
    ? `${request.requesterName} asks to swap`
    : `${request.requesterName} asks you to cover`;
}

/** What a teammate asks of the viewer: both shifts of a swap, or the one to cover. */
function describeAskShifts(
  request: ShiftRequest,
  shiftById: Map<number, { abbr?: string | null; name: string }>,
  todayKey: string,
): string {
  const theirs = swapSide(request, shiftById, "requester");
  return request.type === "swap"
    ? describeSwapShifts(theirs, swapSide(request, shiftById, "target"), todayKey, "asked")
    : describeSwapSide(theirs, todayKey);
}

/** The shift one of the viewer's own swaps would give them, with its day. */
function describeSwapReturn(
  request: ShiftRequest,
  shiftById: Map<number, { abbr?: string | null; name: string }>,
  todayKey: string,
): string | null {
  if (request.type !== "swap" || !request.targetShiftDate) return null;
  return describeSwapSide(swapSide(request, shiftById, "target"), todayKey);
}

function getAssignmentJobName(
  assignment: AssignmentDefinition | null,
  shiftName: string | null,
): string | null {
  const assignmentName = assignment?.name?.trim();
  const normalizedShiftName = shiftName?.trim();
  if (!assignmentName || !normalizedShiftName) {
    return null;
  }

  if (labelsEqual(assignmentName, normalizedShiftName)) {
    return null;
  }

  if (assignmentName.toLowerCase().startsWith(normalizedShiftName.toLowerCase())) {
    return assignmentName.slice(normalizedShiftName.length).trim() || null;
  }

  return assignmentName;
}

function formatTime12h(time: string): string {
  const [hoursValue, minutesValue] = time.split(":").map(Number);
  const period = hoursValue >= 12 ? "PM" : "AM";
  const hours = hoursValue === 0 ? 12 : hoursValue > 12 ? hoursValue - 12 : hoursValue;
  const minutes = Number.isFinite(minutesValue) ? minutesValue : 0;
  return `${hours}:${String(minutes).padStart(2, "0")} ${period}`;
}

function parseTimeToMinutes(time: string): number {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + (minutes || 0);
}

function formatEmployeeName(employee: Employee): string {
  return `${employee.firstName} ${employee.lastName}`.trim() || "Staff";
}
