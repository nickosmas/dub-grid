"use client";

import { useState, useMemo } from "react";
import { createPortal } from "react-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { queryKeys } from "@/lib/query-keys";
import { toast } from "sonner";
import { Button } from "@/components/Button";
import { CloseButton } from "@/components/ui/CloseButton";
import { PersonAvatar, type AvatarPerson } from "@/components/ui/person-avatar";
import { ScrollOverflowCue } from "@/components/ui/ScrollOverflowCue";
import { fetchPublishHistory } from "@/features/schedule/client";
import { useAsyncAction } from "@/hooks/useAsyncAction";
import { useSlideoverClose } from "@/hooks/useSlideoverClose";
import { ButtonLoading } from "@/components/ButtonSpinner";
import { fmt12h } from "@/lib/utils";
import { formatPublishHistoryStamp } from "@/lib/publish-day-states";
import { formatActivityTimestamp } from "@/lib/activity-log-utils";
import { useOrganizationData } from "@/hooks/useOrganizationData";
import { Hint } from "@/components/ui/hint";
import { hint } from "@/components/ui/hint.types";
import type {
  NotePublishChange,
  PublishHistoryEntryWithName,
  PublishChange,
  AbsenceType,
  Employee,
  FocusArea,
  JobDefinition,
  ScheduleCellState,
  ShiftCategory,
  AssignmentDefinition,
} from "@/types";
import { useMediaQuery, MOBILE } from "@/hooks";
import { useViewerUserId } from "@/lib/use-viewer-user-id";
import { ChevronLeft, History, User } from "lucide-react";
import type { ShiftChangeResolvers } from "@dubgrid/schedule-core";
import { ShiftChangeCard } from "@/components/shift-change/ShiftChangeCard";
import {
  buildShiftChangeResolvers,
  describeCellStateChange,
  publishChangeHasStates,
} from "@/lib/shift-change-web";
import { EmptyState } from "@/components/EmptyState";
import ProgressBar from "@/components/ProgressBar";
import {
  createAssignmentDefinitionIdByPairMap,
  deriveAssignmentDefinitionIdsFromAssignments,
} from "@/lib/shift-job-segments";
import { buildAssignableShiftDisplayMap } from "@/lib/assignable-shifts";

interface PublishHistoryPanelProps {
  orgId: string;
  open: boolean;
  onClose: () => void;
  onSelectEntry: (entry: PublishHistoryEntryWithName) => void;
  assignments: AssignmentDefinition[];
  shiftCategories: ShiftCategory[];
  jobs: JobDefinition[];
  focusAreas: FocusArea[];
  employees: Employee[];
  absenceTypes: AbsenceType[];
  /** Every definition, archived ones included, so old changes keep their names. */
  allAssignmentDefinitions?: AssignmentDefinition[];
}

function formatDateRange(start: string, end: string): string {
  const s = new Date(start + "T00:00:00");
  const e = new Date(end + "T00:00:00");
  const opts: Intl.DateTimeFormatOptions = {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  };
  if (start === end) return s.toLocaleDateString("en-US", opts);
  return `${s.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })} - ${e.toLocaleDateString("en-US", opts)}`;
}

function ChangeBreakdown({
  changes,
  noteChanges,
}: {
  changes: PublishChange[];
  noteChanges: NotePublishChange[];
}) {
  const newCount = changes.filter((c) => c.kind === "new").length;
  const modCount = changes.filter((c) => c.kind === "modified").length;
  const delCount = changes.filter((c) => c.kind === "deleted").length;
  const noteCount = noteChanges.length;

  return (
    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
      {newCount > 0 && (
        <span
          style={{
            fontSize: "var(--dg-fs-footnote)",
            padding: "2px 6px",
            borderRadius: "var(--dg-radius-xs)",
            background: "var(--dg-color-success-bg)",
            color: "var(--dg-color-success-text)",
            fontWeight: 600,
          }}
        >
          {newCount} new
        </span>
      )}
      {modCount > 0 && (
        <span
          style={{
            fontSize: "var(--dg-fs-footnote)",
            padding: "2px 6px",
            borderRadius: "var(--dg-radius-xs)",
            background: "var(--dg-color-info-bg)",
            color: "var(--dg-color-info-text)",
            fontWeight: 600,
          }}
        >
          {modCount} changed
        </span>
      )}
      {delCount > 0 && (
        <span
          style={{
            fontSize: "var(--dg-fs-footnote)",
            padding: "2px 6px",
            borderRadius: "var(--dg-radius-xs)",
            background: "var(--dg-color-danger-bg)",
            color: "var(--dg-color-danger-text)",
            fontWeight: 600,
          }}
        >
          {delCount} removed
        </span>
      )}
      {/* Notes carry no grid tone, matching the draft banner's own note chip. */}
      {noteCount > 0 && (
        <span
          style={{
            fontSize: "var(--dg-fs-footnote)",
            padding: "2px 6px",
            borderRadius: "var(--dg-radius-xs)",
            background: "var(--dg-color-surface-alt)",
            color: "var(--dg-color-text-secondary)",
            fontWeight: 600,
          }}
        >
          {noteCount} note{noteCount !== 1 ? "s" : ""}
        </span>
      )}
    </div>
  );
}

/** Resolve a shift/absence label from change data. Shows the exact absence type. */
function resolveLabel(
  codeIds: number[] | undefined,
  state: ScheduleCellState | null | undefined,
  absenceTypeId: number | null | undefined,
  assignmentIdByPair: Map<string, number>,
  assignmentLabelMap: Map<number, string>,
  absenceTypeMap: Map<number, string>,
): string {
  if (state != null) {
    if (state.kind === "absence") {
      return absenceTypeMap.get(state.absenceTypeId ?? -1) ?? `Absence #${state.absenceTypeId}`;
    }
    if (state.kind === "worked") {
      const orderedSegments = [...state.segments].sort((a, b) => a.position - b.position);
      const derivedIds = deriveAssignmentDefinitionIdsFromAssignments(
        {
          shiftIds: orderedSegments.map((segment) => segment.shiftId),
          jobIds: orderedSegments.map((segment) => segment.jobId),
        },
        assignmentIdByPair,
      );
      if (derivedIds.length > 0) {
        const shifts = derivedIds.map((id) => assignmentLabelMap.get(id) ?? "?");
        // A worked cell's absence for the rest of the day reads last: D/E/Sick.
        const restOfDay =
          state.absenceTypeId != null
            ? [absenceTypeMap.get(state.absenceTypeId) ?? `Absence #${state.absenceTypeId}`]
            : [];
        return [...shifts, ...restOfDay].join("/");
      }
    }
  }
  if (absenceTypeId != null) {
    return absenceTypeMap.get(absenceTypeId) ?? `Absence #${absenceTypeId}`;
  }
  if ((codeIds?.length ?? 0) > 0) {
    return (codeIds ?? []).map((id) => assignmentLabelMap.get(id) ?? "?").join("/");
  }
  return "";
}

/** "07:00" → "7:00 AM"; a multi-shift "07:00|15:00" reads each part. */
function fmtTime(t: string): string {
  return t
    .split("|")
    .filter(Boolean)
    .map((part) => fmt12h(part))
    .join(" / ");
}

/** Format a time range concisely */
function fmtTimeRange(start?: string | null, end?: string | null): string {
  if (start && end) return `${fmtTime(start)} - ${fmtTime(end)}`;
  if (start) return fmtTime(start);
  if (end) return fmtTime(end);
  return "";
}

/** Check if canonical state + absence type are identical between from/to */
function sameCanonicalState(
  left: ScheduleCellState | null | undefined,
  right: ScheduleCellState | null | undefined,
): boolean {
  if (left == null || right == null) {
    return false;
  }
  if (left.kind !== right.kind) {
    return false;
  }
  if ((left.absenceTypeId ?? null) !== (right.absenceTypeId ?? null)) {
    return false;
  }

  const leftSegments =
    left.kind === "worked" ? [...left.segments].sort((a, b) => a.position - b.position) : [];
  const rightSegments =
    right.kind === "worked" ? [...right.segments].sort((a, b) => a.position - b.position) : [];

  return (
    leftSegments.length === rightSegments.length &&
    leftSegments.every((segment, index) => {
      const other = rightSegments[index];
      return other != null && segment.shiftId === other.shiftId && segment.jobId === other.jobId;
    })
  );
}

function sameShiftContent(change: PublishChange): boolean {
  if (change.fromState != null || change.toState != null) {
    return sameCanonicalState(change.fromState, change.toState);
  }
  const sameAbsence = (change.fromAbsenceTypeId ?? null) === (change.toAbsenceTypeId ?? null);
  const before = change.from ?? [];
  const after = change.to ?? [];
  const sameCodes = before.length === after.length && before.every((id, i) => id === after[i]);
  return sameAbsence && sameCodes;
}

/** Single change line with accurate descriptions for all edge cases */
function ChangeRow({
  change,
  assignmentIdByPair,
  assignmentLabelMap,
  absenceTypeMap,
  shiftChangeResolvers,
}: {
  change: PublishChange;
  assignmentIdByPair: Map<string, number>;
  assignmentLabelMap: Map<number, string>;
  absenceTypeMap: Map<number, string>;
  shiftChangeResolvers?: ShiftChangeResolvers;
}) {
  const dateObj = new Date(change.date + "T00:00:00");
  const dateStr = dateObj.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  const shiftChange =
    shiftChangeResolvers && publishChangeHasStates(change)
      ? describeCellStateChange(change.fromState, change.toState, change.date, shiftChangeResolvers)
      : null;
  if (shiftChange && shiftChange.kind !== "none") {
    return (
      <div className="flex flex-col gap-1.5 py-1">
        <span className="text-[12px] font-semibold text-text-secondary dg-tabular-nums">
          {dateStr}
        </span>
        <ShiftChangeCard change={shiftChange} layout="stacked" />
      </div>
    );
  }
  const fromLabel = resolveLabel(
    change.from,
    change.fromState,
    change.fromAbsenceTypeId,
    assignmentIdByPair,
    assignmentLabelMap,
    absenceTypeMap,
  );
  const toLabel = resolveLabel(
    change.to,
    change.toState,
    change.toAbsenceTypeId,
    assignmentIdByPair,
    assignmentLabelMap,
    absenceTypeMap,
  );

  // Determine if only custom times changed (same shift/absence, different times)
  const timeOnlyChange = change.kind === "modified" && sameShiftContent(change);

  const hadTime = change.fromCustomStart || change.fromCustomEnd;
  const hasTime = change.toCustomStart || change.toCustomEnd;
  const timeAdded = !hadTime && hasTime;
  const timeRemoved = hadTime && !hasTime;
  const timeEdited =
    hadTime &&
    hasTime &&
    (change.fromCustomStart !== change.toCustomStart ||
      change.fromCustomEnd !== change.toCustomEnd);

  // Build time annotation shown below the main line
  let timeAnnotation: string | null = null;
  if (timeAdded) {
    timeAnnotation = `Added time ${fmtTimeRange(change.toCustomStart, change.toCustomEnd)}`;
  } else if (timeRemoved) {
    timeAnnotation = "Removed custom time";
  } else if (timeEdited) {
    timeAnnotation = `Edited time to ${fmtTimeRange(change.toCustomStart, change.toCustomEnd)}`;
  }

  // For time-only changes, the main description should reflect the time change, not "M → M"
  let mainDescription: React.ReactNode;
  if (change.kind === "new") {
    const timePart = hasTime ? ` (${fmtTimeRange(change.toCustomStart, change.toCustomEnd)})` : "";
    mainDescription = (
      <span style={{ color: "var(--dg-color-success-text)" }}>
        {toLabel}
        {timePart}
      </span>
    );
    timeAnnotation = null; // already shown inline
  } else if (change.kind === "deleted") {
    mainDescription = (
      <span style={{ color: "var(--dg-color-danger-text)", textDecoration: "line-through" }}>
        {fromLabel}
      </span>
    );
  } else if (timeOnlyChange) {
    // Only times changed — don't show "M → M"
    mainDescription = (
      <span>
        {toLabel} ({timeAnnotation ?? "time updated"})
      </span>
    );
    timeAnnotation = null; // already shown inline
  } else {
    mainDescription = (
      <span>
        {fromLabel} → {toLabel}
      </span>
    );
  }

  return (
    <div
      style={{
        fontSize: "var(--dg-fs-footnote)",
        color: "var(--dg-color-text-secondary)",
        display: "flex",
        flexDirection: "column",
        gap: 1,
      }}
    >
      <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
        <span
          style={{
            width: 6,
            height: 6,
            borderRadius: "50%",
            flexShrink: 0,
            background:
              change.kind === "new"
                ? "var(--dg-color-success-text)"
                : change.kind === "modified"
                  ? "var(--dg-color-primary)"
                  : "var(--dg-color-danger-text)",
          }}
        />
        <span style={{ minWidth: 100 }}>{dateStr}</span>
        <span style={{ opacity: 0.5 }}>-</span>
        {mainDescription}
      </div>
      {timeAnnotation && (
        <div
          style={{
            paddingLeft: 22,
            fontSize: "var(--dg-fs-footnote)",
            color: "var(--dg-color-text-muted)",
            fontStyle: "italic",
          }}
        >
          {timeAnnotation}
        </div>
      )}
    </div>
  );
}

/** One published note, shown beside the cell changes for the same employee. */
function NoteChangeRow({ change }: { change: NotePublishChange }) {
  const dateStr = new Date(change.date + "T00:00:00").toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });

  return (
    <div
      style={{
        fontSize: "var(--dg-fs-footnote)",
        color: "var(--dg-color-text-secondary)",
        display: "flex",
        gap: 6,
        alignItems: "center",
      }}
    >
      {/* Hollow for a removal, the same way the grid draws a note it no longer
          carries. */}
      <span
        aria-hidden="true"
        style={{
          width: 6,
          height: 6,
          borderRadius: "50%",
          flexShrink: 0,
          boxSizing: "border-box",
          background: change.kind === "deleted" ? "transparent" : change.indicatorColor,
          border: change.kind === "deleted" ? `1.5px solid ${change.indicatorColor}` : undefined,
        }}
      />
      <span style={{ minWidth: 100 }}>{dateStr}</span>
      <span style={{ color: "var(--dg-color-text-muted)" }}>-</span>
      <span>
        {change.kind === "deleted" ? "Removed note" : "Added note"}: {change.indicatorName}
      </span>
    </div>
  );
}

type GroupedChange =
  | { type: "cell"; date: string; change: PublishChange }
  | { type: "note"; date: string; change: NotePublishChange };

/** Grouped expanded view: changes grouped by employee name */
/** Who published an entry: the viewer reads "You", as everywhere else. */
export function publisherLabel(
  entry: Pick<PublishHistoryEntryWithName, "publishedBy" | "publishedByName">,
  viewerUserId: string | null,
): string | null {
  if (entry.publishedBy && entry.publishedBy === viewerUserId) return "You";
  return entry.publishedByName;
}

export function ExpandedChangesGrouped({
  changes,
  noteChanges = [],
  assignmentIdByPair,
  assignmentLabelMap,
  empNameMap,
  personById,
  absenceTypeMap,
  shiftChangeResolvers,
}: {
  changes: PublishChange[];
  noteChanges?: NotePublishChange[];
  assignmentIdByPair: Map<string, number>;
  assignmentLabelMap: Map<number, string>;
  empNameMap: Map<string, string>;
  personById?: ReadonlyMap<string, AvatarPerson>;
  absenceTypeMap: Map<number, string>;
  shiftChangeResolvers?: ShiftChangeResolvers;
}) {
  if (changes.length === 0 && noteChanges.length === 0) return null;

  // Group changes by empId. Notes join their employee's list rather than
  // forming a section of their own: a publish is read per person, and a note
  // change was invisible here while its count still inflated the header.
  const grouped = new Map<string, GroupedChange[]>();
  const addToGroup = (empId: string, item: GroupedChange) => {
    const existing = grouped.get(empId);
    if (existing) existing.push(item);
    else grouped.set(empId, [item]);
  };
  for (const c of changes) {
    addToGroup(c.empId, { type: "cell", date: c.date, change: c });
  }
  for (const c of noteChanges) {
    addToGroup(c.empId, { type: "note", date: c.date, change: c });
  }

  // Sort groups by employee name
  const sortedGroups = Array.from(grouped.entries()).sort((a, b) => {
    const nameA = empNameMap.get(a[0]) ?? "";
    const nameB = empNameMap.get(b[0]) ?? "";
    return nameA.localeCompare(nameB);
  });

  return (
    <div style={{ marginTop: 10, display: "flex", flexDirection: "column", gap: 8 }}>
      {sortedGroups.map(([empId, empChanges]) => {
        const empName = empNameMap.get(empId) ?? "Unknown employee";
        // Sort changes by date within each employee group
        const sorted = [...empChanges].sort((a, b) => a.date.localeCompare(b.date));
        return (
          <div key={empId}>
            <div
              style={{
                fontSize: "var(--dg-fs-footnote)",
                fontWeight: 600,
                color: "var(--dg-color-text-primary)",
                marginBottom: 4,
                display: "flex",
                alignItems: "center",
                gap: 8,
              }}
            >
              <PersonAvatar
                person={personById?.get(empId) ?? { id: empId }}
                name={empName}
                size={22}
              />
              {empName}
              <span style={{ fontWeight: 400, color: "var(--dg-color-text-muted)" }}>
                ({sorted.length} change{sorted.length !== 1 ? "s" : ""})
              </span>
            </div>
            <div style={{ paddingLeft: 30, display: "flex", flexDirection: "column", gap: 2 }}>
              {sorted.map((item) =>
                item.type === "note" ? (
                  <NoteChangeRow
                    key={`note-${item.change.date}-${item.change.indicatorTypeId}-${item.change.kind}`}
                    change={item.change}
                  />
                ) : (
                  <ChangeRow
                    key={`cell-${item.change.date}-${item.change.kind}`}
                    change={item.change}
                    assignmentIdByPair={assignmentIdByPair}
                    assignmentLabelMap={assignmentLabelMap}
                    absenceTypeMap={absenceTypeMap}
                    shiftChangeResolvers={shiftChangeResolvers}
                  />
                ),
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default function PublishHistoryPanel({
  orgId,
  open,
  onClose,
  onSelectEntry,
  assignments,
  shiftCategories,
  jobs,
  focusAreas,
  employees,
  absenceTypes,
  allAssignmentDefinitions,
}: PublishHistoryPanelProps) {
  const isMobile = useMediaQuery(MOBILE);
  const queryClient = useQueryClient();
  const viewerUserId = useViewerUserId();
  const orgTimeZone = useOrganizationData().org?.timezone ?? null;
  const { closing, close, panelProps } = useSlideoverClose(onClose);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // Build empId → "First Last" lookup from employees prop
  const empNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const emp of employees) {
      map.set(emp.id, `${emp.firstName} ${emp.lastName}`.trim());
    }
    return map;
  }, [employees]);
  const personById = useMemo(() => new Map(employees.map((emp) => [emp.id, emp])), [employees]);
  const personByUserId = useMemo(
    () => new Map(employees.flatMap((emp) => (emp.userId ? [[emp.userId, emp] as const] : []))),
    [employees],
  );
  const assignmentIdByPair = useMemo(
    () => createAssignmentDefinitionIdByPairMap(assignments),
    [assignments],
  );

  // History spells every shift and absence out in full, whatever the org's
  // shiftDisplayMode is. A change log is read long after the edit, often by
  // someone reconstructing what happened, and "D/RN → N/RN" only means
  // something to a reader who already has the codes memorized.
  const assignmentLabelMap = useMemo(
    () =>
      buildAssignableShiftDisplayMap({
        assignments,
        shiftCategories,
        jobs,
        focusAreas,
        shiftDisplayMode: "name",
      }),
    [assignments, focusAreas, jobs, shiftCategories],
  );
  const shiftChangeResolvers = useMemo(
    () =>
      buildShiftChangeResolvers({
        assignments: allAssignmentDefinitions ?? assignments,
        shiftCategories,
        jobs,
        absenceTypes,
        focusAreas,
      }),
    [allAssignmentDefinitions, assignments, shiftCategories, jobs, absenceTypes, focusAreas],
  );
  const absenceTypeMap = useMemo(
    () =>
      new Map(
        absenceTypes.map((absenceType) => [absenceType.id, absenceType.name || absenceType.label]),
      ),
    [absenceTypes],
  );

  const PAGE_SIZE = 20;

  const historyQuery = useQuery({
    queryKey: queryKeys.org.publishHistory(orgId),
    queryFn: () => fetchPublishHistory(orgId, PAGE_SIZE, 0),
    enabled: open,
  });

  const entries = historyQuery.data ?? [];
  const loading = open && historyQuery.isPending;
  const failed = historyQuery.isError && historyQuery.data === undefined;
  const hasMore = entries.length > 0 && entries.length % PAGE_SIZE === 0;

  // Latched: a second click while the page is still in flight would append the
  // same slice twice, since the offset is read from `entries.length` and that
  // has not grown yet.
  const loadMore = useAsyncAction(async () => {
    try {
      const more = await fetchPublishHistory(orgId, PAGE_SIZE, entries.length);
      queryClient.setQueryData<PublishHistoryEntryWithName[]>(
        queryKeys.org.publishHistory(orgId),
        (prev) => [...(prev ?? []), ...more],
      );
    } catch {
      toast.error("Couldn't load more. Try again.");
    }
  });

  if (!open) return null;

  const subtitle = loading ? (
    <span
      className="dg-skeleton"
      style={{
        display: "inline-block",
        width: 88,
        height: 10,
        borderRadius: "var(--dg-radius-xs)",
      }}
    />
  ) : failed ? null : (
    `${entries.length} publish${entries.length !== 1 ? "es" : ""}`
  );

  return createPortal(
    <>
      <div className={`dg-panel-overlay${closing ? " closing" : ""}`} onClick={close} />
      <div
        {...panelProps}
        className={`dg-panel${closing ? " closing" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label="Publish history"
      >
        {/* Header */}
        <div
          style={{
            padding: isMobile ? "16px 16px 8px" : "20px 20px 12px",
            display: "flex",
            alignItems: "center",
            gap: 12,
            flexShrink: 0,
            background: "var(--dg-color-surface)",
          }}
        >
          {isMobile && (
            <Button
              onClick={close}
              aria-label="Back"
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                width: 36,
                height: 36,
                background: "transparent",
                border: "none",
                borderRadius: "var(--dg-radius-md)",
                cursor: "pointer",
                padding: 0,
                flexShrink: 0,
              }}
            >
              <ChevronLeft size={20} color="var(--dg-color-text-primary)" />
            </Button>
          )}
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="dg-overlay-title">Publish History</div>
            <div className="dg-overlay-subtitle">{subtitle}</div>
          </div>
          {!isMobile && <CloseButton size="lg" onClick={close} aria-label="Close" />}
        </div>

        <ProgressBar loading={loading} />

        {/* Body */}
        <div
          style={{
            flex: 1,
            minHeight: 0,
            overflowY: "auto",
            padding: isMobile ? "16px" : "20px 24px",
          }}
        >
          {loading && entries.length === 0 && (
            <div
              aria-hidden
              style={{ display: "flex", flexDirection: "column", gap: 10, paddingTop: 8 }}
            >
              {Array.from({ length: 5 }).map((_, i) => (
                <div
                  key={i}
                  style={{
                    padding: 12,
                    border: "1px solid var(--dg-color-border-light)",
                    borderRadius: "var(--dg-radius-md)",
                    display: "flex",
                    flexDirection: "column",
                    gap: 8,
                  }}
                >
                  <div
                    className="dg-skeleton"
                    style={{ width: 140, height: 12, borderRadius: "var(--dg-radius-xs)" }}
                  />
                  <div
                    className="dg-skeleton"
                    style={{ width: "60%", height: 10, borderRadius: "var(--dg-radius-xs)" }}
                  />
                  <div
                    className="dg-skeleton"
                    style={{ width: 84, height: 18, borderRadius: 999 }}
                  />
                </div>
              ))}
            </div>
          )}

          {failed ? (
            <EmptyState
              size="compact"
              title="Couldn't load publish history"
              description="Check your connection and try again."
              action={
                <Button
                  type="button"
                  className="dg-btn dg-btn-secondary"
                  onClick={() => void historyQuery.refetch()}
                >
                  Try again
                </Button>
              }
            />
          ) : !loading && entries.length === 0 ? (
            <EmptyState size="compact" title="No publish history yet" />
          ) : null}

          {entries.map((entry) => {
            const isExpanded = expandedId === entry.id;
            const entryNoteChanges = entry.noteChanges ?? [];
            // A note-only publish still touched somebody's day, so its employee
            // has to count here or the header reads "1 change for 0 employees".
            const uniqueEmpCount = new Set(
              [...entry.changes, ...entryNoteChanges].map((c) => c.empId),
            ).size;
            return (
              <div
                key={entry.id}
                style={{
                  padding: "12px 0",
                  borderBottom: "1px solid var(--dg-color-border)",
                }}
              >
                {/* Entry header row */}
                <div
                  style={{
                    display: "flex",
                    alignItems: "flex-start",
                    justifyContent: "space-between",
                    gap: 8,
                  }}
                >
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      {entry.publishedBy && entry.publishedByName ? (
                        <PersonAvatar
                          person={
                            personByUserId.get(entry.publishedBy) ?? { id: entry.publishedBy }
                          }
                          name={entry.publishedByName}
                          size={22}
                        />
                      ) : null}
                      <span
                        style={{
                          fontWeight: 600,
                          fontSize: "var(--dg-fs-caption)",
                          color: "var(--dg-color-text-primary)",
                        }}
                      >
                        {publisherLabel(entry, viewerUserId)}
                      </span>
                      <Hint content={hint(formatActivityTimestamp(entry.publishedAt, orgTimeZone))}>
                        <span
                          style={{
                            fontSize: "var(--dg-fs-footnote)",
                            color: "var(--dg-color-text-muted)",
                          }}
                        >
                          {formatPublishHistoryStamp(entry.publishedAt, orgTimeZone)}
                        </span>
                      </Hint>
                    </div>
                    <div
                      style={{
                        fontSize: "var(--dg-fs-footnote)",
                        color: "var(--dg-color-text-secondary)",
                        marginTop: 2,
                      }}
                    >
                      {formatDateRange(entry.startDate, entry.endDate)}: {entry.changeCount} change
                      {entry.changeCount !== 1 ? "s" : ""} for {uniqueEmpCount} employee
                      {uniqueEmpCount !== 1 ? "s" : ""}
                    </div>
                    <div style={{ marginTop: 6 }}>
                      <ChangeBreakdown changes={entry.changes} noteChanges={entryNoteChanges} />
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 4, flexShrink: 0 }}>
                    <Button
                      onClick={() => setExpandedId(isExpanded ? null : entry.id)}
                      className="dg-btn dg-btn-secondary"
                      style={{ fontSize: "var(--dg-fs-footnote)", padding: "3px 8px" }}
                    >
                      {isExpanded ? "Hide" : "Details"}
                    </Button>
                    <Button
                      onClick={() => onSelectEntry(entry)}
                      className="dg-btn dg-btn-secondary"
                      style={{ fontSize: "var(--dg-fs-footnote)", padding: "3px 8px" }}
                    >
                      Show on grid
                    </Button>
                  </div>
                </div>

                {/* Expanded detail — grouped by employee */}
                {isExpanded && (
                  <ExpandedChangesGrouped
                    changes={entry.changes}
                    noteChanges={entryNoteChanges}
                    assignmentIdByPair={assignmentIdByPair}
                    assignmentLabelMap={assignmentLabelMap}
                    empNameMap={empNameMap}
                    personById={personById}
                    absenceTypeMap={absenceTypeMap}
                    shiftChangeResolvers={shiftChangeResolvers}
                  />
                )}
              </div>
            );
          })}

          {hasMore && entries.length > 0 && (
            <div style={{ textAlign: "center", padding: "16px 0" }}>
              <Button
                onClick={loadMore.run}
                disabled={loadMore.isRunning}
                className="dg-btn dg-btn-secondary"
                style={{ fontSize: "var(--dg-fs-caption)", padding: "6px 16px" }}
              >
                <ButtonLoading loading={loadMore.isRunning} spinnerSize={14}>
                  Load more
                </ButtonLoading>
              </Button>
            </div>
          )}
        </div>
        <ScrollOverflowCue />
      </div>
    </>,
    document.body,
  );
}
