"use client";
import { changeFailedMessage } from "@/lib/organization-view-cookie";
import { pluralLabelNoun, DEFAULT_ORGANIZATION_LABELS, shiftDisplayName } from "@dubgrid/domain";
import { PencilLine, Search } from "lucide-react";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTheme } from "next-themes";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { queryKeys } from "@/lib/query-keys";
import { Button } from "@/components/Button";
import { toast } from "sonner";
import { CloseButton } from "@/components/ui/CloseButton";
import {
  SEARCH_CLEAR_PADDING,
  SearchClearButton,
  clearSearchOnEscape,
} from "@/components/ui/search-clear";
import { ScrollOverflowCue } from "@/components/ui/ScrollOverflowCue";
import { Popover, PopoverContent } from "@/components/ui/popover";
import ConfirmDialog from "@/components/ConfirmDialog";
import { Banner } from "@/components/ui/Banner";
import CustomSelect, { type SelectOption } from "@/components/CustomSelect";
import { EmptyState } from "@/components/EmptyState";
import { countPausedRecurringDays, pausedRecurringDaysMessage } from "@/lib/system-jobs";
import ProgressBar from "@/components/ProgressBar";
import ShiftPicker from "@/components/ShiftPicker";
import { orderSegmentsByStartTime } from "@/components/shiftEditTime";
import { SIDE_BY_SIDE_SHIFT_GAP } from "@/components/schedule-grid/gridHelpers";
import type { WorkingShift } from "@/lib/shift-picker-groups";
import { BOX_SHADOW_CARD, DAY_LABELS } from "@/lib/constants";
import { buildShiftDisplayParts, isEmployeeQualifiedForJob } from "@/lib/assignable-shifts";
import { borderColor, FILLED_PILL_BORDER, toDarkPillColors } from "@/lib/colors";
import { absenceStripeFill } from "@/lib/absence-stripes";
import {
  deleteRecurringDraft,
  fetchRecurringShifts,
  fetchJobPreferences,
  fetchShiftPreferences,
  saveJobPreference,
  saveShiftPreference,
  getRecurringDraft,
  saveRecurringDraft,
  saveRecurringShifts,
  type RecurringShiftChange,
} from "@/features/schedule/client";
import { MAX_RECURRING_CHANGES_PER_SAVE } from "@/features/schedule/recurring-save";
import * as Sentry from "@/lib/sentry";
import { formatClientErrorMessage } from "@/lib/client-facing";
import { getCertAbbr, getCertName, getEmployeeDisplayName } from "@/lib/utils";
import { PersonAvatar } from "@/components/ui/person-avatar";
import { Hint, MaybeHint } from "@/components/ui/hint";
import { hint } from "@/components/ui/hint.types";
import { recurringPillHintLines } from "./recurringPillHint";
import { staffColumnLimits, useStaffColumnWidth } from "@/lib/staff-column-width";
import { describePreferences, PreferencesModal, type PreferencesSave } from "./PreferencesModal";
import { useMediaQuery, MOBILE } from "@/hooks";
import { useCloseOnWindowResize, usePopupCornerAlign } from "@/hooks/useAnchoredPopup";
import type {
  AbsenceType,
  Employee,
  FocusArea,
  JobDefinition,
  NamedItem,
  RecurringScheduleDraft,
  ScheduleCellInput,
  ShiftCategory,
  AssignmentDefinition,
  ShiftDisplayMode,
  ShiftJobSegment,
} from "@/types";
import { ButtonLoading } from "@/components/ButtonSpinner";
import { EDITOR_ACTION_LABELS } from "@/components/ui/editor-action-labels";
import { useAsyncAction } from "@/hooks/useAsyncAction";
import { useNavigationGuard } from "@/components/NavigationGuardProvider";
import { formatDateTimeLabel } from "@/lib/client-facing";

type ShiftCellPopoverProps = {
  anchorRef: HTMLElement | null;
  assignments: AssignmentDefinition[];
  shiftCategories?: ShiftCategory[];
  jobs?: JobDefinition[];
  orgRoles?: NamedItem[];
  certifications?: NamedItem[];
  focusAreas: FocusArea[];
  currentSegments?: ShiftJobSegment[];
  onSelect: (input: ScheduleCellInput | null) => void;
  /** Takes away the day's unsaved picks, or the whole day when nothing is unsaved. */
  onClear: () => void;
  onClose: () => void;
  empFocusAreaIds: number[];
  empCertificationId?: number | null;
  empRoleIds?: number[];
  absenceTypes?: AbsenceType[];
  onAbsenceSelect?: (absenceType: AbsenceType) => void;
  currentAbsenceTypeId?: number | null;
  shiftDisplayMode?: ShiftDisplayMode;
  defaultShiftEnabled?: boolean;
};

function ShiftCellPopover({
  anchorRef,
  assignments,
  shiftCategories = [],
  jobs = [],
  orgRoles = [],
  certifications = [],
  focusAreas,
  currentSegments = [],
  onSelect,
  onClear,
  onClose,
  empFocusAreaIds,
  empCertificationId,
  empRoleIds,
  absenceTypes,
  onAbsenceSelect,
  currentAbsenceTypeId,
  shiftDisplayMode,
  defaultShiftEnabled = true,
}: ShiftCellPopoverProps) {
  const isMobileView = useMediaQuery(MOBILE);
  const {
    align: desktopAlign,
    alignOffset,
    sideOffset: desktopSideOffset,
    popupRef,
  } = usePopupCornerAlign(anchorRef, 560);
  const align = isMobileView ? "center" : desktopAlign;
  const sideOffset = isMobileView ? 6 : desktopSideOffset;

  useCloseOnWindowResize(onClose);

  if (!anchorRef) return null;

  const defaultTimesOf = (segment: Pick<ShiftJobSegment, "shiftId" | "jobId">) => {
    const assignment = assignments.find(
      (candidate) =>
        (candidate.shiftId ?? candidate.categoryId ?? null) === (segment.shiftId ?? null) &&
        candidate.jobId === segment.jobId,
    );
    const shift =
      segment.shiftId != null
        ? shiftCategories.find((category) => category.id === segment.shiftId)
        : undefined;
    return {
      start: assignment?.defaultStartTime ?? shift?.startTime ?? null,
      end: assignment?.defaultEndTime ?? shift?.endTime ?? null,
    };
  };
  const firstSegment = currentSegments.length === 1 ? currentSegments[0] : null;
  const workingShift: WorkingShift | null = firstSegment
    ? {
        name: firstSegment.shiftName ?? firstSegment.jobName ?? firstSegment.label ?? "",
        shiftId: firstSegment.shiftId,
        ...defaultTimesOf(firstSegment),
      }
    : null;

  return (
    <Popover
      open
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <PopoverContent
        ref={popupRef}
        anchor={anchorRef}
        side="bottom"
        align={align}
        alignOffset={isMobileView ? 0 : alignOffset}
        sideOffset={sideOffset}
        collisionPadding={8}
        collisionAvoidance={{
          side: "flip",
          align: isMobileView ? "shift" : "none",
          fallbackAxisSide: "none",
        }}
        positionMethod="fixed"
        initialFocus={false}
        finalFocus={false}
        style={{
          background: "var(--dg-color-surface)",
          border: "1px solid var(--dg-color-border)",
          borderRadius: "var(--dg-radius-lg)",
          boxShadow: "var(--shadow-menu)",
          overflow: "hidden",
          position: "relative",
          display: "flex",
          flexDirection: "column",
          width: isMobileView ? "calc(100vw - 16px)" : "max-content",
          minWidth: isMobileView ? undefined : 320,
          maxWidth: "calc(100vw - 16px)",
          maxHeight: "var(--available-height)",
        }}
      >
        <div
          style={{
            overflow: "hidden",
            borderRadius: "var(--dg-radius-lg)",
            display: "flex",
            flexDirection: "column",
            maxHeight: "inherit",
          }}
        >
          <div
            style={{
              padding: "12px 16px 8px",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              borderBottom: "1px solid var(--dg-color-border-light)",
            }}
          >
            <span className="dg-type-component-heading">Select Shift</span>
            <CloseButton size="md" onClick={onClose} aria-label="Close" />
          </div>
          <div style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: "20px 24px" }}>
            <ShiftPicker
              assignments={assignments}
              shiftCategories={shiftCategories}
              jobs={jobs}
              orgRoles={orgRoles}
              certifications={certifications}
              focusAreas={focusAreas}
              absenceTypes={absenceTypes}
              currentAssignmentDefinitionIds={currentSegments
                .map((segment) => segment.assignmentId ?? null)
                .filter((id): id is number => id != null)}
              currentSegments={currentSegments.map((segment, index) => ({
                shiftId: segment.shiftId,
                jobId: segment.jobId,
                position: segment.position ?? index,
              }))}
              currentAbsenceTypeId={currentAbsenceTypeId}
              defaultShiftEnabled={defaultShiftEnabled}
              workingShift={workingShift}
              blockClashes
              planned
              onSelect={(segments) => {
                // A double shift reads in time order whichever half was picked first.
                const ordered = orderSegmentsByStartTime(
                  segments,
                  null,
                  null,
                  (segment) => defaultTimesOf(segment).start,
                ).segments;
                onSelect(
                  ordered.length > 0
                    ? {
                        kind: "worked",
                        segments: ordered.map((segment, position) => ({ ...segment, position })),
                        absenceTypeId: null,
                        customStartTime: null,
                        customEndTime: null,
                        seriesId: null,
                        fromRecurring: true,
                      }
                    : null,
                );
              }}
              onAbsenceSelect={
                onAbsenceSelect
                  ? (absenceType) => {
                      onAbsenceSelect(absenceType);
                      onClose();
                    }
                  : undefined
              }
              empFocusAreaIds={empFocusAreaIds}
              empCertificationId={empCertificationId}
              empRoleIds={empRoleIds}
              multiSelect={true}
              closeOnSelect={false}
            />
          </div>
          {(currentSegments.length > 0 || currentAbsenceTypeId) && (
            <div
              style={{
                flexShrink: 0,
                padding: "10px 16px",
                borderTop: "1px solid var(--dg-color-border-light)",
                background: "var(--dg-color-surface)",
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: 8,
              }}
            >
              <Button
                onClick={() => {
                  onClear();
                  onClose();
                }}
                className="dg-btn dg-btn-ghost"
                style={{
                  color: "var(--dg-color-danger-text)",
                  fontSize: "var(--dg-fs-caption)",
                  fontWeight: 600,
                }}
              >
                Clear selection
              </Button>
              <Button onClick={onClose} className="dg-btn dg-btn-primary">
                Done
              </Button>
            </div>
          )}
        </div>
        <ScrollOverflowCue />
      </PopoverContent>
    </Popover>
  );
}

export function migrateLegacyDraftValue(
  value: unknown,
  assignments: AssignmentDefinition[],
  absenceTypes: AbsenceType[],
  employeeFocusAreaIds: readonly number[],
): ScheduleCellInput | null {
  if (!value) return null;
  if (typeof value === "object" && value !== null && "kind" in value) {
    return value as ScheduleCellInput;
  }
  if (typeof value !== "string") return null;

  if (value.startsWith("a:")) {
    const id = Number(value.slice(2));
    return Number.isFinite(id)
      ? {
          kind: "absence",
          segments: [],
          absenceTypeId: id,
          customStartTime: null,
          customEndTime: null,
          seriesId: null,
          fromRecurring: true,
        }
      : null;
  }

  if (value.startsWith("s:")) {
    const id = Number(value.slice(2));
    const assignment = Number.isFinite(id)
      ? assignments.find((candidate) => candidate.id === id)
      : null;
    if (!assignment?.jobId) return null;
    return {
      kind: "worked",
      segments: [
        {
          shiftId: assignment.shiftId ?? assignment.categoryId ?? null,
          jobId: assignment.jobId,
          position: 0,
        },
      ],
      absenceTypeId: null,
      customStartTime: null,
      customEndTime: null,
      seriesId: null,
      fromRecurring: true,
    };
  }

  if (value.startsWith("abs:")) {
    const absenceLabel = value.slice(4);
    const absenceType = absenceTypes.find((candidate) => candidate.label === absenceLabel);
    return absenceType
      ? {
          kind: "absence",
          segments: [],
          absenceTypeId: absenceType.id,
          customStartTime: null,
          customEndTime: null,
          seriesId: null,
          fromRecurring: true,
        }
      : null;
  }

  // Focus areas can share a label: take the person's own, or the only match,
  // and drop a value that could be either.
  const matches = assignments.filter((candidate) => candidate.label === value);
  const assignment =
    matches.find(
      (candidate) =>
        candidate.focusAreaId != null && employeeFocusAreaIds.includes(candidate.focusAreaId),
    ) ?? (matches.length === 1 ? matches[0] : undefined);
  if (!assignment?.jobId) return null;
  return {
    kind: "worked",
    segments: [
      {
        shiftId: assignment.shiftId ?? assignment.categoryId ?? null,
        jobId: assignment.jobId,
        position: 0,
      },
    ],
    absenceTypeId: null,
    customStartTime: null,
    customEndTime: null,
    seriesId: null,
    fromRecurring: true,
  };
}

interface RecurringPillShift {
  assignment: AssignmentDefinition | null;
  shiftCategory: ShiftCategory | null;
  job: JobDefinition | null;
  segmentKey: string;
  isDirty: boolean;
}

function recurringSegmentKey(segment: { shiftId: number | null; jobId: number }): string {
  return `${segment.shiftId ?? "null"}:${segment.jobId}`;
}

/** The day's shifts that aren't saved yet: a shift added beside a saved one is the only one marked. */
export function unsavedSegmentKeys(
  saved: ScheduleCellInput | null,
  current: ScheduleCellInput | null,
): Set<string> {
  const savedKeys = new Set(
    saved?.kind === "worked" ? saved.segments.map((segment) => recurringSegmentKey(segment)) : [],
  );
  return new Set(
    (current?.kind === "worked" ? current.segments : [])
      .map((segment) => recurringSegmentKey(segment))
      .filter((key) => !savedKeys.has(key)),
  );
}

type RecurringShiftPillProps = {
  pills: RecurringPillShift[];
  absenceType: AbsenceType | null;
  isDirty: boolean;
  shiftDisplayMode: ShiftDisplayMode;
};

const PILL_INSET: React.CSSProperties = {
  position: "absolute",
  top: 4,
  right: 4,
  bottom: 4,
  left: 4,
};

function RecurringShiftPill({
  pills,
  absenceType,
  isDirty,
  shiftDisplayMode,
}: RecurringShiftPillProps) {
  const shifts = pills.filter((pill) => pill.assignment != null);

  if (shifts.length < 2) {
    return (
      <RecurringPillFace
        shift={shifts[0] ?? null}
        absenceType={shifts.length > 0 ? null : absenceType}
        isDirty={shifts[0]?.isDirty ?? isDirty}
        shiftDisplayMode={shiftDisplayMode}
        frame={PILL_INSET}
        kind="single"
      />
    );
  }

  return (
    <div style={{ ...PILL_INSET, display: "flex", gap: SIDE_BY_SIDE_SHIFT_GAP }}>
      {shifts.map((shift, index) => (
        <RecurringPillFace
          key={index}
          shift={shift}
          absenceType={null}
          isDirty={shift.isDirty}
          shiftDisplayMode={shiftDisplayMode}
          frame={{ position: "relative", flex: 1, minWidth: 0 }}
          kind="multi"
        />
      ))}
    </div>
  );
}

function RecurringPillFace({
  shift,
  absenceType,
  isDirty,
  shiftDisplayMode,
  frame,
  kind,
}: {
  shift: RecurringPillShift | null;
  absenceType: AbsenceType | null;
  isDirty: boolean;
  shiftDisplayMode: ShiftDisplayMode;
  frame: React.CSSProperties;
  kind: "single" | "multi";
}) {
  const { resolvedTheme } = useTheme();
  const isDarkTheme = resolvedTheme === "dark";
  const assignment = shift?.assignment ?? null;
  const shiftCategory = shift?.shiftCategory ?? null;
  const job = shift?.job ?? null;

  if (!assignment && !absenceType) {
    // An empty day is blank, as on the schedule; only a day cleared and not yet saved is marked.
    if (!isDirty) return null;
    return (
      <Hint content={hint("Cleared, not saved yet")}>
        <div
          style={{
            ...frame,
            background: "transparent",
            border: "2px dashed var(--dg-color-text-subtle)",
            borderRadius: "var(--dg-radius-md)",
          }}
        />
      </Hint>
    );
  }

  const isNameMode = shiftDisplayMode === "name";
  const absenceFill =
    !assignment && absenceType ? absenceStripeFill(absenceType.color, isDarkTheme) : null;
  const rawPillBackground = assignment?.color ?? absenceType!.color;
  const rawPillText = assignment?.text ?? absenceType!.text;
  const darkPill = isDarkTheme && !absenceFill ? toDarkPillColors(rawPillBackground) : null;
  const pillBackground = absenceFill?.background ?? darkPill?.bg ?? rawPillBackground;
  const pillText = absenceFill?.text ?? darkPill?.text ?? rawPillText;
  const displayParts = assignment
    ? buildShiftDisplayParts({
        shift: shiftCategory,
        job,
        assignment,
        shiftDisplayMode,
      })
    : {
        primaryLabel: isNameMode ? absenceType!.name || absenceType!.label : absenceType!.label,
        secondaryLabel: null,
      };

  const fullName = assignment
    ? buildShiftDisplayParts({ shift: shiftCategory, job, assignment, shiftDisplayMode: "name" })
    : null;
  const hintLines = recurringPillHintLines({
    shift: fullName
      ? {
          name: fullName.primaryLabel,
          jobName: fullName.secondaryLabel,
          startTime: assignment?.defaultStartTime ?? null,
          endTime: assignment?.defaultEndTime ?? null,
        }
      : null,
    absenceName: assignment ? null : absenceType!.name || absenceType!.label,
    isDirty,
  });

  const face = (
    <div
      data-shift-pill={kind}
      style={{
        ...frame,
        background: pillBackground,
        border: isDirty ? `2px dashed ${pillText}` : FILLED_PILL_BORDER,
        borderRadius: "var(--dg-radius-md)",
        color: pillText,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        padding: isNameMode ? "2px 6px" : "2px 3px",
        paddingTop: 2,
        overflow: "hidden",
      }}
    >
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: displayParts.secondaryLabel ? 1 : 0,
          maxWidth: "100%",
          minWidth: 0,
        }}
      >
        <span
          style={
            isNameMode
              ? {
                  fontSize: "var(--dg-fs-caption)",
                  fontWeight: 600,
                  lineHeight: 1.2,
                  paddingTop: "0.1em",
                  marginTop: "-0.1em",
                  textAlign: "center" as const,
                  maxWidth: "100%",
                  overflowWrap: "break-word" as const,
                  display: "-webkit-box",
                  WebkitBoxOrient: "vertical" as const,
                  WebkitLineClamp: displayParts.secondaryLabel ? 1 : 2,
                  overflow: "hidden",
                }
              : {
                  fontSize: "var(--dg-fs-title)",
                  fontWeight: 600,
                  lineHeight: 1.2,
                  whiteSpace: "nowrap",
                  minWidth: 0,
                  overflowX: "clip",
                  textOverflow: "ellipsis",
                  maxWidth: "100%",
                }
          }
        >
          {displayParts.primaryLabel}
        </span>
        {displayParts.secondaryLabel ? (
          <span
            style={{
              fontSize: "var(--dg-fs-footnote)",
              fontWeight: 700,
              lineHeight: 1.3,
              opacity: 0.78,
              whiteSpace: "nowrap",
              minWidth: 0,
              overflowX: "clip",
              textOverflow: "ellipsis",
              maxWidth: "100%",
            }}
          >
            {displayParts.secondaryLabel}
          </span>
        ) : null}
      </div>
    </div>
  );
  return hintLines ? <Hint content={hintLines.map((line) => hint(line))}>{face}</Hint> : face;
}

export interface RecurringScheduleSectionProps {
  focusAreaLabel?: string;
  employees: Employee[];
  orgId: string;
  currentUserId: string | null;
  assignments: AssignmentDefinition[];
  shiftCategories?: ShiftCategory[];
  jobs?: JobDefinition[];
  orgRoles?: NamedItem[];
  assignmentMap: Map<number, string>;
  canManage: boolean;
  focusAreas: FocusArea[];
  certifications: NamedItem[];
  absenceTypes?: AbsenceType[];
  shiftDisplayMode?: ShiftDisplayMode;
  defaultShiftEnabled?: boolean;
}

export function RecurringScheduleSection({
  employees,
  orgId,
  currentUserId,
  assignments,
  shiftCategories = [],
  jobs = [],
  orgRoles = [],
  assignmentMap,
  canManage,
  focusAreas,
  certifications,
  absenceTypes = [],
  shiftDisplayMode = "code",
  defaultShiftEnabled = true,
  focusAreaLabel = DEFAULT_ORGANIZATION_LABELS.focusArea,
}: RecurringScheduleSectionProps) {
  const isMobile = useMediaQuery(MOBILE);
  const isNameMode = shiftDisplayMode === "name";
  const absenceTypeMap = useMemo(
    () =>
      new Map(
        absenceTypes.map((absenceType) => [
          absenceType.id,
          isNameMode ? absenceType.name || absenceType.label : absenceType.label,
        ]),
      ),
    [absenceTypes, isNameMode],
  );
  const absenceTypeIdMap = useMemo(
    () => new Map(absenceTypes.map((absenceType) => [absenceType.id, absenceType])),
    [absenceTypes],
  );
  const shiftCategoryById = useMemo(
    () => new Map(shiftCategories.map((shiftCategory) => [shiftCategory.id, shiftCategory])),
    [shiftCategories],
  );
  const assignmentBySegmentKey = useMemo(
    () =>
      new Map(
        assignments
          .filter((assignment) => !assignment.archivedAt && assignment.jobId != null)
          .map((assignment) => [
            `${assignment.shiftId ?? assignment.categoryId ?? "null"}:${assignment.jobId}`,
            assignment,
          ]),
      ),
    [assignments],
  );
  const jobById = useMemo(() => new Map(jobs.map((job) => [job.id, job])), [jobs]);
  const queryClient = useQueryClient();
  const recurringShiftsQuery = useQuery({
    queryKey: queryKeys.recurringShifts.all(orgId),
    queryFn: () => fetchRecurringShifts(orgId, undefined, assignmentMap, false, absenceTypeMap),
  });
  const preferencesQuery = useQuery({
    queryKey: queryKeys.recurringShifts.preferences(orgId),
    queryFn: () => fetchShiftPreferences(orgId),
  });
  const preferenceByEmployee = useMemo(
    () =>
      new Map(
        (preferencesQuery.data ?? []).map(({ employeeId, mode, shiftIds }) => [
          employeeId,
          { mode, shiftIds },
        ]),
      ),
    [preferencesQuery.data],
  );
  const jobPreferencesQuery = useQuery({
    queryKey: queryKeys.recurringShifts.jobPreferences(orgId),
    queryFn: () => fetchJobPreferences(orgId),
  });
  const jobPreferenceByEmployee = useMemo(
    () =>
      new Map(
        (jobPreferencesQuery.data ?? []).map(({ employeeId, mode, jobIds }) => [
          employeeId,
          { mode, jobIds },
        ]),
      ),
    [jobPreferencesQuery.data],
  );
  const [editingPreferenceFor, setEditingPreferenceFor] = useState<Employee | null>(null);
  const focusAreaName = useCallback(
    (focusAreaId: number) => focusAreas.find((area) => area.id === focusAreaId)?.name,
    [focusAreas],
  );
  const staffColumnWidth = useStaffColumnWidth(
    employees.map((employee) => ({
      name: getEmployeeDisplayName(employee),
      designation: getCertAbbr(employee.certificationId, certifications, true) || null,
    })),
    { name: [600, 14], detail: [400, 12], designation: [400, 12] },
    // Padding (12 + 12), the 24px avatar and its 8px gap, and a little slack for borders.
    { chrome: 60, designationGap: 8, ...staffColumnLimits(isMobile) },
  );
  const gridColumns = `${staffColumnWidth}px repeat(7, minmax(${isMobile ? 44 : 72}px, 1fr)) ${
    isMobile ? "128px" : "minmax(180px, 1.6fr)"
  }`;
  // The shifts a person can be given: their focus areas' own and the global ones.
  const shiftsFor = useCallback(
    (employee: Employee) =>
      shiftCategories.filter(
        (shift) =>
          !shift.archivedAt &&
          (shift.focusAreaId == null || employee.focusAreaIds.includes(shift.focusAreaId)),
      ),
    [shiftCategories],
  );
  // The jobs a person can be given: qualified, and placed in one of their focus areas or any.
  const jobsFor = useCallback(
    (employee: Employee) =>
      jobs.filter((job) => {
        if (job.archivedAt) return false;
        const areas = job.focusAreaIds?.length
          ? job.focusAreaIds
          : job.focusAreaId != null
            ? [job.focusAreaId]
            : [];
        return (
          (areas.length === 0 || areas.some((area) => employee.focusAreaIds.includes(area))) &&
          isEmployeeQualifiedForJob(employee, job, [], orgRoles)
        );
      }),
    [jobs, orgRoles],
  );
  const savePreferences = useCallback(
    async (employeeId: string, preferences: PreferencesSave) => {
      if (preferences.shift === undefined && preferences.job === undefined) return;
      try {
        // Both finish before the lists are read again, even when one fails.
        const saves = await Promise.allSettled([
          preferences.shift !== undefined &&
            saveShiftPreference(orgId, employeeId, preferences.shift),
          preferences.job !== undefined && saveJobPreference(orgId, employeeId, preferences.job),
        ]);
        const failed = saves.find((save) => save.status === "rejected");
        if (failed) throw failed.reason;
        toast.success("Preferences saved");
      } catch (error) {
        toast.error(formatClientErrorMessage(error, "Couldn't save that preference. Try again."));
        throw error;
      } finally {
        // Either may have saved before the other failed.
        await Promise.all([
          queryClient.invalidateQueries({
            queryKey: queryKeys.recurringShifts.preferences(orgId),
          }),
          queryClient.invalidateQueries({
            queryKey: queryKeys.recurringShifts.jobPreferences(orgId),
          }),
        ]);
      }
    },
    [orgId, queryClient],
  );
  const allSchedules = useMemo<RecurringScheduleDraft>(() => {
    const schedules: RecurringScheduleDraft = {};
    for (const recurringShift of recurringShiftsQuery.data ?? []) {
      if (!schedules[recurringShift.empId]) {
        schedules[recurringShift.empId] = {};
      }
      if (!(recurringShift.dayOfWeek in schedules[recurringShift.empId])) {
        schedules[recurringShift.empId][recurringShift.dayOfWeek] = recurringShift.input;
      }
    }
    return schedules;
  }, [recurringShiftsQuery.data]);
  const loading = recurringShiftsQuery.isPending;
  const [dirtySchedules, setDirtySchedules] = useState<RecurringScheduleDraft>({});
  const [activeCell, setActiveCell] = useState<{
    empId: string;
    dayIndex: number;
  } | null>(null);
  const [activeCellEl, setActiveCellEl] = useState<HTMLElement | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedDraftTimestamp, setSavedDraftTimestamp] = useState<string | null>(null);
  // A restored or saved draft is already on the server; only edits made since
  // would be lost by leaving.
  const [editedSinceDraft, setEditedSinceDraft] = useState(false);
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [filterFocusArea, setFilterFocusArea] = useState<number | "">("");

  useEffect(() => {
    if (recurringShiftsQuery.isError) {
      setError(
        formatClientErrorMessage(recurringShiftsQuery.error, "Couldn't load recurring schedules."),
      );
    }
  }, [recurringShiftsQuery.isError, recurringShiftsQuery.error]);

  // Draft recovery: fetch the saved local draft for the current user and merge.
  // Only run once per (org, user) after the server data has resolved.
  const draftLoadedRef = useRef<string | null>(null);
  useEffect(() => {
    if (recurringShiftsQuery.isPending || !canManage || !currentUserId) return;
    const key = `${orgId}:${currentUserId}`;
    if (draftLoadedRef.current === key) return;
    draftLoadedRef.current = key;

    let cancelled = false;
    void (async () => {
      try {
        const draft = await getRecurringDraft(orgId, currentUserId);
        if (!cancelled && draft?.draftData && Object.keys(draft.draftData).length > 0) {
          const migrated: RecurringScheduleDraft = {};
          for (const [employeeId, employeeDirty] of Object.entries(draft.draftData)) {
            for (const [dayKey, value] of Object.entries(employeeDirty)) {
              const migratedValue = migrateLegacyDraftValue(
                value,
                assignments,
                absenceTypes,
                employees.find((employee) => employee.id === employeeId)?.focusAreaIds ?? [],
              );
              if (migratedValue !== null) {
                if (!migrated[employeeId]) {
                  migrated[employeeId] = {};
                }
                migrated[employeeId][Number(dayKey)] = migratedValue;
              }
            }
          }
          if (Object.keys(migrated).length > 0) {
            setDirtySchedules(migrated);
            setSavedDraftTimestamp(draft.savedAt);
            setEditedSinceDraft(false);
          }
        }
      } catch {
        // Draft recovery is non-critical.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    absenceTypes,
    assignments,
    canManage,
    currentUserId,
    employees,
    orgId,
    recurringShiftsQuery.isPending,
  ]);

  const hasDirtyChanges = Object.keys(dirtySchedules).length > 0;
  const dirtyCount = Object.values(dirtySchedules).reduce(
    (sum, employeeDirty) => sum + Object.keys(employeeDirty).length,
    0,
  );

  function getEffectiveInput(empId: string, dayIndex: number): ScheduleCellInput | null {
    if (dirtySchedules[empId] && dayIndex in dirtySchedules[empId]) {
      return dirtySchedules[empId][dayIndex];
    }
    return allSchedules[empId]?.[dayIndex] ?? null;
  }

  function resolveRecurringDisplay(input: ScheduleCellInput | null): {
    pills: RecurringPillShift[];
    absenceType: AbsenceType | null;
    label: string | null;
    segments: ShiftJobSegment[];
  } {
    if (!input) {
      return { pills: [], absenceType: null, label: null, segments: [] };
    }

    if (input.kind === "absence") {
      const absenceType =
        input.absenceTypeId != null ? (absenceTypeIdMap.get(input.absenceTypeId) ?? null) : null;
      return {
        pills: [],
        absenceType,
        label: absenceType
          ? isNameMode
            ? absenceType.name || absenceType.label
            : absenceType.label
          : null,
        segments: [],
      };
    }

    const resolved = input.segments.map((segment, index) => {
      const assignment =
        assignmentBySegmentKey.get(`${segment.shiftId ?? "null"}:${segment.jobId}`) ?? null;
      const shiftCategoryId =
        segment.shiftId ?? assignment?.shiftId ?? assignment?.categoryId ?? null;
      const shiftCategory =
        shiftCategoryId != null ? (shiftCategoryById.get(shiftCategoryId) ?? null) : null;
      const job = jobById.get(segment.jobId) ?? null;
      const displayParts = assignment
        ? buildShiftDisplayParts({
            shift: shiftCategory,
            job,
            assignment,
            shiftDisplayMode,
          })
        : {
            primaryLabel: isNameMode ? (job?.name ?? "?") : (job?.abbr ?? "?"),
            secondaryLabel: null,
          };
      const label = displayParts.secondaryLabel
        ? `${displayParts.primaryLabel} / ${displayParts.secondaryLabel}`
        : displayParts.primaryLabel;
      const displaySegment: ShiftJobSegment = {
        shiftId: segment.shiftId,
        jobId: segment.jobId,
        position: segment.position ?? index,
        assignmentId: assignment?.id ?? null,
        label: assignment?.label ?? displayParts.primaryLabel,
        shiftName: shiftCategory?.name ?? null,
        shiftAbbr: shiftCategory?.abbr ?? null,
        jobName: job?.name ?? null,
        jobAbbr: job?.abbr ?? null,
        focusAreaId: shiftCategory?.focusAreaId ?? assignment?.focusAreaId ?? null,
        showJobOnGrid: job?.showOnGrid ?? true,
        isShiftless: segment.shiftId == null,
        startTime: assignment?.defaultStartTime ?? null,
        endTime: assignment?.defaultEndTime ?? null,
      };
      return {
        pill: {
          assignment,
          shiftCategory,
          job,
          segmentKey: recurringSegmentKey(segment),
          isDirty: false,
        },
        label,
        segment: displaySegment,
      };
    });

    return {
      pills: resolved.map((entry) => entry.pill),
      absenceType: null,
      label: resolved.length > 0 ? resolved.map((entry) => entry.label).join(" and ") : null,
      segments: resolved.map((entry) => entry.segment),
    };
  }

  function handleCellChange(empId: string, dayIndex: number, newValue: ScheduleCellInput | null) {
    const original = allSchedules[empId]?.[dayIndex] ?? null;
    setEditedSinceDraft(true);
    setDirtySchedules((current) => {
      const employeeDirty = { ...(current[empId] ?? {}) };
      if (JSON.stringify(newValue) === JSON.stringify(original)) {
        delete employeeDirty[dayIndex];
      } else {
        employeeDirty[dayIndex] = newValue;
      }

      const next = { ...current };
      if (Object.keys(employeeDirty).length === 0) {
        delete next[empId];
      } else {
        next[empId] = employeeDirty;
      }
      return next;
    });
  }

  // Clearing takes away what isn't saved first, so a shift added beside a saved
  // one goes and the saved one stays; a day with nothing unsaved clears.
  function handleCellClear(empId: string, dayIndex: number) {
    const hasUnsaved = !!(dirtySchedules[empId] && dayIndex in dirtySchedules[empId]);
    handleCellChange(
      empId,
      dayIndex,
      hasUnsaved ? (allSchedules[empId]?.[dayIndex] ?? null) : null,
    );
  }

  function handleCellClick(empId: string, dayIndex: number, element: HTMLElement) {
    if (!canManage) return;
    if (activeCell?.empId === empId && activeCell?.dayIndex === dayIndex) {
      setActiveCell(null);
      setActiveCellEl(null);
    } else {
      setActiveCell({ empId, dayIndex });
      setActiveCellEl(element);
    }
  }

  function getTodayKey() {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  }

  async function handleSaveAll() {
    setSaving(true);
    setError(null);
    const todayKey = getTodayKey();
    const snapshot = dirtySchedules;
    const savedKeys = new Set<string>();
    const dropSavedEdits = () =>
      setDirtySchedules((current) => {
        const next: RecurringScheduleDraft = {};
        for (const [employeeId, employeeDirty] of Object.entries(current)) {
          for (const [dayKey, value] of Object.entries(employeeDirty)) {
            if (!savedKeys.has(`${employeeId}:${dayKey}`)) {
              if (!next[employeeId]) {
                next[employeeId] = {};
              }
              next[employeeId][Number(dayKey)] = value;
            }
          }
        }
        return next;
      });
    const refetchSaved = () =>
      queryClient.invalidateQueries({ queryKey: queryKeys.recurringShifts.all(orgId) });

    try {
      // As few requests as the per-save limit allows: one per cell meant 70
      // round trips for a 10x7 grid, each re-authorising server-side.
      const changes: RecurringShiftChange[] = [];
      for (const [employeeId, employeeDirty] of Object.entries(snapshot)) {
        for (const [dayKey, newValue] of Object.entries(employeeDirty)) {
          changes.push({ employeeId, dayOfWeek: Number(dayKey), input: newValue ?? null });
        }
      }

      for (let from = 0; from < changes.length; from += MAX_RECURRING_CHANGES_PER_SAVE) {
        const chunk = changes.slice(from, from + MAX_RECURRING_CHANGES_PER_SAVE);
        await saveRecurringShifts(orgId, chunk, todayKey);
        for (const change of chunk) savedKeys.add(`${change.employeeId}:${change.dayOfWeek}`);
      }

      await refetchSaved();
      dropSavedEdits();
      setSavedDraftTimestamp(null);
      setEditedSinceDraft(false);
      if (currentUserId) {
        await deleteRecurringDraft(orgId, currentUserId).catch(() => {});
      }
      toast.success("Recurring schedules saved");
    } catch (err: unknown) {
      const message = formatClientErrorMessage(err, "Couldn't save recurring schedules.");
      if (savedKeys.size > 0) {
        await refetchSaved();
        dropSavedEdits();
      }
      setError(
        changeFailedMessage(
          savedKeys.size > 0
            ? `${message} Some changes were saved. The ones still marked weren't.`
            : message,
        ),
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveDraft(): Promise<boolean> {
    try {
      if (!currentUserId) {
        toast.error("Not authenticated");
        return false;
      }
      await saveRecurringDraft(orgId, currentUserId, dirtySchedules);
      setSavedDraftTimestamp(new Date().toISOString());
      setEditedSinceDraft(false);
      toast.success("Draft saved");
      return true;
    } catch (err: unknown) {
      Sentry.captureException(err);
      toast.error(formatClientErrorMessage(err, "Couldn't save that draft."));
      return false;
    }
  }

  async function handleDiscardDraft() {
    setEditedSinceDraft(false);
    setDirtySchedules({});
    setSavedDraftTimestamp(null);
    if (currentUserId) {
      await deleteRecurringDraft(orgId, currentUserId).catch(() => {});
    }
  }

  // Latched so a double-click can't write the same draft twice and stamp two
  // "Draft saved" toasts on top of each other.
  const saveDraft = useAsyncAction(handleSaveDraft);
  // Saving publishes to Auto-build after a confirmation, so leaving offers to
  // keep the edits as a draft instead, which is what Save draft does.
  useNavigationGuard("recurring-schedule", {
    isDirty: () => hasDirtyChanges && editedSinceDraft && !saving,
    save: currentUserId ? handleSaveDraft : undefined,
  });

  const filteredEmployees = useMemo(
    () =>
      employees.filter((employee) => {
        const matchesSearch =
          !searchQuery ||
          getEmployeeDisplayName(employee).toLowerCase().includes(searchQuery.toLowerCase());
        const matchesFocusArea =
          !filterFocusArea || employee.focusAreaIds.includes(filterFocusArea);
        return matchesSearch && matchesFocusArea;
      }),
    [employees, filterFocusArea, searchQuery],
  );

  useEffect(() => {
    if (activeCell && !filteredEmployees.some((employee) => employee.id === activeCell.empId)) {
      setActiveCell(null);
      setActiveCellEl(null);
    }
  }, [activeCell, filteredEmployees]);

  const sortedEmployees = useMemo(
    () =>
      [...filteredEmployees].sort(
        (firstEmployee, secondEmployee) => firstEmployee.seniority - secondEmployee.seniority,
      ),
    [filteredEmployees],
  );

  const focusAreaOptions: SelectOption<number | "">[] = useMemo(
    () => [
      { value: "" as const, label: `All ${pluralLabelNoun(focusAreaLabel)}` },
      ...focusAreas.map((focusArea) => ({
        value: focusArea.id,
        label: focusArea.name,
      })),
    ],
    [focusAreas, focusAreaLabel],
  );

  const activeCellEmp = activeCell
    ? (employees.find((employee) => employee.id === activeCell.empId) ?? null)
    : null;

  const pausedDays = countPausedRecurringDays(
    recurringShiftsQuery.data ?? [],
    jobs,
    defaultShiftEnabled,
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16, width: "100%" }}>
      <ProgressBar loading={loading} />
      {pausedDays > 0 && <Banner tone="warning">{pausedRecurringDaysMessage(pausedDays)}</Banner>}
      {editingPreferenceFor && (
        <PreferencesModal
          person={{ ...editingPreferenceFor, name: getEmployeeDisplayName(editingPreferenceFor) }}
          shifts={shiftsFor(editingPreferenceFor)}
          jobs={jobsFor(editingPreferenceFor)}
          focusAreaName={focusAreaName}
          shiftPreference={preferenceByEmployee.get(editingPreferenceFor.id)}
          jobPreference={jobPreferenceByEmployee.get(editingPreferenceFor.id)}
          onSave={(preferences) => savePreferences(editingPreferenceFor.id, preferences)}
          onClose={() => setEditingPreferenceFor(null)}
        />
      )}
      {hasDirtyChanges && canManage && (
        <div
          style={{
            position: "sticky",
            top: 0,
            zIndex: 20,
            background: "var(--dg-color-banner-info-bg)",
            border: "1px solid var(--dg-color-banner-info-border)",
            borderRadius: "var(--dg-btn-radius)",
            padding: isMobile ? "9px 11px" : "9px 19px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            boxShadow: "0 2px 8px rgba(0,0,0,0.06)",
            flexWrap: "wrap",
            gap: 8,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <PencilLine size={16} color="var(--dg-color-banner-info-icon)" aria-hidden="true" />
            <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
              <span
                style={{
                  fontSize: "var(--dg-fs-label)",
                  fontWeight: 600,
                  color: "var(--dg-color-text-primary)",
                }}
              >
                {dirtyCount} unsaved change{dirtyCount !== 1 ? "s" : ""}
              </span>
              {savedDraftTimestamp && (
                <span
                  style={{
                    fontSize: "var(--dg-fs-footnote)",
                    color: "var(--dg-color-text-primary)",
                  }}
                >
                  Draft saved {formatDateTimeLabel(savedDraftTimestamp)}
                </span>
              )}
            </div>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <Button
              onClick={saveDraft.run}
              disabled={saveDraft.isRunning}
              className="dg-btn dg-btn-secondary"
              style={{ padding: "6px 14px", fontSize: "var(--dg-fs-caption)" }}
            >
              <ButtonLoading loading={saveDraft.isRunning} spinnerSize={14}>
                Save Draft
              </ButtonLoading>
            </Button>
            <Button
              onClick={() => setConfirmingDiscard(true)}
              className="dg-btn dg-btn-ghost"
              style={{
                padding: "6px 14px",
                fontSize: "var(--dg-fs-caption)",
                color: "var(--dg-color-danger-text)",
              }}
            >
              Discard
            </Button>
            <Button
              onClick={() => handleSaveAll()}
              disabled={saving}
              className="dg-btn dg-btn-primary"
              style={{ padding: "6px 18px", fontSize: "var(--dg-fs-caption)" }}
            >
              <ButtonLoading loading={saving}>{EDITOR_ACTION_LABELS.save}</ButtonLoading>
            </Button>
          </div>
        </div>
      )}

      <div>
        <h1
          data-tour="people-recurring-title"
          style={{
            margin: 0,
            fontSize: "var(--dg-type-page-title-size)",
            fontWeight: 700,
            color: "var(--dg-color-text-primary)",
          }}
        >
          Recurring schedules
        </h1>
        <p
          style={{
            margin: "6px 0 0",
            fontSize: "var(--dg-fs-label)",
            color: "var(--dg-color-text-muted)",
          }}
        >
          Click a cell to assign a shift.
        </p>
      </div>

      <div
        className="dg-field-raised"
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: isMobile ? 8 : 12,
        }}
      >
        {focusAreas.length > 0 && (
          <CustomSelect
            value={filterFocusArea}
            options={focusAreaOptions}
            onChange={setFilterFocusArea}
            fontSize={12}
          />
        )}
        <div style={{ flex: 1, minWidth: isMobile ? "100%" : 0 }} />
        <div style={{ position: "relative", width: isMobile ? "100%" : undefined }}>
          <Search
            size={14}
            color="var(--dg-color-text-faint)"
            style={{
              position: "absolute",
              left: 10,
              top: "50%",
              transform: "translateY(-50%)",
              pointerEvents: "none",
            }}
          />
          <input
            type="text"
            placeholder="Search"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            onKeyDown={clearSearchOnEscape(() => setSearchQuery(""))}
            aria-label="Search people"
            className="placeholder:text-[var(--dg-color-text-faint)]"
            style={{
              padding: `7px ${searchQuery ? SEARCH_CLEAR_PADDING : 10}px 7px 32px`,
              border: "1px solid var(--dg-color-border)",
              borderRadius: "var(--dg-btn-radius)",
              fontSize: "var(--dg-fs-caption)",
              outline: "none",
              width: isMobile ? "100%" : 180,
              background: "var(--dg-color-field)",
              fontFamily: "inherit",
              transition: "border-color var(--dg-duration-fast) ease",
            }}
            onFocus={(event) => {
              event.currentTarget.style.borderColor = "var(--dg-color-border-focus)";
            }}
            onBlur={(event) => {
              event.currentTarget.style.borderColor = "var(--dg-color-border)";
            }}
          />
          {searchQuery && <SearchClearButton onClear={() => setSearchQuery("")} />}
        </div>
      </div>

      {loading ? null : employees.length === 0 ? (
        <EmptyState
          size="compact"
          title="No staff members"
          description="Add staff on the People page to set up recurring schedules."
        />
      ) : sortedEmployees.length === 0 ? (
        <EmptyState
          size="compact"
          title="No one matches your search or filter"
          action={
            <Button
              onClick={() => {
                setSearchQuery("");
                setFilterFocusArea("");
              }}
              className="dg-btn dg-btn-secondary"
            >
              Clear filters
            </Button>
          }
        />
      ) : (
        <div
          style={{
            background: "var(--dg-color-surface)",
            borderRadius: "var(--dg-radius-md)",
            border: "1px solid var(--dg-color-border)",
            overflowX: "auto",
            boxShadow: BOX_SHADOW_CARD,
            position: "relative",
            WebkitOverflowScrolling: "touch",
          }}
        >
          <div
            style={{
              display: "grid",
              minWidth: isMobile ? 576 : undefined,
              gridTemplateColumns: gridColumns,
              background: "var(--dg-color-bg)",
              borderBottom: "1px solid var(--dg-color-table-divider-strong)",
            }}
          >
            <div
              style={{
                padding: "10px 12px",
                fontSize: "var(--dg-type-table-heading-size)",
                fontWeight: "var(--dg-type-table-heading-weight)",
                color: "var(--dg-type-table-heading-color)",
                textTransform: "none",
                letterSpacing: "var(--dg-type-table-heading-letter-spacing)",
                position: isMobile ? undefined : "sticky",
                left: isMobile ? undefined : 0,
                zIndex: isMobile ? undefined : 4,
                background: "var(--dg-color-bg)",
                borderRight: "1px solid var(--dg-color-border-light)",
                boxShadow: isMobile ? undefined : "2px 0 4px rgba(0,0,0,0.02)",
              }}
            >
              Staff
            </div>
            {DAY_LABELS.map((day) => (
              <div
                key={day}
                style={{
                  padding: "10px 4px",
                  fontSize: "var(--dg-type-table-heading-size)",
                  fontWeight: "var(--dg-type-table-heading-weight)",
                  color: "var(--dg-type-table-heading-color)",
                  textTransform: "none",
                  letterSpacing: "var(--dg-type-table-heading-letter-spacing)",
                  textAlign: "center",
                }}
              >
                {day}
              </div>
            ))}
            <div
              style={{
                padding: "10px 12px",
                fontSize: "var(--dg-type-table-heading-size)",
                fontWeight: "var(--dg-type-table-heading-weight)",
                color: "var(--dg-type-table-heading-color)",
                textTransform: "none",
                letterSpacing: "var(--dg-type-table-heading-letter-spacing)",
                borderLeft: "1px solid var(--dg-color-border-light)",
              }}
            >
              Preferences
            </div>
          </div>

          {sortedEmployees.map((employee, index) => {
            const isCurrentUser = !!(
              employee.userId &&
              currentUserId &&
              employee.userId === currentUserId
            );
            const rowBg = isCurrentUser ? "var(--dg-color-today-bg)" : "var(--dg-color-surface)";
            const certAbbr =
              employee.certificationId != null
                ? getCertAbbr(employee.certificationId, certifications, true)
                : null;
            const displayName = getEmployeeDisplayName(employee);

            return (
              <div
                key={employee.id}
                className="dg-table-row"
                style={{
                  display: "grid",
                  gridTemplateColumns: gridColumns,
                  minWidth: isMobile ? 576 : undefined,
                  borderTop: index === 0 ? "none" : "1px solid var(--dg-color-border-light)",
                  background: rowBg,
                  transition: "background var(--dg-duration-fast) ease",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    padding: "7px 12px",
                    borderRight: "1px solid var(--dg-color-border-light)",
                    position: isMobile ? undefined : "sticky",
                    left: isMobile ? undefined : 0,
                    zIndex: isMobile ? undefined : 3,
                    background: rowBg,
                    boxShadow: isMobile ? undefined : "2px 0 4px rgba(0,0,0,0.02)",
                  }}
                >
                  <PersonAvatar person={employee} name={displayName} size={24} />
                  <MaybeHint content={displayName}>
                    <div
                      style={{
                        flex: 1,
                        minWidth: 0,
                        fontWeight: 600,
                        fontSize: "var(--dg-fs-body-sm)",
                        color: "var(--dg-color-text-secondary)",
                        whiteSpace: "nowrap",
                        overflowX: "clip",
                        textOverflow: "ellipsis",
                      }}
                    >
                      {displayName}
                    </div>
                  </MaybeHint>
                  {certAbbr ? (
                    <MaybeHint content={getCertName(employee.certificationId, certifications)}>
                      <span
                        style={{
                          flexShrink: 0,
                          maxWidth: "45%",
                          fontSize: "var(--dg-fs-caption)",
                          color: "var(--dg-color-text-muted)",
                          whiteSpace: "nowrap",
                          minWidth: 0,
                          overflowX: "clip",
                          textOverflow: "ellipsis",
                        }}
                      >
                        {certAbbr}
                      </span>
                    </MaybeHint>
                  ) : null}
                </div>

                {DAY_LABELS.map((_, dayIdx) => {
                  const cellInput = getEffectiveInput(employee.id, dayIdx);
                  const {
                    pills: resolvedPills,
                    absenceType,
                    label: cellLabel,
                  } = resolveRecurringDisplay(cellInput);
                  const isDirty = !!(
                    dirtySchedules[employee.id] && dayIdx in dirtySchedules[employee.id]
                  );
                  const unsavedKeys = isDirty
                    ? unsavedSegmentKeys(allSchedules[employee.id]?.[dayIdx] ?? null, cellInput)
                    : null;
                  const pills = resolvedPills.map((pill) => ({
                    ...pill,
                    isDirty: unsavedKeys?.has(pill.segmentKey) ?? false,
                  }));

                  return (
                    <div
                      key={dayIdx}
                      className="dg-grid-cell"
                      data-interactive={canManage ? "true" : "false"}
                      data-addable={canManage ? "true" : undefined}
                      data-empty={
                        !absenceType && pills.every((pill) => pill.assignment == null)
                          ? "true"
                          : undefined
                      }
                      tabIndex={canManage ? 0 : -1}
                      role="gridcell"
                      aria-label={
                        cellLabel
                          ? `${getEmployeeDisplayName(employee)}, ${DAY_LABELS[dayIdx]}: ${cellLabel}`
                          : `${getEmployeeDisplayName(employee)}, ${DAY_LABELS[dayIdx]}: empty`
                      }
                      onClick={(event) => handleCellClick(employee.id, dayIdx, event.currentTarget)}
                      onKeyDown={(event) => {
                        if (canManage && (event.key === "Enter" || event.key === " ")) {
                          event.preventDefault();
                          handleCellClick(employee.id, dayIdx, event.currentTarget as HTMLElement);
                        }
                      }}
                      style={{
                        height: "var(--dg-grid-cell-height)",
                        borderLeft: "1px solid var(--dg-color-border-light)",
                      }}
                    >
                      <div className="dg-grid-cell__content">
                        <RecurringShiftPill
                          pills={pills}
                          absenceType={absenceType}
                          isDirty={isDirty}
                          shiftDisplayMode={shiftDisplayMode}
                        />
                      </div>
                    </div>
                  );
                })}
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    // With the button's own 8px, the text lines up with the header's 12px.
                    padding: "4px",
                    borderLeft: "1px solid var(--dg-color-border-light)",
                    minWidth: 0,
                  }}
                >
                  {(() => {
                    const preference =
                      preferenceByEmployee.get(employee.id) ??
                      jobPreferenceByEmployee.get(employee.id);
                    const text =
                      describePreferences(
                        preferenceByEmployee.get(employee.id),
                        jobPreferenceByEmployee.get(employee.id),
                        (id) => {
                          const shift = shiftCategoryById.get(id);
                          return shift
                            ? shiftDisplayName(shift, shiftCategories, focusAreaName)
                            : undefined;
                        },
                        (id) => jobById.get(id)?.name,
                      ) ?? "No preference";
                    const style = {
                      width: "100%",
                      textAlign: "left" as const,
                      fontSize: "var(--dg-fs-caption)",
                      color: preference
                        ? "var(--dg-color-text-primary)"
                        : "var(--dg-color-text-muted)",
                      whiteSpace: "normal" as const,
                      lineHeight: 1.3,
                    };
                    return canManage ? (
                      <button
                        type="button"
                        className="dg-btn dg-btn-ghost"
                        aria-label={`Preferences for ${getEmployeeDisplayName(employee)}: ${text}`}
                        // The pop-up starts from both preferences, so wait for them.
                        disabled={preferencesQuery.isPending || jobPreferencesQuery.isPending}
                        onClick={() => setEditingPreferenceFor(employee)}
                        style={{
                          ...style,
                          height: "auto",
                          padding: "6px 8px",
                          justifyContent: "flex-start",
                        }}
                      >
                        {text}
                      </button>
                    ) : (
                      <span style={{ ...style, padding: "6px 8px" }}>{text}</span>
                    );
                  })()}
                </div>
              </div>
            );
          })}

          {error && (
            <Banner tone="danger" className="mx-5 my-2.5">
              {error}
            </Banner>
          )}
        </div>
      )}

      {activeCell &&
        activeCellEmp &&
        (() => {
          const activeInput = getEffectiveInput(activeCell.empId, activeCell.dayIndex);
          const activeDisplay = resolveRecurringDisplay(activeInput);
          const currentAbsenceTypeId =
            activeInput?.kind === "absence" ? (activeInput.absenceTypeId ?? null) : null;

          return (
            <ShiftCellPopover
              anchorRef={activeCellEl}
              assignments={assignments}
              shiftCategories={shiftCategories}
              jobs={jobs}
              orgRoles={orgRoles}
              certifications={certifications}
              focusAreas={focusAreas}
              absenceTypes={absenceTypes}
              currentSegments={activeDisplay.segments}
              currentAbsenceTypeId={currentAbsenceTypeId}
              onSelect={(input) => handleCellChange(activeCell.empId, activeCell.dayIndex, input)}
              onClear={() => handleCellClear(activeCell.empId, activeCell.dayIndex)}
              onAbsenceSelect={(absenceType) =>
                handleCellChange(activeCell.empId, activeCell.dayIndex, {
                  kind: "absence",
                  segments: [],
                  absenceTypeId: absenceType.id,
                  customStartTime: null,
                  customEndTime: null,
                  seriesId: null,
                  fromRecurring: true,
                })
              }
              onClose={() => {
                setActiveCell(null);
                setActiveCellEl(null);
              }}
              empFocusAreaIds={activeCellEmp.focusAreaIds}
              empCertificationId={activeCellEmp.certificationId}
              empRoleIds={activeCellEmp.roleIds}
              shiftDisplayMode={shiftDisplayMode}
              defaultShiftEnabled={defaultShiftEnabled}
            />
          );
        })()}

      {confirmingDiscard ? (
        <ConfirmDialog
          title={`Discard ${dirtyCount} unsaved recurring schedule change${dirtyCount === 1 ? "" : "s"}?`}
          message="This can't be undone."
          confirmLabel="Discard"
          variant="danger"
          onConfirm={() => {
            setConfirmingDiscard(false);
            return handleDiscardDraft();
          }}
          onCancel={() => setConfirmingDiscard(false)}
        />
      ) : null}
    </div>
  );
}
