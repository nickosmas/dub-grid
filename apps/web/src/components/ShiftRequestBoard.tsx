"use client";
import { ArrowUpDown, ChevronLeft, Clock, Hourglass } from "lucide-react";

import { useEffect, useMemo, useRef, useState } from "react";
import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import { createPortal } from "react-dom";
import { useTheme } from "next-themes";
import type { ReactNode } from "react";
import type { ShiftRequest, ShiftRequestStatus, ShiftRequestType, AbsenceType } from "@/types";
import { Button } from "@/components/Button";
import { UnderlineTabs, underlineTabPanelProps } from "@/components/ui/underline-tabs";
import { SpanTabs } from "@/components/ui/span-tabs";
import { useMediaQuery, MOBILE } from "@/hooks";
import { useSlideoverClose } from "@/hooks/useSlideoverClose";
import { CloseButton } from "@/components/ui/CloseButton";
import { ScrollOverflowCue } from "@/components/ui/ScrollOverflowCue";
import { EmptyState } from "@/components/EmptyState";
import { CardGridSkeleton } from "@/components/LoadingSkeletons";
import { ClearFiltersButton } from "@/components/ClearFiltersButton";
import ConfirmDialog from "@/components/ConfirmDialog";
import {
  ApprovalDraftWarning,
  loadApprovalDraftWarning,
} from "@/components/shift-requests/approval-draft-warning";
import { describeCancelRequestConfirmation } from "@/components/shift-requests/cancel-request-copy";
import ProgressBar from "@/components/ProgressBar";
import { joinShiftJobSegmentNames } from "@/lib/shift-job-segments";
import { joinAssignmentNames } from "@/lib/assignable-shifts";
import { absenceStripeFill } from "@/lib/absence-stripes";
import { StatusPill, type StatusPillTone } from "@/components/ui/status-pill";
import { NumericBadge } from "@/components/ui/numeric-badge";
import { Banner } from "@/components/ui/Banner";
import CustomSelect from "@/components/CustomSelect";
import StaffMultiSelect, { type StaffOption } from "@/components/StaffMultiSelect";
import DateRangePicker from "@/components/ui/date-range-picker";
import {
  fetchShiftRequestHistory,
  type ShiftRequestHistoryCursor,
  type ShiftRequestOutcome,
} from "@/features/schedule/client/api";
import { groupHistoryByMonth } from "@/components/shift-requests/request-history";
import { RequestHistoryLedger } from "@/components/shift-requests/RequestHistoryLedger";
import { queryKeys } from "@/lib/query-keys";
import {
  describeAwaitingRecipient,
  describeClaimApproval,
  describeShiftRequest,
  describeShiftRequestNoteRecipients,
  describeShiftRequestPill,
  formatShiftRequestStatusLabel,
  groupManagerQueue,
  isAwaitingRecipient,
  SHIFT_REQUEST_DECLINE_MESSAGE,
  formatShiftRequestNote,
  shiftRequestViewerName,
} from "@dubgrid/domain";
import { formatScheduleTimeRange } from "@dubgrid/schedule-core";
import { resolveJobChipTone } from "@dubgrid/design-tokens";
import { FILLED_PILL_BORDER } from "@/lib/colors";

// ── Types ────────────────────────────────────────────────────────────────────

interface ShiftRequestBoardProps {
  /** The tab to open on; a deep link from an alert names it. */
  initialTab?: Tab;
  /** A request to open on and mark, such as the one on a shift the viewer opened. */
  focusRequestId?: string | null;
  /** Needed for the history lookup, which fetches on its own terms. */
  orgId: string | null;
  /** Everyone the history lookup can filter by; defaults to nobody. */
  staffOptions?: StaffOption[];
  /** Focus area names by id, for the shift panels. */
  focusAreaNameMap?: Map<number, string>;
  openPickups: ShiftRequest[];
  myRequests: ShiftRequest[];
  pendingApproval: ShiftRequest[];
  approvalQueue?: ShiftRequest[];
  canViewAllRequests?: boolean;
  loading: boolean;
  currentEmpId: string | null;
  canApprove: boolean;
  /** A Gridmaster impersonating a member: nothing is approved on the spot. */
  isImpersonating?: boolean;
  onClaim: (requestId: string) => void | Promise<unknown>;
  onRespond: (requestId: string, accept: boolean) => void | Promise<unknown>;
  onResolve: (requestId: string, approved: boolean, note?: string) => void | Promise<unknown>;
  /**
   * `requesterEmpId` is whose request it is: the RPC checks it, whoever
   * cancels. `note` is a manager's word to both people when withdrawing a
   * request its recipient has not answered.
   */
  onCancel: (requestId: string, requesterEmpId: string, note?: string) => void | Promise<unknown>;
  onClose: () => void;
  absenceTypeMap?: Map<number, AbsenceType>;
  assignmentNameMap: Map<number, string>;
}

type Tab = "available" | "mine" | "approval" | "history";

function formatResolvedAt(value: string): string {
  return new Date(value).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}
type PendingConfirmation = {
  confirmLabel: string;
  key: string;
  message?: ReactNode;
  points?: ReactNode[];
  onConfirm: () => void | Promise<unknown>;
  title: string;
  variant?: "danger" | "warning" | "info";
};

// ── Helpers ──────────────────────────────────────────────────────────────────

function formatShiftDate(dateStr: string): string {
  const d = new Date(dateStr + "T00:00:00");
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function hoursRemaining(expiresAt: string): number {
  return Math.max(0, Math.round((new Date(expiresAt).getTime() - Date.now()) / 3600000));
}

function timeRemainingLabel(expiresAt: string): string {
  const hours = hoursRemaining(expiresAt);
  if (hours <= 0) return "Expired";
  if (hours < 24) return `${hours}h left`;
  const days = Math.floor(hours / 24);
  return `${days}d left`;
}

// One pill per card: the kind while open, kind and status once it is waiting
// or decided (`describeShiftRequestPill`). No red: a rejection is history.
const PILL_TONES: Record<ReturnType<typeof describeShiftRequestPill>["tone"], StatusPillTone> = {
  kind: "info",
  pending: "warning",
  approved: "success",
  closed: "neutral",
};

const HISTORY_OUTCOMES: { value: ShiftRequestOutcome | "all"; label: string }[] = [
  { value: "all", label: "All" },
  { value: "approved", label: formatShiftRequestStatusLabel("approved") },
  { value: "rejected", label: formatShiftRequestStatusLabel("rejected") },
  { value: "cancelled", label: formatShiftRequestStatusLabel("cancelled") },
  { value: "expired", label: formatShiftRequestStatusLabel("expired") },
];

// ── Component ────────────────────────────────────────────────────────────────

export default function ShiftRequestBoard({
  initialTab,
  focusRequestId = null,
  orgId,
  staffOptions = [],
  focusAreaNameMap,
  openPickups,
  myRequests,
  pendingApproval,
  approvalQueue,
  canViewAllRequests = false,
  loading,
  currentEmpId,
  canApprove,
  isImpersonating = false,
  onClaim,
  onRespond,
  onResolve,
  onCancel,
  onClose,
  absenceTypeMap,
  assignmentNameMap,
}: ShiftRequestBoardProps) {
  const isMobile = useMediaQuery(MOBILE);
  const { resolvedTheme } = useTheme();
  const isDarkTheme = resolvedTheme === "dark";
  // A deep link may name the approval tab for someone who cannot see it;
  // their own requests are the nearest tab that exists for them.
  const canReviewOrg = canApprove || canViewAllRequests;
  const [activeTab, setActiveTab] = useState<Tab>(() => {
    if (!initialTab) return focusRequestId ? "mine" : "available";
    if (initialTab === "approval" && !canReviewOrg) return "mine";
    return initialTab;
  });
  // Brings the focused request into view once its tab has drawn it.
  const panelBodyRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!focusRequestId) return;
    panelBodyRef.current
      ?.querySelector<HTMLElement>(`[data-request-id="${focusRequestId}"]`)
      ?.scrollIntoView?.({ block: "nearest" });
  }, [focusRequestId, activeTab, loading]);

  // History pages from the server, newest decision first: every filter runs
  // in the query, so an organization with thousands of decided requests
  // loads 25 at a time, and the counts describe the whole history rather than
  // what has loaded. Anyone who can't review the organization's requests gets
  // their own; the route scopes them however they filter.
  const [historyFrom, setHistoryFrom] = useState("");
  const [historyTo, setHistoryTo] = useState("");
  const [historyType, setHistoryType] = useState<ShiftRequestType | "all">("all");
  const [historyOutcome, setHistoryOutcome] = useState<ShiftRequestOutcome | "all">("all");
  const [historyStaff, setHistoryStaff] = useState<string[]>([]);
  const [openHistoryId, setOpenHistoryId] = useState<string | null>(null);
  const timeZone = useMemo(() => Intl.DateTimeFormat().resolvedOptions().timeZone, []);
  const historyPeople = canReviewOrg ? historyStaff : [];
  const historyQuery = useInfiniteQuery({
    queryKey: [
      ...queryKeys.shiftRequests.all(orgId ?? "none"),
      "history",
      historyFrom,
      historyTo,
      historyType,
      historyOutcome,
      historyPeople,
      timeZone,
    ],
    queryFn: ({ pageParam }) =>
      fetchShiftRequestHistory(
        orgId!,
        assignmentNameMap,
        {
          timeZone,
          ...(historyOutcome === "all" ? {} : { outcome: historyOutcome }),
          ...(historyType === "all" ? {} : { type: historyType }),
          ...(historyPeople.length ? { people: historyPeople } : {}),
          ...(historyFrom ? { startDate: historyFrom } : {}),
          ...(historyTo ? { endDate: historyTo } : {}),
        },
        pageParam,
      ),
    initialPageParam: null as ShiftRequestHistoryCursor | null,
    getNextPageParam: (page) => page.nextCursor,
    // The counts and rows stay up while a new filter loads, rather than the
    // control losing its numbers on every click.
    placeholderData: keepPreviousData,
    enabled: Boolean(orgId) && activeTab === "history",
    staleTime: 60_000,
  });
  const historyPages = historyQuery.data?.pages;
  const historyRequests = useMemo(
    () => historyPages?.flatMap((page) => page.requests) ?? [],
    [historyPages],
  );
  const historyCounts = historyPages?.[0]?.counts ?? null;
  const historyMonths = useMemo(
    () =>
      groupHistoryByMonth(
        historyRequests,
        Object.assign({}, ...(historyPages ?? []).map((page) => page.monthCounts)),
        timeZone,
      ),
    [historyPages, historyRequests, timeZone],
  );
  // The shift-date window is the lookup itself, with its own clear, and the
  // outcome is always in view, so only the type and staff filters count here.
  const historyFilterCount = [
    historyType !== "all",
    canReviewOrg && historyStaff.length > 0,
  ].filter(Boolean).length;
  const clearHistoryFilters = () => {
    setHistoryType("all");
    setHistoryOutcome("all");
    setHistoryStaff([]);
  };
  // One optional note per pending card, sent with whichever decision is made.
  const [resolveNotes, setResolveNotes] = useState<Record<string, string>>({});
  // A note is part of a decision, not something to save, so leaving asks only
  // whether to throw it away.
  const { closing, close, unsavedChangesDialog } = useSlideoverClose(onClose, {
    unsaved: {
      hasUnsavedChanges: Object.values(resolveNotes).some((note) => note.trim().length > 0),
    },
  });
  const [pendingConfirmation, setPendingConfirmation] = useState<PendingConfirmation | null>(null);
  const [runningConfirmationKey, setRunningConfirmationKey] = useState<string | null>(null);
  // Requests you made or were asked to answer are yours: they sit in My
  // requests, not in the queue a manager works through.
  const managerQueue = (approvalQueue ?? pendingApproval)
    .filter(
      (request) =>
        currentEmpId == null ||
        (request.requesterEmpId !== currentEmpId && request.targetEmpId !== currentEmpId),
    )
    .sort((left, right) => {
      const statusPriority = (status: ShiftRequestStatus) =>
        status === "pending_approval" ? 0 : status === "open" ? 1 : 2;
      const byStatus = statusPriority(left.status) - statusPriority(right.status);
      if (byStatus !== 0) {
        return byStatus;
      }

      return new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime();
    });
  const hasRunningAction = runningConfirmationKey != null;

  async function confirmPendingAction() {
    if (!pendingConfirmation || runningConfirmationKey) return;

    setRunningConfirmationKey(pendingConfirmation.key);
    try {
      // The hooks resolve `false` on a failure they have already toasted; the
      // dialog then stays up with the note intact instead of closing over it.
      const result = await pendingConfirmation.onConfirm();
      if (result !== false) setPendingConfirmation(null);
    } finally {
      setRunningConfirmationKey(null);
    }
  }

  const tabs: { key: Tab; label: string; count: number; visible: boolean }[] = [
    { key: "available", label: "Available shifts", count: openPickups.length, visible: true },
    { key: "mine", label: "My requests", count: myRequests.length, visible: true },
    {
      key: "approval",
      label: canApprove ? "To approve" : "All requests",
      count: managerQueue.length,
      visible: canReviewOrg,
    },
    // History waits on nobody, so its tab carries no count.
    { key: "history", label: "History", count: 0, visible: true },
  ];

  function getTabData(): ShiftRequest[] {
    switch (activeTab) {
      case "available":
        return openPickups;
      case "mine":
        return myRequests;
      case "approval":
        return managerQueue;
      case "history":
        return historyRequests;
    }
  }

  function getEmptyMessage(): { title: string; description?: string } {
    switch (activeTab) {
      case "available":
        return { title: "No available shifts" };
      case "mine":
        return {
          title: "No requests yet",
          // Someone on nobody's schedule has no shift to start one from.
          description: currentEmpId
            ? "Open one of your shifts on the schedule to offer, swap or call it off."
            : undefined,
        };
      case "approval":
        return { title: canApprove ? "No active requests" : "No organization requests" };
      case "history":
        return { title: "No decided requests match" };
    }
  }

  // ── Status badge ─────────────────────────────────────────────────────────

  function renderRequestPill(req: ShiftRequest) {
    const pill = describeShiftRequestPill(req.type, req.status);
    return (
      <StatusPill dot={false} tone={PILL_TONES[pill.tone]}>
        {pill.label}
      </StatusPill>
    );
  }

  // A History row: who asked, then what they asked for and which shift.
  function describeHistoryRow(req: ShiftRequest): { title: string; summary: string } {
    const copy = describeShiftRequest(req, currentEmpId);
    const shift =
      joinShiftJobSegmentNames(req.requesterSegments ?? []) ||
      joinAssignmentNames(req.requesterAssignmentDefinitionIds, assignmentNameMap) ||
      req.requesterShiftLabel;
    const when = new Date(`${req.requesterShiftDate}T00:00:00`).toLocaleDateString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
    });
    return {
      title: copy.title,
      summary: [copy.subtitle, [shift, when].filter(Boolean).join(", ")].join(" \u00b7 "),
    };
  }

  // ── Shift panel ──────────────────────────────────────────────────────────

  type ShiftParty = {
    name: string;
    shiftLabel: string;
    /** Named jobs on the shift; the default shift job stays unnamed. */
    jobs: Array<{ label: string; isMentored: boolean }>;
    focusAreaName: string | null;
    date: string;
    timeRange: string | null;
  };

  // One side of a request as the panel shows it: the shift by name, every
  // job on it (shown even when the grid hides the job), the focus area, and
  // the day with the resolved or custom time.
  function describeParty(
    req: ShiftRequest,
    side: "requester" | "target",
    name: string,
    fallbackLabel: string,
  ): ShiftParty | null {
    const isRequester = side === "requester";
    const date = isRequester ? req.requesterShiftDate : req.targetShiftDate;
    if (!date) return null;
    const segments = (isRequester ? req.requesterSegments : req.targetSegments) ?? [];
    const presentation = isRequester ? req.requesterPresentation : req.targetPresentation;
    const shiftNames = segments.map((segment) => segment.shiftName?.trim()).filter(Boolean);
    const jobs = segments.flatMap((segment) => {
      // The default shift job is the shift itself, not a job worth naming.
      const jobName = segment.isShiftOnly ? null : segment.jobName?.trim();
      return jobName ? [{ label: jobName, isMentored: segment.isMentored === true }] : [];
    });
    const focusAreaId =
      (isRequester ? req.requesterFocusAreaId : req.targetFocusAreaId) ??
      presentation?.focusAreaId ??
      null;
    const timeRange =
      formatScheduleTimeRange(presentation?.startTime ?? null, presentation?.endTime ?? null) ??
      formatScheduleTimeRange(
        isRequester ? req.requesterCustomStartTime : req.targetCustomStartTime,
        isRequester ? req.requesterCustomEndTime : req.targetCustomEndTime,
      );

    return {
      name,
      shiftLabel: shiftNames.length > 0 ? shiftNames.join(" / ") : fallbackLabel,
      jobs,
      focusAreaName: focusAreaId != null ? (focusAreaNameMap?.get(focusAreaId) ?? null) : null,
      date,
      timeRange,
    };
  }

  // The same tone rule the grid and mobile use, on the page's own tokens.
  const jobChipContext = {
    surfaceSecondary: "var(--dg-color-surface-alt)",
    border: "var(--dg-color-border)",
    textMuted: "var(--dg-color-text-muted)",
    warningSoft: "var(--dg-color-warning-bg)",
    warningBorder: "var(--dg-color-warning-border)",
    warningText: "var(--dg-color-warning-text)",
  };

  function renderJobPill(job: ShiftParty["jobs"][number], key: number) {
    const tone = resolveJobChipTone(job.label, isDarkTheme, jobChipContext);
    return (
      <span
        key={key}
        aria-label={`Job ${job.label}${job.isMentored ? ", mentored assignment" : ""}`}
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 4,
          padding: "2px 8px",
          borderRadius: "var(--dg-radius-sm)",
          border: `1px solid ${tone.borderColor}`,
          background: tone.backgroundColor,
          color: tone.textColor,
          fontSize: "var(--dg-type-badge-size)",
          fontWeight: 600,
          lineHeight: 1.4,
          whiteSpace: "nowrap",
        }}
      >
        {job.label}
        {job.isMentored ? <span style={{ fontWeight: 500 }}>Mentored</span> : null}
      </span>
    );
  }

  function renderShiftPanel(party: ShiftParty, seam?: "above" | "below") {
    const when = [formatShiftDate(party.date), party.timeRange].filter(Boolean).join(" \u00b7 ");
    return (
      <div
        style={{
          background: "var(--dg-color-surface-alt)",
          borderRadius: "var(--dg-radius-sm)",
          padding: "10px 12px",
          // Room for the swap disc that straddles the seam between two panels.
          ...(seam === "below" ? { paddingBottom: 24 } : {}),
          ...(seam === "above" ? { paddingTop: 24 } : {}),
          display: "flex",
          flexDirection: "column",
          gap: 2,
          minWidth: 0,
        }}
      >
        <span style={{ fontSize: "var(--dg-fs-footnote)", color: "var(--dg-color-text-muted)" }}>
          {party.name}
        </span>
        <span
          style={{
            fontSize: "var(--dg-fs-caption)",
            fontWeight: 600,
            color: "var(--dg-color-text-primary)",
          }}
        >
          {party.shiftLabel}
        </span>
        {party.jobs.length > 0 ? (
          <span style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
            {party.jobs.map((job, index) => renderJobPill(job, index))}
          </span>
        ) : null}
        {party.focusAreaName ? (
          <span
            style={{ fontSize: "var(--dg-fs-caption)", color: "var(--dg-color-text-secondary)" }}
          >
            {party.focusAreaName}
          </span>
        ) : null}
        <span
          className="dg-tabular-nums"
          style={{ fontSize: "var(--dg-fs-footnote)", color: "var(--dg-color-text-secondary)" }}
        >
          {when}
        </span>
      </div>
    );
  }

  function clearNote(requestId: string) {
    setResolveNotes((prev) => {
      const next = { ...prev };
      delete next[requestId];
      return next;
    });
  }

  // One optional note per decision, sent with whichever of approve, reject or
  // a manager's cancel is confirmed; it reaches both people on the request.
  function renderNoteField(req: ShiftRequest) {
    const notePlaceholder = `Note to ${describeShiftRequestNoteRecipients(req)}? (Optional)`;
    return (
      <textarea
        key="resolve-note"
        aria-label={notePlaceholder}
        placeholder={notePlaceholder}
        value={resolveNotes[req.id] ?? ""}
        onChange={(e) => setResolveNotes((prev) => ({ ...prev, [req.id]: e.target.value }))}
        style={{
          width: "100%",
          minHeight: 56,
          padding: "8px 10px",
          border: "1px solid var(--dg-color-border)",
          borderRadius: "var(--dg-radius-md)",
          fontSize: "var(--dg-fs-caption)",
          fontFamily: "inherit",
          color: "var(--dg-color-text-primary)",
          background: "var(--dg-color-field)",
          resize: "vertical",
          outline: "none",
          boxSizing: "border-box",
        }}
      />
    );
  }

  // ── Request card ─────────────────────────────────────────────────────────

  // "details" is a History row opened in place: the row already names who
  // and what, so it shows only the shifts, the decision and the note.
  function renderCard(req: ShiftRequest, variant: "card" | "details" = "card") {
    const isSwap = req.type === "swap";
    const isCalloff = req.type === "calloff";
    const isOwnRequest = currentEmpId === req.requesterEmpId;
    const isTarget = currentEmpId === req.targetEmpId;
    const copy = describeShiftRequest(req, currentEmpId);
    const absenceType =
      isCalloff && req.absenceTypeId ? absenceTypeMap?.get(req.absenceTypeId) : null;
    const absenceTypeColors = absenceType
      ? absenceStripeFill(absenceType.color, isDarkTheme)
      : null;
    // Segments only carry names once the server resolved them; fall back to
    // resolving the assignment ids through the full-name map, and only then
    // to the (possibly abbreviated) server-baked label.
    const requesterLabel =
      joinShiftJobSegmentNames(req.requesterSegments ?? []) ||
      joinAssignmentNames(req.requesterAssignmentDefinitionIds, assignmentNameMap) ||
      req.requesterShiftLabel;
    const targetLabel =
      joinShiftJobSegmentNames(req.targetSegments ?? []) ||
      joinAssignmentNames(req.targetAssignmentDefinitionIds ?? [], assignmentNameMap) ||
      req.targetShiftLabel;

    const isFocused = req.id === focusRequestId;
    const isDetails = variant === "details";

    return (
      <div
        key={req.id}
        data-request-id={isDetails ? undefined : req.id}
        aria-current={isFocused && !isDetails ? "true" : undefined}
        style={
          isDetails
            ? { display: "flex", flexDirection: "column", gap: 10 }
            : {
                border: isCalloff
                  ? "1px solid var(--dg-color-danger-border, #FCA5A5)"
                  : "1px solid var(--dg-color-border)",
                // The request the viewer came here to see, from its shift.
                ...(isFocused
                  ? { outline: "2px solid var(--dg-color-border-focus)", outlineOffset: 1 }
                  : {}),
                borderRadius: "var(--dg-radius-md)",
                padding: "14px 16px",
                background: "var(--dg-color-surface)",
                display: "flex",
                flexDirection: "column",
                gap: 10,
              }
        }
      >
        {/* Top row: name + status */}
        {isDetails ? null : (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
            }}
          >
            <span
              style={{
                fontSize: "var(--dg-fs-label)",
                fontWeight: 700,
                color: "var(--dg-color-text-primary)",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
                minWidth: 0,
              }}
            >
              {copy.title}
            </span>
            {renderRequestPill(req)}
          </div>
        )}

        {isDetails ? null : (
          <span
            style={{ fontSize: "var(--dg-fs-caption)", color: "var(--dg-color-text-secondary)" }}
          >
            {copy.subtitle}
          </span>
        )}

        {/* Shift info: every request shows its shift as a panel; a swap shows both */}
        {(() => {
          const requesterParty = describeParty(
            req,
            "requester",
            copy.requesterShiftLabel,
            requesterLabel,
          );
          const targetParty = isSwap
            ? describeParty(
                req,
                "target",
                copy.targetShiftLabel ?? req.targetName ?? "",
                targetLabel ?? req.targetShiftLabel ?? "",
              )
            : null;
          if (!requesterParty) return null;
          if (!targetParty) return renderShiftPanel(requesterParty);
          // The two panels sit nearly flush and the swap disc straddles the
          // seam between them; a ring in the card's colour lifts it off both.
          return (
            <div style={{ position: "relative", display: "flex", flexDirection: "column", gap: 4 }}>
              {renderShiftPanel(requesterParty, "below")}
              <span
                aria-label="swaps with"
                role="img"
                style={{
                  position: "absolute",
                  left: "50%",
                  top: "50%",
                  transform: "translate(-50%, -50%)",
                  width: 28,
                  height: 28,
                  borderRadius: 999,
                  background: "var(--dg-color-brand-bg)",
                  color: "var(--dg-color-brand)",
                  boxShadow: "0 0 0 3px var(--dg-color-surface)",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  zIndex: 1,
                }}
              >
                <ArrowUpDown size={14} strokeWidth={2.5} />
              </span>
              {renderShiftPanel(targetParty, "above")}
            </div>
          );
        })()}
        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          {isCalloff && absenceType && (
            <span
              style={{
                fontSize: "var(--dg-fs-caption)",
                fontWeight: 600,
                padding: "2px 8px",
                borderRadius: "var(--dg-radius-sm)",
                background: absenceTypeColors?.background || "var(--dg-color-surface-alt)",
                color: absenceTypeColors?.text || "var(--dg-color-text-primary)",
                border: absenceTypeColors ? FILLED_PILL_BORDER : "1px solid var(--dg-color-border)",
              }}
            >
              {absenceType.label}: {absenceType.name}
            </span>
          )}
        </div>

        {/* A manager sees why an open swap cannot be decided yet: it is
            waiting on the person it was aimed at, not on them. */}
        {canApprove && isAwaitingRecipient(req) && req.targetName ? (
          <Banner tone="warning" icon={Hourglass}>
            {describeAwaitingRecipient(req.targetName)}
          </Banner>
        ) : null}
        {/* Expiry while it can still be acted on; when it was decided once it is over */}
        <div
          style={{
            fontSize: "var(--dg-fs-footnote)",
            color: "var(--dg-color-text-muted)",
            display: "flex",
            alignItems: "center",
            gap: 4,
          }}
        >
          <Clock size={11} strokeWidth={2.5} style={{ flexShrink: 0 }} />
          {req.status === "open" || req.status === "pending_approval"
            ? timeRemainingLabel(req.expiresAt)
            : req.resolvedAt
              ? `Decided ${formatResolvedAt(req.resolvedAt)}`
              : `Requested ${formatShiftDate(req.createdAt.slice(0, 10))}`}
        </div>
        {formatShiftRequestNote(req.adminNote, shiftRequestViewerName(req, currentEmpId)) ? (
          <div
            style={{ fontSize: "var(--dg-fs-footnote)", color: "var(--dg-color-text-secondary)" }}
          >
            {formatShiftRequestNote(req.adminNote, shiftRequestViewerName(req, currentEmpId))}
          </div>
        ) : null}

        {/* Action buttons */}
        {renderActions(req, isOwnRequest, isTarget)}
      </div>
    );
  }

  // ── Action buttons ───────────────────────────────────────────────────────

  function renderActions(req: ShiftRequest, isOwnRequest: boolean, isTarget: boolean) {
    const actions: React.ReactNode[] = [];
    const primaryActions: React.ReactNode[] = [];
    const requesterFullLabel =
      joinShiftJobSegmentNames(req.requesterSegments ?? []) ||
      joinAssignmentNames(req.requesterAssignmentDefinitionIds, assignmentNameMap) ||
      req.requesterShiftLabel;
    const requesterFocusAreaId =
      req.requesterFocusAreaId ?? req.requesterPresentation?.focusAreaId ?? null;
    const requesterFocusArea =
      requesterFocusAreaId != null ? focusAreaNameMap?.get(requesterFocusAreaId) : undefined;
    // The dialog covers the card, so it names the focus area itself.
    const requestLabel = `${requesterFullLabel}${requesterFocusArea ? ` · ${requesterFocusArea}` : ""} on ${formatShiftDate(req.requesterShiftDate)}`;
    const requestTitle = (verb: string) => `${verb} the request for ${requestLabel}?`;

    // Claim button: open pickup that isn't mine
    if (
      req.type === "pickup" &&
      req.status === "open" &&
      req.targetEmpId == null &&
      !isOwnRequest &&
      currentEmpId
    ) {
      primaryActions.push(
        <Button
          key="claim"
          className="dg-btn dg-btn-primary"
          disabled={hasRunningAction}
          onClick={() =>
            setPendingConfirmation({
              confirmLabel: "Claim",
              key: `claim:${req.id}`,
              message: describeClaimApproval({
                viewerCanApprove: canApprove,
                posterApprovalCounts: req.parentRequestId == null,
                impersonating: isImpersonating,
              }),
              onConfirm: () => onClaim(req.id),
              title: `Claim ${requestLabel}?`,
              variant: "info",
            })
          }
          style={{ fontSize: "var(--dg-fs-caption)", padding: "7px 14px" }}
        >
          Claim
        </Button>,
      );
    }

    // Target of a swap or targeted pickup with open status: Accept / Decline
    if (isTarget && (req.type === "swap" || req.type === "pickup") && req.status === "open") {
      primaryActions.push(
        <Button
          key="accept"
          className="dg-btn dg-btn-primary"
          disabled={hasRunningAction}
          onClick={() =>
            setPendingConfirmation({
              confirmLabel: "Accept",
              key: `accept:${req.id}`,
              onConfirm: () => onRespond(req.id, true),
              title: requestTitle("Accept"),
              variant: "info",
            })
          }
          style={{ fontSize: "var(--dg-fs-caption)", padding: "7px 14px" }}
        >
          Accept
        </Button>,
      );
      actions.push(
        <Button
          key="decline"
          className="dg-btn dg-btn-secondary"
          disabled={hasRunningAction}
          onClick={() =>
            setPendingConfirmation({
              confirmLabel: "Decline",
              key: `decline:${req.id}`,
              message: SHIFT_REQUEST_DECLINE_MESSAGE,
              onConfirm: () => onRespond(req.id, false),
              title: requestTitle("Decline"),
              variant: "warning",
            })
          }
          style={{
            fontSize: "var(--dg-fs-caption)",
            padding: "7px 14px",
          }}
        >
          Decline
        </Button>,
      );
    }

    // Approve / Reject: admin with permission, request is pending_approval
    if (canApprove && req.status === "pending_approval") {
      const note = resolveNotes[req.id]?.trim() || undefined;
      actions.push(renderNoteField(req));
      actions.push(
        <Button
          key="reject"
          className="dg-btn dg-btn-secondary"
          disabled={hasRunningAction}
          onClick={() =>
            setPendingConfirmation({
              confirmLabel: "Reject",
              key: `reject:${req.id}`,
              message: (
                <>
                  <div>The original schedule stays in place.</div>
                  {note ? (
                    <div>
                      Your note: <em>{note}</em>
                    </div>
                  ) : null}
                </>
              ),
              onConfirm: async () => {
                const done = await onResolve(req.id, false, note);
                if (done !== false) clearNote(req.id);
                return done;
              },
              title: requestTitle("Reject"),
              variant: "warning",
            })
          }
          style={{ fontSize: "var(--dg-fs-caption)", padding: "7px 14px" }}
        >
          Reject
        </Button>,
      );
      primaryActions.push(
        <Button
          key="approve"
          className="dg-btn dg-btn-primary"
          disabled={hasRunningAction}
          onClick={async () => {
            const warning = await loadApprovalDraftWarning(orgId, req, currentEmpId);
            setPendingConfirmation({
              confirmLabel: "Approve",
              key: `approve:${req.id}`,
              message:
                note || warning.length ? (
                  <>
                    {note ? (
                      <div>
                        Your note: <em>{note}</em>
                      </div>
                    ) : null}
                    <ApprovalDraftWarning lines={warning} />
                  </>
                ) : undefined,
              onConfirm: async () => {
                const done = await onResolve(req.id, true, note);
                if (done !== false) clearNote(req.id);
                return done;
              },
              title: requestTitle("Approve"),
              variant: warning.length ? "warning" : "info",
            });
          }}
          style={{ fontSize: "var(--dg-fs-caption)", padding: "7px 14px" }}
        >
          Approve
        </Button>,
      );
    }

    // Cancel: the requester withdraws their own open or pending request; a
    // manager may also withdraw one still waiting on its recipient, since
    // nothing else can move it. Either way, cancelling over the recipient's
    // head gets the caution.
    const awaitingRecipient = isAwaitingRecipient(req);
    const canCancelOwn =
      isOwnRequest && (req.status === "open" || req.status === "pending_approval");
    const managerCancel = !canCancelOwn && canApprove && awaitingRecipient;
    if (canCancelOwn || managerCancel) {
      if (managerCancel) actions.push(renderNoteField(req));
      const cancelNote = managerCancel ? resolveNotes[req.id]?.trim() || undefined : undefined;
      actions.push(
        <Button
          key="cancel"
          className="dg-btn dg-btn-secondary"
          disabled={hasRunningAction}
          onClick={() =>
            setPendingConfirmation({
              confirmLabel: "Cancel request",
              key: `cancel:${req.id}`,
              ...describeCancelRequestConfirmation(req),
              onConfirm: async () => {
                const done = await onCancel(req.id, req.requesterEmpId, cancelNote);
                if (cancelNote && done !== false) clearNote(req.id);
                return done;
              },
              title: `Cancel ${isOwnRequest ? "your" : "this"} request for ${requestLabel}?`,
              variant: "warning",
            })
          }
          style={{
            fontSize: "var(--dg-fs-caption)",
            padding: "7px 14px",
          }}
        >
          {isOwnRequest ? "Cancel" : "Cancel request"}
        </Button>,
      );
    }

    const orderedActions = [...actions, ...primaryActions];
    if (orderedActions.length === 0) return null;

    return (
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 2 }}>
        {orderedActions}
      </div>
    );
  }

  // ── Render ───────────────────────────────────────────────────────────────

  const tabData = getTabData();
  const emptyMessage = getEmptyMessage();
  // The approval queue is split by what each request is waiting on: the
  // manager, a claimant, or the person it was aimed at. One column per group.
  const queueGroups = activeTab === "approval" ? groupManagerQueue(tabData) : null;
  // The panel opens at the standard width and grows leftwards only when the
  // tab in front needs the room: a second column once there are two cards (or
  // two queue groups), a third from three, and the history filters always
  // want the full spread.
  const columnCount = queueGroups ? queueGroups.length : tabData.length;
  const panelWidthClass =
    activeTab === "history" || columnCount >= 3
      ? " dg-panel--max"
      : columnCount === 2
        ? " dg-panel--cols-2"
        : "";

  return createPortal(
    <>
      <ProgressBar loading={loading} />
      {pendingConfirmation && (
        <ConfirmDialog
          confirmLabel={pendingConfirmation.confirmLabel}
          isLoading={runningConfirmationKey === pendingConfirmation.key}
          message={pendingConfirmation.message}
          summary={
            pendingConfirmation.points?.length ? { points: pendingConfirmation.points } : undefined
          }
          title={pendingConfirmation.title}
          variant={pendingConfirmation.variant}
          onCancel={() => {
            if (!runningConfirmationKey) {
              setPendingConfirmation(null);
            }
          }}
          onConfirm={() => confirmPendingAction()}
        />
      )}
      {/* Backdrop */}
      <div className={`dg-panel-overlay${closing ? " closing" : ""}`} onClick={close} />

      {/* Panel */}
      <div
        className={`dg-panel${panelWidthClass}${closing ? " closing" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label="Shift requests"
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
            <div className="dg-overlay-title">Shift Requests</div>
            <div className="dg-overlay-subtitle">Pickups, swaps, and approvals</div>
          </div>
          {!isMobile && <CloseButton size="lg" onClick={close} aria-label="Close panel" />}
        </div>

        <div className="shrink-0 bg-[var(--dg-color-surface)] px-5">
          <UnderlineTabs<Tab>
            compact
            aria-label="Shift request lists"
            idPrefix="shift-requests"
            items={tabs
              .filter((tab) => tab.visible)
              .map((tab) => ({ value: tab.key, label: tab.label, count: tab.count }))}
            value={activeTab}
            onChange={setActiveTab}
          />
        </div>

        {/* Scrollable content */}
        <div
          {...underlineTabPanelProps("shift-requests", activeTab)}
          ref={panelBodyRef}
          style={{
            flex: 1,
            minHeight: 0,
            overflowY: "auto",
            padding: isMobile ? "16px" : "20px 24px",
          }}
        >
          {activeTab === "history" ? (
            <div
              // Each filter is at least as wide as its own value and shares
              // the leftover, wrapping as needed, rather than four equal
              // tracks that clip the date range and pad "All types".
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: 8,
                marginBottom: 16,
              }}
            >
              <DateRangePicker
                id="request-history-dates"
                style={{ flex: "1 1 auto" }}
                allowClear
                label="Shift dates"
                onChange={(next) => {
                  setHistoryFrom(next.from);
                  setHistoryTo(next.to);
                }}
                placeholder="Any shift date"
                value={{ from: historyFrom, to: historyTo }}
              />
              <CustomSelect
                style={{ flex: "1 1 auto" }}
                ariaLabel="Request type"
                fontSize="var(--dg-fs-caption)"
                onChange={setHistoryType}
                options={[
                  { value: "all", label: "All types" },
                  { value: "swap", label: "Swaps" },
                  { value: "pickup", label: "Pickups" },
                  { value: "calloff", label: "Call-off" },
                ]}
                value={historyType}
              />
              {canReviewOrg ? (
                <StaffMultiSelect
                  style={{ flex: "1 1 auto" }}
                  onChange={setHistoryStaff}
                  options={staffOptions}
                  value={historyStaff}
                />
              ) : null}
              <div
                style={{
                  flexBasis: "100%",
                  minWidth: 0,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: 8,
                  marginTop: 4,
                }}
              >
                {/* Five outcomes with their counts outgrow a phone, so the
                    track scrolls sideways there rather than off the panel. */}
                <div
                  style={{
                    minWidth: 0,
                    maxWidth: "100%",
                    overflowX: "auto",
                    scrollbarWidth: "none",
                  }}
                >
                  <SpanTabs<ShiftRequestOutcome | "all">
                    aria-label="Outcome"
                    items={HISTORY_OUTCOMES.map((outcome) => {
                      const count = historyCounts?.[outcome.value];
                      return {
                        ...outcome,
                        count,
                        countMax: Number.MAX_SAFE_INTEGER,
                        countLabel: count === undefined ? undefined : `${count} requests`,
                      };
                    })}
                    value={historyOutcome}
                    onChange={(next) => {
                      setHistoryOutcome(next);
                      setOpenHistoryId(null);
                    }}
                  />
                </div>
                {isMobile ? null : (
                  <span
                    style={{
                      fontSize: "var(--dg-fs-footnote)",
                      color: "var(--dg-color-text-muted)",
                    }}
                  >
                    Newest decision first
                  </span>
                )}
              </div>
            </div>
          ) : null}
          {tabData.length === 0 ? (
            loading || (activeTab === "history" && historyQuery.isPending) ? (
              <CardGridSkeleton
                cards={isMobile ? 3 : 6}
                singleColumn={isMobile}
                label="Loading requests"
              />
            ) : (
              <EmptyState
                size="compact"
                title={emptyMessage.title}
                description={emptyMessage.description}
                action={
                  activeTab === "history" && historyFilterCount > 0 ? (
                    <ClearFiltersButton
                      activeFilterCount={historyFilterCount}
                      onClear={clearHistoryFilters}
                    />
                  ) : undefined
                }
              />
            )
          ) : activeTab === "history" ? (
            <RequestHistoryLedger
              months={historyMonths}
              openId={openHistoryId}
              onToggle={(id) => setOpenHistoryId((current) => (current === id ? null : id))}
              describeRow={describeHistoryRow}
              renderPill={renderRequestPill}
              renderDetails={(req) => renderCard(req, "details")}
              shownCount={historyRequests.length}
              total={historyCounts ? historyCounts[historyOutcome] : null}
              hasMore={historyQuery.hasNextPage}
              loadingMore={historyQuery.isFetchingNextPage}
              onLoadMore={() => void historyQuery.fetchNextPage()}
              compact={isMobile}
            />
          ) : queueGroups ? (
            <div
              style={{
                display: "grid",
                // A column is never narrower than a card needs to show a name
                // beside its pill; groups wrap under one another once the
                // panel cannot hold them side by side.
                gridTemplateColumns: isMobile ? "1fr" : "repeat(auto-fit, minmax(340px, 1fr))",
                gap: 16,
                alignItems: "start",
              }}
            >
              {queueGroups.map((group) => (
                <section
                  key={group.key}
                  aria-labelledby={`request-queue-${group.key}`}
                  style={{ display: "flex", flexDirection: "column", gap: 10, minWidth: 0 }}
                >
                  <h3
                    id={`request-queue-${group.key}`}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      margin: 0,
                      fontSize: "var(--dg-fs-caption)",
                      fontWeight: 600,
                      color: "var(--dg-color-text-secondary)",
                    }}
                  >
                    {group.label}
                    <NumericBadge count={group.requests.length} />
                  </h3>
                  {group.requests.map((req) => renderCard(req))}
                </section>
              ))}
            </div>
          ) : (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: isMobile ? "1fr" : "repeat(auto-fill, minmax(340px, 1fr))",
                gap: 10,
                alignItems: "start",
              }}
            >
              {tabData.map((req) => renderCard(req))}
            </div>
          )}
        </div>
        <ScrollOverflowCue />
      </div>
      {unsavedChangesDialog}
    </>,
    document.body,
  );
}
