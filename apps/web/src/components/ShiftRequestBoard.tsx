"use client";
import { ArrowUpDown, ChevronLeft, Clock, Hourglass } from "lucide-react";

import { isValidElement, useEffect, useMemo, useRef, useState } from "react";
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
import {
  RequestActiveList,
  type ActiveRequestGroup,
  type ActiveRequestRow,
} from "@/components/shift-requests/RequestActiveList";
import { queryKeys } from "@/lib/query-keys";
import {
  describeAwaitingRecipient,
  describeClaimApproval,
  describeShiftRequest,
  describeShiftRequestNoteRecipients,
  describeShiftRequestPill,
  formatShiftRequestStatusLabel,
  isAwaitingRecipient,
  SHIFT_REQUEST_DECLINE_MESSAGE,
  formatShiftRequestNote,
  shiftRequestViewerName,
  countRequestsBy,
  DEFAULT_ORGANIZATION_LABELS,
  describeShiftRequestWaitingOn,
  pluralLabelNoun,
  singularLabelNoun,
  filterRequests,
  groupRequestsByShiftDay,
  REQUEST_PAGE_SIZE,
  REQUEST_SECTION_ORDER,
  REQUEST_SECTION_TITLES,
  soonestShiftDate,
  splitRequestSections,
  type RequestSectionKey,
} from "@dubgrid/domain";
import { formatScheduleTimeRange, getIsoDateInTimeZone } from "@dubgrid/schedule-core";
import { resolveJobChipTone } from "@dubgrid/design-tokens";
import { FILLED_PILL_BORDER } from "@/lib/colors";

// ── Types ────────────────────────────────────────────────────────────────────

interface ShiftRequestBoardProps {
  /**
   * Where to open; a deep link from an alert names it. The names are the old
   * tabs', each landing on what replaced it.
   */
  initialTab?: ShiftRequestBoardTarget;
  /** A request to open on and mark, such as the one on a shift the viewer opened. */
  focusRequestId?: string | null;
  /** Needed for the history lookup, which fetches on its own terms. */
  orgId: string | null;
  /** Everyone the history lookup can filter by; defaults to nobody. */
  staffOptions?: StaffOption[];
  /** Focus area names by id, for the shift panels. */
  focusAreaNameMap?: Map<number, string>;
  /** The organization's own word for a focus area. */
  focusAreaLabel?: string;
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

export type ShiftRequestBoardTarget = "available" | "mine" | "approval" | "history";
type Tab = "requests" | "history";

const TARGET_SECTIONS: Record<Exclude<ShiftRequestBoardTarget, "history">, RequestSectionKey> = {
  available: "open-shifts",
  mine: "yours",
  approval: "needs-you",
};

/** How many of each section the overview shows before See all. */
const OVERVIEW_PREVIEW: Record<RequestSectionKey, number> = {
  "needs-you": 5,
  yours: 5,
  "open-shifts": 3,
  team: 3,
};

const REQUEST_TYPE_TABS: Array<{ value: ShiftRequestType | "all"; label: string }> = [
  { value: "all", label: "All" },
  { value: "calloff", label: "Call-offs" },
  { value: "swap", label: "Swaps" },
  { value: "pickup", label: "Pickups" },
];

const KIND_LABEL: Record<ShiftRequestType, string> = {
  pickup: "Pickup",
  swap: "Swap",
  calloff: "Call-off",
};

// The row's answer; the note and Cancel wait in the opened details.
const ROW_ACTION_KEYS = new Set(["claim", "accept", "decline", "reject", "approve"]);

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
  focusAreaLabel = DEFAULT_ORGANIZATION_LABELS.focusArea,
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
  const canReviewOrg = canApprove || canViewAllRequests;
  const [activeTab, setActiveTab] = useState<Tab>(
    initialTab === "history" ? "history" : "requests",
  );
  // A section's See all, or null for the overview of every section.
  const [section, setSection] = useState<RequestSectionKey | null>(
    initialTab && initialTab !== "history" ? TARGET_SECTIONS[initialTab] : null,
  );
  const [openRequestId, setOpenRequestId] = useState<string | null>(focusRequestId);
  const [sectionType, setSectionType] = useState<ShiftRequestType | "all">("all");
  const [sectionStaff, setSectionStaff] = useState<string[]>([]);
  const [sectionArea, setSectionArea] = useState<string>("all");
  const [sectionShown, setSectionShown] = useState(REQUEST_PAGE_SIZE);
  const timeZone = useMemo(() => Intl.DateTimeFormat().resolvedOptions().timeZone, []);

  // Each active request sits in one section, soonest shift first.
  const sections = useMemo(
    () =>
      splitRequestSections(
        {
          visible: approvalQueue ?? pendingApproval,
          mine: myRequests,
          openShifts: openPickups,
          canSeeTeam: canReviewOrg,
        },
        { employeeId: currentEmpId, canApprove },
      ),
    [
      approvalQueue,
      pendingApproval,
      myRequests,
      openPickups,
      canReviewOrg,
      currentEmpId,
      canApprove,
    ],
  );

  const sectionOf = useMemo(() => {
    const map = new Map<string, RequestSectionKey>();
    for (const key of REQUEST_SECTION_ORDER) {
      for (const request of sections[key]) map.set(request.id, key);
    }
    return map;
  }, [sections]);

  // A request named by an alert or a shift opens where it sits: in place on
  // the overview, or in its section's See all when the overview cuts it off.
  const focusPlacedRef = useRef(false);
  useEffect(() => {
    if (!focusRequestId || focusPlacedRef.current || loading) return;
    for (const key of REQUEST_SECTION_ORDER) {
      const index = sections[key].findIndex((request) => request.id === focusRequestId);
      if (index < 0) continue;
      focusPlacedRef.current = true;
      if (index >= OVERVIEW_PREVIEW[key]) {
        setSection(key);
        setSectionShown(Math.ceil((index + 1) / REQUEST_PAGE_SIZE) * REQUEST_PAGE_SIZE);
      }
      return;
    }
  }, [focusRequestId, loading, sections]);
  // Brings the focused request into view once its list has drawn it.
  const panelBodyRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!focusRequestId) return;
    panelBodyRef.current
      ?.querySelector<HTMLElement>(`[data-request-id="${focusRequestId}"]`)
      ?.scrollIntoView?.({ block: "nearest" });
  }, [focusRequestId, activeTab, section, loading]);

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

  // Neither tab carries a count: Needs you counts what waits on you, beside
  // its own heading.
  const tabs: Array<{ value: Tab; label: string }> = [
    { value: "requests", label: "Requests" },
    { value: "history", label: "History" },
  ];

  const focusAreasOf = (request: ShiftRequest) => [
    request.requesterFocusAreaId ?? request.requesterPresentation?.focusAreaId ?? null,
    request.targetFocusAreaId ?? request.targetPresentation?.focusAreaId ?? null,
  ];
  const sectionRequests = section ? sections[section] : [];
  // The type tabs count within the other filters, so each says what picking
  // it would show.
  const sectionBeforeType = filterRequests(
    sectionRequests,
    {
      people: canReviewOrg ? sectionStaff : [],
      focusAreaIds: sectionArea === "all" ? [] : [Number(sectionArea)],
    },
    focusAreasOf,
  );
  const sectionTypeCounts = countRequestsBy(sectionBeforeType, (request) => [request.type]);
  const sectionMatches =
    sectionType === "all"
      ? sectionBeforeType
      : sectionBeforeType.filter((request) => request.type === sectionType);
  const sectionFilterCount = [
    sectionType !== "all",
    canReviewOrg && sectionStaff.length > 0,
    sectionArea !== "all",
  ].filter(Boolean).length;
  const sectionAreaOptions = useMemo(() => {
    const ids = new Set<number>();
    for (const request of section ? sections[section] : []) {
      for (const id of [
        request.requesterFocusAreaId ?? request.requesterPresentation?.focusAreaId ?? null,
        request.targetFocusAreaId ?? request.targetPresentation?.focusAreaId ?? null,
      ]) {
        if (id != null) ids.add(id);
      }
    }
    return [...ids]
      .map((id) => ({ value: String(id), label: focusAreaNameMap?.get(id) ?? `Area ${id}` }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [focusAreaNameMap, section, sections]);
  const clearSectionFilters = () => {
    setSectionType("all");
    setSectionStaff([]);
    setSectionArea("all");
    setSectionShown(REQUEST_PAGE_SIZE);
  };
  const openSection = (key: RequestSectionKey | null) => {
    setSection(key);
    setOpenRequestId(null);
    clearSectionFilters();
    panelBodyRef.current?.scrollTo?.({ top: 0 });
  };

  const todayIso = getIsoDateInTimeZone(new Date(), timeZone);
  const tomorrowIso = getIsoDateInTimeZone(new Date(Date.now() + 86_400_000), timeZone);
  function dayParts(date: string): { weekday: string; date: string; heading: string } {
    const at = new Date(`${date}T00:00:00`);
    const weekday = at.toLocaleDateString("en-US", { weekday: "short" });
    const monthDay = at.toLocaleDateString("en-US", { month: "short", day: "numeric" });
    const relative = date === todayIso ? "Today" : date === tomorrowIso ? "Tomorrow" : null;
    return {
      weekday: relative ?? weekday,
      date: monthDay,
      heading: [relative, `${weekday}, ${monthDay}`].filter(Boolean).join(" \u00b7 "),
    };
  }

  // An active row: the day of its soonest shift, who is on it, and what was
  // asked, with the shift spelled out so the row can be answered unopened.
  function describeActiveRow(req: ShiftRequest): ActiveRequestRow {
    const copy = describeShiftRequest(req, currentEmpId);
    const target = req.targetEmpId === currentEmpId ? "You" : req.targetName;
    const who =
      target == null
        ? copy.title
        : `${copy.title} ${req.type === "swap" ? "\u2194" : "\u2192"} ${target}`;
    const requesterParty = describeParty(req, "requester", "", req.requesterShiftLabel);
    const shift = requesterParty
      ? [requesterParty.shiftLabel, requesterParty.timeRange].filter(Boolean).join(", ")
      : req.requesterShiftLabel;
    const kind = req.parentRequestId != null ? "Open shift" : KIND_LABEL[req.type];
    let what = `${kind} \u00b7 ${shift}`;
    if (req.type === "swap") {
      const targetParty = describeParty(req, "target", "", req.targetShiftLabel ?? "");
      if (targetParty) {
        what += ` for ${targetParty.shiftLabel}, ${dayParts(targetParty.date).weekday}`;
      }
    }
    if (requesterParty?.focusAreaName) what += ` \u00b7 ${requesterParty.focusAreaName}`;
    const day = dayParts(soonestShiftDate(req));
    // What waits on someone else says on whom; what waits on you, or on
    // anyone to claim it, needs no such line.
    const home = sectionOf.get(req.id);
    return {
      weekday: day.weekday,
      date: day.date,
      who,
      summary: what,
      waiting: home === "yours" || home === "team" ? describeShiftRequestWaitingOn(req) : null,
      timeLeft: timeRemainingLabel(req.expiresAt),
    };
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

  // ── Request details ──────────────────────────────────────────────────────

  // A row opened in place. The row already names who and what, so this shows
  // the shifts, the absence, the time left or the decision, the note, and
  // whatever the row has no room for (the decision note and Cancel).
  function renderDetails(req: ShiftRequest) {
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

    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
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

        {renderActions(req, isOwnRequest, isTarget, "details")}
      </div>
    );
  }

  // ── Action buttons ───────────────────────────────────────────────────────

  function renderActions(
    req: ShiftRequest,
    isOwnRequest: boolean,
    isTarget: boolean,
    slot: "row" | "details",
  ) {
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

    // Approve / Reject: someone else's request waiting for a manager. Nobody
    // decides their own, as in Needs you.
    if (canApprove && req.status === "pending_approval" && !isOwnRequest) {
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

    const orderedActions = [...actions, ...primaryActions].filter(
      (action) =>
        isValidElement(action) && ROW_ACTION_KEYS.has(String(action.key)) === (slot === "row"),
    );
    if (orderedActions.length === 0) return null;

    return slot === "row" ? (
      <span style={{ display: "flex", gap: 8 }}>{orderedActions}</span>
    ) : (
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 2 }}>
        {orderedActions}
      </div>
    );
  }

  // ── Render ───────────────────────────────────────────────────────────────

  const overviewGroups: ActiveRequestGroup[] = REQUEST_SECTION_ORDER.filter(
    (key) => sections[key].length > 0,
  ).map((key) => {
    const all = sections[key];
    const preview = OVERVIEW_PREVIEW[key];
    return {
      key,
      title: REQUEST_SECTION_TITLES[key],
      count: all.length,
      requests: all.slice(0, preview),
      action:
        all.length > preview
          ? {
              label: `See all ${all.length.toLocaleString("en-US")}`,
              ariaLabel: `See all ${REQUEST_SECTION_TITLES[key].toLowerCase()}`,
              onClick: () => openSection(key),
            }
          : undefined,
    };
  });
  const sectionShownRequests = sectionMatches.slice(0, sectionShown);
  const sectionDays: ActiveRequestGroup[] = groupRequestsByShiftDay(
    sectionShownRequests,
    sectionMatches,
  ).map((day) => ({
    key: day.date,
    title: dayParts(day.date).heading,
    count: day.count,
    requests: day.items,
    sticky: true,
  }));
  const renderRowActions = (req: ShiftRequest) =>
    renderActions(
      req,
      currentEmpId === req.requesterEmpId,
      currentEmpId === req.targetEmpId,
      "row",
    );
  const toggleRequest = (id: string) => setOpenRequestId((current) => (current === id ? null : id));
  const showSkeleton = loading && overviewGroups.length === 0;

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
      {/* One row per request fits the standard review width on both tabs. */}
      <div
        className={`dg-panel dg-panel--cols-2${closing ? " closing" : ""}`}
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
            items={tabs}
            value={activeTab}
            onChange={(next) => {
              setActiveTab(next);
              if (next === "requests") openSection(null);
            }}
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
            <>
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
              {historyRequests.length === 0 ? (
                historyQuery.isPending ? (
                  <CardGridSkeleton cards={3} singleColumn label="Loading requests" />
                ) : (
                  <EmptyState
                    size="compact"
                    title="No decided requests match"
                    action={
                      historyFilterCount > 0 ? (
                        <ClearFiltersButton
                          activeFilterCount={historyFilterCount}
                          onClear={clearHistoryFilters}
                        />
                      ) : undefined
                    }
                  />
                )
              ) : (
                <RequestHistoryLedger
                  months={historyMonths}
                  openId={openHistoryId}
                  onToggle={(id) => setOpenHistoryId((current) => (current === id ? null : id))}
                  describeRow={describeHistoryRow}
                  renderPill={renderRequestPill}
                  renderDetails={renderDetails}
                  shownCount={historyRequests.length}
                  total={historyCounts ? historyCounts[historyOutcome] : null}
                  hasMore={historyQuery.hasNextPage}
                  loadingMore={historyQuery.isFetchingNextPage}
                  onLoadMore={() => void historyQuery.fetchNextPage()}
                  compact={isMobile}
                />
              )}
            </>
          ) : section ? (
            <>
              <div style={{ display: "flex", flexDirection: "column", gap: 12, marginBottom: 4 }}>
                <Button
                  type="button"
                  className="dg-btn dg-btn-ghost"
                  onClick={() => openSection(null)}
                  style={{ alignSelf: "flex-start", gap: 4, padding: "4px 8px 4px 2px" }}
                >
                  <ChevronLeft size={16} aria-hidden="true" />
                  Requests
                </Button>
                <h3
                  style={{
                    display: "flex",
                    alignItems: "baseline",
                    gap: 8,
                    margin: 0,
                    fontSize: "var(--dg-fs-title)",
                    fontWeight: 600,
                    color: "var(--dg-color-text-primary)",
                  }}
                >
                  {REQUEST_SECTION_TITLES[section]}
                  <span
                    className="dg-tabular-nums"
                    style={{
                      fontSize: "var(--dg-fs-caption)",
                      fontWeight: 500,
                      color: "var(--dg-color-text-muted)",
                    }}
                  >
                    {sectionRequests.length.toLocaleString("en-US")}
                  </span>
                </h3>
                <div
                  style={{
                    minWidth: 0,
                    maxWidth: "100%",
                    overflowX: "auto",
                    scrollbarWidth: "none",
                  }}
                >
                  <SpanTabs<ShiftRequestType | "all">
                    aria-label="Request type"
                    className={isMobile ? "dg-span-tabs--tight" : ""}
                    items={REQUEST_TYPE_TABS.map((tab) => {
                      const count =
                        tab.value === "all"
                          ? sectionBeforeType.length
                          : (sectionTypeCounts.get(tab.value) ?? 0);
                      return {
                        ...tab,
                        count,
                        countMax: Number.MAX_SAFE_INTEGER,
                        countLabel: `${count} requests`,
                      };
                    })}
                    value={sectionType}
                    onChange={(next) => {
                      setSectionType(next);
                      setSectionShown(REQUEST_PAGE_SIZE);
                    }}
                  />
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
                  {canReviewOrg ? (
                    <StaffMultiSelect
                      onChange={(next) => {
                        setSectionStaff(next);
                        setSectionShown(REQUEST_PAGE_SIZE);
                      }}
                      options={staffOptions}
                      value={sectionStaff}
                    />
                  ) : null}
                  {sectionAreaOptions.length > 1 ? (
                    <CustomSelect
                      ariaLabel={singularLabelNoun(focusAreaLabel)}
                      fontSize="var(--dg-fs-caption)"
                      onChange={(next) => {
                        setSectionArea(next);
                        setSectionShown(REQUEST_PAGE_SIZE);
                      }}
                      options={[
                        { value: "all", label: `All ${pluralLabelNoun(focusAreaLabel)}` },
                        ...sectionAreaOptions,
                      ]}
                      value={sectionArea}
                    />
                  ) : null}
                  {isMobile ? null : (
                    <span
                      style={{
                        marginLeft: "auto",
                        fontSize: "var(--dg-fs-footnote)",
                        color: "var(--dg-color-text-muted)",
                      }}
                    >
                      Soonest shift first
                    </span>
                  )}
                </div>
              </div>
              {sectionMatches.length === 0 ? (
                <EmptyState
                  size="compact"
                  title="No requests match"
                  action={
                    sectionFilterCount > 0 ? (
                      <ClearFiltersButton
                        activeFilterCount={sectionFilterCount}
                        onClear={clearSectionFilters}
                      />
                    ) : undefined
                  }
                />
              ) : (
                <>
                  <RequestActiveList
                    groups={sectionDays}
                    openId={openRequestId}
                    focusId={focusRequestId}
                    onToggle={toggleRequest}
                    describeRow={describeActiveRow}
                    renderRowActions={renderRowActions}
                    renderDetails={renderDetails}
                    compact={isMobile}
                  />
                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      gap: 10,
                      padding: "20px 0 8px",
                    }}
                  >
                    <span
                      className="dg-tabular-nums"
                      style={{
                        fontSize: "var(--dg-fs-footnote)",
                        color: "var(--dg-color-text-muted)",
                      }}
                    >
                      Showing {sectionShownRequests.length.toLocaleString("en-US")} of{" "}
                      {sectionMatches.length.toLocaleString("en-US")}
                    </span>
                    {sectionShownRequests.length < sectionMatches.length ? (
                      <Button
                        type="button"
                        className="dg-btn dg-btn-secondary"
                        onClick={() => setSectionShown((shown) => shown + REQUEST_PAGE_SIZE)}
                      >
                        Show more
                      </Button>
                    ) : null}
                  </div>
                </>
              )}
            </>
          ) : showSkeleton ? (
            <CardGridSkeleton cards={3} singleColumn label="Loading requests" />
          ) : overviewGroups.length === 0 ? (
            <EmptyState
              size="compact"
              title="No active requests"
              description={
                currentEmpId
                  ? "Open one of your shifts on the schedule to offer, swap or call it off."
                  : undefined
              }
            />
          ) : (
            <RequestActiveList
              groups={overviewGroups}
              openId={openRequestId}
              focusId={focusRequestId}
              onToggle={toggleRequest}
              describeRow={describeActiveRow}
              renderRowActions={renderRowActions}
              renderDetails={renderDetails}
              compact={isMobile}
            />
          )}
        </div>
        <ScrollOverflowCue />
      </div>
      {unsavedChangesDialog}
    </>,
    document.body,
  );
}
