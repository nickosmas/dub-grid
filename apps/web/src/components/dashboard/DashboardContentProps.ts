import type { ReactNode } from "react";
import type { HomeTeamFigure } from "./home/homeCardModel";
import type { WebPermissions } from "@/hooks";
import type { ShiftRequestsData } from "@/hooks/useShiftRequests";
import type {
  Organization,
  FocusArea,
  AssignmentDefinition,
  ShiftCategory,
  JobDefinition,
  CoverageRequirement,
  Employee,
  ShiftMap,
  PublishChange,
  PublishHistoryEntryWithName,
  AbsenceType,
  IndicatorType,
  ScheduleNote,
} from "@/types";
import type {
  WeeklyStats,
  SectionCoverage,
  OpenShift,
  OTAlert,
  EmployeeHours,
} from "@/lib/dashboard-stats";
import type { ViewMode } from "./DashboardView";
import type { PublishedWindowState } from "@/lib/schedule-logic";

export interface DashboardContentProps {
  /** A manager's team sections, shown beside their own week on the Home (61d). */
  team?: ReactNode;
  /** A manager's queue of what waits on them, at the very top of the Home. */
  needsYou?: ReactNode;
  /**
   * Which of a team view's parts to draw: its Needs you queue alone (the top
   * of the Home), the rest without it, or both (the default).
   */
  teamPart?: "needs-you" | "rest";
  /** A manager's team coverage, beside Your hours on the card (61d). */
  teamFigure?: HomeTeamFigure | null;
  // Organization
  org: Organization;
  focusAreas: FocusArea[];
  assignments: AssignmentDefinition[];
  shiftCategories: ShiftCategory[];
  jobs: JobDefinition[];
  coverageRequirements: CoverageRequirement[];
  /** At least one requirement asks for staff and maps to an active assignment. */
  hasCoverageRequirements: boolean;
  assignmentLabelMap: Map<number, string>;
  assignmentNameMap: Map<number, string>;
  assignmentById: Map<number, AssignmentDefinition>;
  /**
   * Shift/job pair to assignment id, archived definitions included, so a
   * published snapshot that names a since-archived assignment still diffs.
   */
  publishedAssignmentIdByPair?: Map<string, number>;
  employees: Employee[];
  activeEmployees: Employee[];

  // Permissions
  permissions: WebPermissions;

  // Period
  viewMode: ViewMode;
  periodDates: Date[];
  periodStart: Date;
  periodEnd: Date;
  periodLabel: string;
  prevPeriodLabel: string;
  /** The staff Home's card moves the period itself (item 61a). */
  onPrevPeriod?: () => void;
  onNextPeriod?: () => void;
  onThisPeriod?: () => void;
  onViewModeChange?: (mode: ViewMode) => void;
  /** First name for the greeting; null while impersonating. */
  greetingName?: string | null;

  // Shift data
  currentPeriodShifts: ShiftMap;
  allShifts: ShiftMap;
  /** Latest published change for each affected employee/date cell. */
  recentPublishedChanges?: Map<string, PublishChange>;
  /** Each publish that covers the loaded dates, for the Home shift card's Published line. */
  publishedDateRanges?: ReadonlyArray<{
    startDate: string;
    endDate: string;
    publishedAt?: string;
    publishedBy?: string | null;
  }>;

  // Computed stats
  periodStats: WeeklyStats;
  sectionCoverage: SectionCoverage[];
  openShifts: OpenShift[];
  /** Every gap Coverage counts in the period, started or not: the Team view's Short. */
  shortShifts: OpenShift[];
  otAlerts: OTAlert[];
  currentHours: EmployeeHours[];
  /** The viewer's published hours for the period, for the Home's figure. */
  viewerHours?: number;
  /** Each job's place by qualification seniority, most senior first. */
  jobRankById?: ReadonlyMap<number, number>;
  prevHours: EmployeeHours[];
  publishedWindowState: PublishedWindowState;
  overtimeThreshold: number;

  // Shift requests
  shiftRequests: ShiftRequestsData;

  // Current user
  currentEmpId: string | null;
  currentEmployee: Employee | undefined;

  // Publish history
  publishHistory: PublishHistoryEntryWithName | null;

  // Draft counts
  draftNewCount: number;
  draftModifiedCount: number;
  draftDeletedCount: number;

  // Absence types
  absenceTypeById: Map<number, AbsenceType>;

  /** The dashboard window's schedule notes; drafts only reach editors. */
  scheduleNotes: ScheduleNote[];
  indicatorTypes: IndicatorType[];

  // Responsive
  isMobile: boolean;
  isTablet: boolean;
}
