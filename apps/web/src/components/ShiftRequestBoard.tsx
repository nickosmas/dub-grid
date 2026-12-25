"use client";
import { ChevronLeft } from "lucide-react";

import { isValidElement, useEffect, useMemo, useRef, useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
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
  hasApprovalWarning,
  loadApprovalDraftWarning,
} from "@/components/shift-requests/approval-draft-warning";
import { describeCancelRequestConfirmation } from "@/components/shift-requests/cancel-request-copy";
import ProgressBar from "@/components/ProgressBar";
import { joinShiftJobSegmentNames } from "@/lib/shift-job-segments";
import { joinAssignmentNames } from "@/lib/assignable-shifts";
import { StatusPill, type StatusPillTone } from "@/components/ui/status-pill";
import CustomSelect from "@/components/CustomSelect";
import StaffMultiSelect, { type StaffOption } from "@/components/StaffMultiSelect";
import DateRangePicker from "@/components/ui/date-range-picker";
import {
  fetchShiftRequestHistory,
  type ShiftRequestHistoryCursor,
  type ShiftRequestHistorySort,
  type ShiftRequestOutcome,
} from "@/features/schedule/client/api";
import { RequestFace } from "@/components/shift-requests/RequestFace";
import { RequestHistoryLedger } from "@/components/shift-requests/RequestHistoryLedger";
import { RequestSteps } from "@/components/shift-requests/RequestSteps";
import {
  RequestBanner,
  RequestNoteBox,
  RequestShiftBlock,
  SwapMark,
} from "@/components/shift-requests/RequestDetailParts";
import {
  RequestActiveList,
  type ActiveRequestGroup,
  type ActiveRequestRow,
} from "@/components/shift-requests/RequestActiveList";
import { REQUEST_LIST_INSET } from "@/components/shift-requests/RequestPeriodBand";
import { RequestSearchField } from "@/components/shift-requests/RequestSearchField";
import { useRequestSearch } from "@/components/shift-requests/use-request-search";
import { RequestsLoadError } from "@/components/shift-requests/RequestsLoadError";
import { queryKeys } from "@/lib/query-keys";
import {
  describeSwapShifts,
  formatExpiry,
  formatRequestMoment,
  REQUEST_NOTE_MAX_LENGTH,
  formatTimeLeft,
} from "@/lib/shift-request-rows";
import {
  canBackOutOfShiftRequest,
  describeShiftRequestBackOut,
  buildRequestSearchSuggestions,
  compareBySoonestShift,
  describeClaimApproval,
  describeOwnShiftRequest,
  describeShiftRequest,
  describeShiftRequestBanner,
  describeShiftRequestNoteRecipients,
  describeShiftRequestPill,
  formatShiftRequestStatusLabel,
  isAwaitingRecipient,
  isOwnShiftRequest,
  SHIFT_REQUEST_DECLINE_MESSAGE,
  managerNoteOf,
  countRequestsBy,
  DEFAULT_ORGANIZATION_LABELS,
  describeShiftRequestWaitingOn,
  pluralLabelNoun,
  singularLabelNoun,
  filterRequests,
  groupPastByPeriod,
  groupWaitingByPeriod,
  REQUEST_PAGE_SIZE,
  REQUEST_SECTION_ORDER,
  REQUEST_SECTION_PREVIEW,
  REQUEST_SECTION_TITLES,
  soonestShiftDate,
  splitRequestSections,
  describeFinishedShiftRequest,
  describeShiftRequestMark,
  shiftRequestEventsFromRequest,
  type RequestSectionKey,
} from "@dubgrid/domain";
import {
  formatScheduleDateLabel,
  formatScheduleTimeRange,
  getIsoDateInTimeZone,
} from "@dubgrid/schedule-core";
import { resolveJobChipTone } from "@dubgrid/design-tokens";

// ── Types ────────────────────────────────────────────────────────────────────

interface ShiftRequestBoardProps {
  /**
   * Where to open; a deep link from an alert names it. The names are the old
   * tabs', each landing on what replaced it.
   */
  initialTab?: ShiftRequestBoardTarget;
  /** A request to open on and mark, such as the one on a shift the viewer opened. */
  focusRequestId?: string | null;
  /** Counts each link into the board, so one followed while it's open moves it. */
  visit?: number;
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
  /** Why the active requests couldn't be loaded, if they couldn't. */
  error?: string | null;
  onRetry?: () => Promise<unknown>;
  /** The organization's, which every day and time here reads in. */
  timeZone: string | null;
  currentEmpId: string | null;
  canApprove: boolean;
  /** A Gridmaster impersonating a member: nothing is approved on the spot. */
  isImpersonating?: boolean;
  /** Whether the viewer could work this open shift; everyone could by default. */
  canClaimRequest?: (request: ShiftRequest) => boolean;
  onClaim: (requestId: string) => void | Promise<unknown>;
  onRespond: (requestId: string, accept: boolean) => void | Promise<unknown>;
  /** Takes back the viewer's claim or acceptance while a manager decides. */
  onBackOut: (requestId: string) => void | Promise<unknown>;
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

// Where the History query's key names the one request it reads.
const HISTORY_REQUEST_KEY_INDEX = queryKeys.shiftRequests.all("").length + 1;

const TARGET_SECTIONS: Record<Exclude<ShiftRequestBoardTarget, "history">, RequestSectionKey> = {
  available: "open-shifts",
  mine: "yours",
  approval: "needs-you",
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

// The row's answer; the note, and withdrawing someone else's request with one,
// wait in the opened details.
const ROW_ACTION_KEYS = new Set([
  "claim",
  "accept",
  "decline",
  "reject",
  "approve",
  "cancel",
  "back-out",
]);

const REQUEST_DETAILS_WIDTH = 480;

const FINISHED_STATUSES: ReadonlySet<string> = new Set([
  "approved",
  "rejected",
  "cancelled",
  "expired",
]);

// What a section's own page says once nothing is left in it.
const SECTION_EMPTY_TITLES: Record<RequestSectionKey, string> = {
  "needs-you": "Nothing needs you right now",
  yours: "You have no active requests",
  "open-shifts": "No open shifts to pick up",
  team: "No active team requests",
};

const requestCountLabel = (count: number) =>
  `${count.toLocaleString("en-US")} ${count === 1 ? "request" : "requests"}`;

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
  visit = 0,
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
  error = null,
  onRetry,
  timeZone: orgTimeZone,
  currentEmpId,
  canApprove,
  isImpersonating = false,
  canClaimRequest,
  onClaim,
  onRespond,
  onBackOut,
  onResolve,
  onCancel,
  onClose,
  absenceTypeMap,
  assignmentNameMap,
}: ShiftRequestBoardProps) {
  const isMobile = useMediaQuery(MOBILE);
  const staffById = useMemo(
    () => new Map(staffOptions.map((person) => [person.id, person])),
    [staffOptions],
  );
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
  // The one decided request an alert opened, alone in History.
  const [historyRequestId, setHistoryRequestId] = useState<string | null>(null);
  const [openHistoryId, setOpenHistoryId] = useState<string | null>(null);
  const timeZone = useMemo(
    () => orgTimeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
    [orgTimeZone],
  );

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

  const todayIso = getIsoDateInTimeZone(new Date(), timeZone);
  const active = useMemo(
    () => REQUEST_SECTION_ORDER.flatMap((key) => sections[key]).sort(compareBySoonestShift),
    [sections],
  );
  const focusAreasOf = (request: ShiftRequest) => [
    request.requesterFocusAreaId ?? request.requesterPresentation?.focusAreaId ?? null,
    request.targetFocusAreaId ?? request.targetPresentation?.focusAreaId ?? null,
  ];
  // What a row names besides people, so a search finds what it shows.
  const searchedNamesOf = (request: ShiftRequest) => [
    ...[...(request.requesterSegments ?? []), ...(request.targetSegments ?? [])].flatMap(
      (segment) => [segment.shiftName, segment.isShiftOnly ? null : segment.jobName],
    ),
    ...focusAreasOf(request).map((id) => (id == null ? null : focusAreaNameMap?.get(id))),
    request.absenceTypeId == null ? null : absenceTypeMap?.get(request.absenceTypeId)?.name,
  ];
  const requestSearch = useRequestSearch({
    orgId,
    assignmentNameMap,
    timeZone,
    todayIso,
    active,
    namesOf: searchedNamesOf,
    // Staff only search their own requests, so a colleague is no suggestion.
    knownNames: canReviewOrg ? staffOptions.map(({ name }) => name) : [],
  });
  const requesterOf = (request: ShiftRequest) =>
    staffById.get(request.requesterEmpId) ?? { id: request.requesterEmpId };
  const { isSearching } = requestSearch;
  const suggestions = useMemo(
    () => buildRequestSearchSuggestions(active, sections["needs-you"], todayIso),
    [active, sections, todayIso],
  );

  // Each section shows its first few, however many there are (owner, 2026-12-23).
  const previewOf = (key: RequestSectionKey) => REQUEST_SECTION_PREVIEW[key];

  // Following another link while the board is open starts it over there.
  const visitRef = useRef(visit);
  const focusPlacedRef = useRef<"list" | "history" | null>(null);
  const { setSearch: setRequestSearch } = requestSearch;
  useEffect(() => {
    if (visitRef.current === visit) return;
    visitRef.current = visit;
    focusPlacedRef.current = null;
    setActiveTab(initialTab === "history" ? "history" : "requests");
    setSection(initialTab && initialTab !== "history" ? TARGET_SECTIONS[initialTab] : null);
    setSectionType("all");
    setSectionStaff([]);
    setSectionArea("all");
    setSectionShown(REQUEST_PAGE_SIZE);
    setOpenRequestId(focusRequestId);
    setHistoryRequestId(null);
    setOpenHistoryId(null);
    setRequestSearch("");
  }, [visit, initialTab, focusRequestId, setRequestSearch]);

  // A request named by an alert or a shift opens where it sits: in place on
  // the overview, in its section's See all when the overview cuts it off, or
  // on its own in History once nothing waits on it any more.
  useEffect(() => {
    if (!focusRequestId || focusPlacedRef.current === "list" || loading) return;
    for (const key of REQUEST_SECTION_ORDER) {
      const index = sections[key].findIndex((request) => request.id === focusRequestId);
      if (index < 0) continue;
      focusPlacedRef.current = "list";
      setActiveTab("requests");
      setHistoryRequestId(null);
      if (index >= REQUEST_SECTION_PREVIEW[key]) {
        setSection(key);
        setSectionShown(Math.ceil((index + 1) / REQUEST_PAGE_SIZE) * REQUEST_PAGE_SIZE);
      } else {
        setSection((current) => (current == null ? null : key));
      }
      return;
    }
    if (error || focusPlacedRef.current === "history") return;
    focusPlacedRef.current = "history";
    setActiveTab("history");
    setSection(null);
    setHistoryRequestId(focusRequestId);
    setOpenHistoryId(focusRequestId);
  }, [error, focusRequestId, loading, sections, visit]);
  // Brings the focused request into view once its list has drawn it.
  const panelBodyRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!focusRequestId) return;
    panelBodyRef.current
      ?.querySelector<HTMLElement>(`[data-request-id="${focusRequestId}"]`)
      ?.scrollIntoView?.({ block: "nearest" });
  }, [focusRequestId, activeTab, section, loading, visit]);

  // History pages from the server, by decision time in the chosen order: every filter runs
  // in the query, so an organization with thousands of decided requests
  // loads 25 at a time, and the counts describe the whole history rather than
  // what has loaded. Anyone who can't review the organization's requests gets
  // their own; the route scopes them however they filter.
  const [historyFrom, setHistoryFrom] = useState("");
  const [historyTo, setHistoryTo] = useState("");
  const [historyType, setHistoryType] = useState<ShiftRequestType | "all">("all");
  const [historyOutcome, setHistoryOutcome] = useState<ShiftRequestOutcome | "all">("all");
  const [historySort, setHistorySort] = useState<ShiftRequestHistorySort>("newest");
  const [historyStaff, setHistoryStaff] = useState<string[]>([]);
  const historyPeople = canReviewOrg ? historyStaff : [];
  const historyQuery = useInfiniteQuery({
    queryKey: [
      ...queryKeys.shiftRequests.all(orgId ?? "none"),
      "history",
      historyRequestId,
      historyFrom,
      historyTo,
      historyType,
      historyOutcome,
      historyPeople,
      historySort,
      timeZone,
    ],
    queryFn: ({ pageParam }) =>
      fetchShiftRequestHistory(
        orgId!,
        assignmentNameMap,
        historyRequestId
          ? { timeZone, requestId: historyRequestId }
          : {
              timeZone,
              sort: historySort,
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
    // control losing its numbers on every click. One request on its own never
    // stands in for the list, nor the list for it.
    placeholderData: (previous, previousQuery) =>
      previousQuery?.queryKey[HISTORY_REQUEST_KEY_INDEX] === historyRequestId
        ? previous
        : undefined,
    enabled: Boolean(orgId),
    staleTime: 60_000,
  });
  const historyPages = historyQuery.data?.pages;
  const historyRequests = useMemo(
    () => historyPages?.flatMap((page) => page.requests) ?? [],
    [historyPages],
  );
  // The search shows whenever there is a request to find, waiting or decided.
  const offersSearch =
    historyRequests.length > 0 || REQUEST_SECTION_ORDER.some((key) => sections[key].length > 0);
  const historyCounts = historyPages?.[0]?.counts ?? null;
  const historyPeriods = useMemo(
    () =>
      groupPastByPeriod(historyRequests, {
        today: getIsoDateInTimeZone(new Date(), timeZone),
        answeredOn: (request) =>
          getIsoDateInTimeZone(new Date(request.resolvedAt ?? request.createdAt), timeZone),
        hasMore: historyQuery.hasNextPage,
        monthCounts: Object.assign({}, ...(historyPages ?? []).map((page) => page.monthCounts)),
      }),
    [historyPages, historyRequests, historyQuery.hasNextPage, timeZone],
  );
  // The shift-date window is the lookup itself, with its own clear.
  const historyFilterCount = [
    historyType !== "all",
    historyOutcome !== "all",
    canReviewOrg && historyStaff.length > 0,
  ].filter(Boolean).length;
  const isHistoryNarrowed = historyFilterCount > 0 || historyFrom !== "" || historyTo !== "";
  const showAllHistory = () => {
    focusPlacedRef.current = "list";
    setHistoryRequestId(null);
    setOpenHistoryId(null);
    panelBodyRef.current?.scrollTo?.({ top: 0 });
  };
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

  const tomorrowIso = getIsoDateInTimeZone(new Date(Date.now() + 86_400_000), timeZone);
  function dayParts(date: string): { weekday: string; date: string } {
    const at = new Date(`${date}T00:00:00`);
    const weekday = at.toLocaleDateString("en-US", { weekday: "short" });
    const monthDay = at.toLocaleDateString("en-US", { month: "short", day: "numeric" });
    const relative = date === todayIso ? "Today" : date === tomorrowIso ? "Tomorrow" : null;
    const year = date.slice(0, 4);
    return {
      // Another year's day is told by its year, not its weekday.
      weekday: relative ?? (year === todayIso.slice(0, 4) ? weekday : year),
      date: monthDay,
    };
  }

  // Both shifts of a swap, each on its own day, since the row's date is only
  // the sooner one's.
  function describeSwapPair(req: ShiftRequest): string | null {
    if (req.type !== "swap") return null;
    const [asker, asked] = [
      describeParty(req, "requester", "", req.requesterShiftLabel),
      describeParty(req, "target", "", req.targetShiftLabel ?? ""),
    ].map((party) => party && { shift: party.shiftLabel, time: party.timeRange, date: party.date });
    return asker && asked ? describeSwapShifts(asker, asked, todayIso) : null;
  }

  // A row: the day of its soonest shift, who is on it, and what was asked,
  // with the shift spelled out so the row can be answered unopened.
  function describeRow(req: ShiftRequest, listedIn?: RequestSectionKey): ActiveRequestRow {
    const copy = describeShiftRequest(req, currentEmpId);
    const target = req.targetEmpId === currentEmpId ? "You" : req.targetName;
    const requesterParty = describeParty(req, "requester", "", req.requesterShiftLabel);
    const shift =
      describeSwapPair(req) ??
      (requesterParty
        ? [requesterParty.shiftLabel, requesterParty.timeRange].filter(Boolean).join(", ")
        : req.requesterShiftLabel);
    // A call-off leads with its absence, the way people say it: "Sick call-off"
    // (owner, 2026-12-23).
    const absence =
      req.type === "calloff" && req.absenceTypeId != null
        ? absenceTypeMap?.get(req.absenceTypeId)?.name?.trim() || null
        : null;
    const kind =
      req.parentRequestId != null
        ? "Open shift"
        : absence
          ? `${absence} call-off`
          : KIND_LABEL[req.type];
    const who =
      listedIn === "yours"
        ? describeOwnShiftRequest(req, currentEmpId, absence)
        : target == null
          ? copy.title
          : `${copy.title} ${req.type === "swap" ? "\u2194" : "\u2192"} ${target}`;
    // Your requests leads with the kind, and every row of Open shifts is one.
    let what =
      listedIn === "yours" || listedIn === "open-shifts" ? shift : `${kind} \u00b7 ${shift}`;
    if (requesterParty?.focusAreaName) what += ` \u00b7 ${requesterParty.focusAreaName}`;
    const day = dayParts(soonestShiftDate(req));
    // What waits on someone else says on whom; what waits on you, or on
    // anyone to claim it, needs no such line.
    const home = sectionOf.get(req.id);
    const isActive = home != null;
    return {
      weekday: day.weekday,
      date: day.date,
      who,
      summary: what,
      waiting: home === "yours" || home === "team" ? describeShiftRequestWaitingOn(req) : null,
      timeLeft: isActive ? formatTimeLeft(req.expiresAt) : null,
      timeLeftHint: isActive ? formatExpiry(req.expiresAt, timeZone) : null,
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
    const when = formatScheduleDateLabel(req.requesterShiftDate, todayIso);
    return {
      title: copy.title,
      summary: [
        copy.subtitle,
        describeSwapPair(req) ?? [shift, when].filter(Boolean).join(", "),
      ].join(" \u00b7 "),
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
        maxLength={REQUEST_NOTE_MAX_LENGTH}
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

  // A row opened in place. It leads with what the request did, or who it
  // waits on and what answering does for this reader; then each shift on its
  // date tile with the absence it trades for, a manager's note, the answers,
  // and when it was asked.
  function renderDetails(req: ShiftRequest) {
    const isOwnRequest = isOwnShiftRequest(req, currentEmpId);
    const isTarget = currentEmpId === req.targetEmpId;
    const copy = describeShiftRequest(req, currentEmpId);
    const banner = describeShiftRequestBanner(req, {
      employeeId: currentEmpId,
      canApprove,
      impersonating: isImpersonating,
    });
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
    const requesterParty = describeParty(
      req,
      "requester",
      copy.requesterShiftLabel,
      requesterLabel,
    );
    const targetParty =
      req.type === "swap"
        ? describeParty(
            req,
            "target",
            copy.targetShiftLabel ?? req.targetName ?? "",
            targetLabel ?? req.targetShiftLabel ?? "",
          )
        : null;
    const absence = describeRequestAbsence(req);
    const managerNote = managerNoteOf(req.adminNote);
    const finished = FINISHED_STATUSES.has(req.status);

    return (
      // One centered column, so the banner, the shifts and the steps share a width.
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 12,
          width: "100%",
          maxWidth: REQUEST_DETAILS_WIDTH,
          margin: "0 auto",
        }}
      >
        {/* A finished request's row already says what happened and when. */}
        {finished ? null : <RequestBanner banner={banner} />}
        {requesterParty ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {renderShiftBlock(requesterParty, absence, req.status === "approved")}
            {targetParty ? (
              <>
                <SwapMark />
                {renderShiftBlock(targetParty, null, false)}
              </>
            ) : null}
          </div>
        ) : null}
        {managerNote ? (
          <RequestNoteBox
            heading={req.adminName ? `Note from ${req.adminName}` : "Manager note"}
            text={managerNote}
          />
        ) : null}
        {renderActions(req, isOwnRequest, isTarget, "details")}
        {finished ? (
          <RequestSteps
            {...describeFinishedShiftRequest(
              req,
              req.history?.length ? req.history : shiftRequestEventsFromRequest(req),
              currentEmpId,
              timeZone,
            )}
            approved={req.status === "approved"}
          />
        ) : (
          <span style={{ fontSize: "var(--dg-fs-footnote)", color: "var(--dg-color-text-muted)" }}>
            Asked {formatRequestMoment(req.createdAt, timeZone)}
          </span>
        )}
      </div>
    );
  }

  // A call-off, or a cover request, trades the asker's shift for an absence.
  function describeRequestAbsence(
    req: ShiftRequest,
  ): { label: string; covering: string | null } | null {
    const isCover = req.type === "pickup" && req.targetEmpId != null && req.parentRequestId == null;
    if (req.absenceTypeId == null || (req.type !== "calloff" && !isCover)) return null;
    const name = absenceTypeMap?.get(req.absenceTypeId)?.name?.trim();
    const covering = isCover
      ? req.targetEmpId === currentEmpId
        ? "you"
        : (req.targetName?.trim().split(/\s+/)[0] ?? null)
      : null;
    return { label: name ? `${name} absence` : "An absence", covering };
  }

  function renderShiftBlock(
    party: ShiftParty,
    absence: { label: string; covering: string | null } | null,
    struck: boolean,
  ) {
    return (
      <RequestShiftBlock
        label={party.name}
        shiftName={party.shiftLabel}
        struck={struck && absence != null}
        jobs={
          party.jobs.length > 0 ? (
            <span style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
              {party.jobs.map((job, index) => renderJobPill(job, index))}
            </span>
          ) : null
        }
        date={party.date}
        todayIso={todayIso}
        time={party.timeRange}
        focusArea={party.focusAreaName}
        absence={absence}
      />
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

    // Said to a screen reader in full, since every row has the same buttons.
    const whose = isOwnRequest
      ? "your"
      : `${req.requesterName}${req.requesterName.endsWith("s") ? "'" : "'s"}`;
    const actionLabel = (verb: string) => `${verb} ${whose} request for ${requestLabel}`;

    // Claim button: an open shift the viewer could work, and didn't call off.
    if (
      req.type === "pickup" &&
      req.status === "open" &&
      req.targetEmpId == null &&
      currentEmpId &&
      req.requesterEmpId !== currentEmpId &&
      (canClaimRequest?.(req) ?? true)
    ) {
      primaryActions.push(
        <Button
          key="claim"
          aria-label={`Claim ${requestLabel}`}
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
          aria-label={actionLabel("Accept")}
          data-tour="request-accept"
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
          aria-label={actionLabel("Decline")}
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

    // Back out: the viewer said yes, and a manager hasn't decided.
    const canBackOut = canBackOutOfShiftRequest(req, currentEmpId);
    if (canBackOut) {
      const copy = describeShiftRequestBackOut(req);
      actions.push(
        <Button
          key="back-out"
          aria-label={`Back out of ${whose} request for ${requestLabel}`}
          className="dg-btn dg-btn-secondary"
          disabled={hasRunningAction}
          onClick={() =>
            setPendingConfirmation({
              confirmLabel: "Back out",
              key: `back-out:${req.id}`,
              message: copy.message,
              onConfirm: () => onBackOut(req.id),
              title: copy.title,
              variant: "warning",
            })
          }
          style={{ fontSize: "var(--dg-fs-caption)", padding: "7px 14px" }}
        >
          Back out
        </Button>,
      );
    }

    // Approve / Decline: a request waiting for a manager. Nobody decides their
    // own, as in Needs you, and the open shift a call-off left is nobody's.
    // Declining what they said yes to is backing out, so only that is offered.
    if (canApprove && req.status === "pending_approval" && !isOwnRequest) {
      const note = resolveNotes[req.id]?.trim() || undefined;
      actions.push(renderNoteField(req));
      if (!canBackOut) {
        actions.push(
          <Button
            key="reject"
            aria-label={actionLabel("Decline")}
            className="dg-btn dg-btn-secondary"
            disabled={hasRunningAction}
            onClick={() =>
              setPendingConfirmation({
                confirmLabel: "Decline",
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
                title: requestTitle("Decline"),
                variant: "warning",
              })
            }
            style={{ fontSize: "var(--dg-fs-caption)", padding: "7px 14px" }}
          >
            Decline
          </Button>,
        );
      }
      primaryActions.push(
        <Button
          key="approve"
          aria-label={actionLabel("Approve")}
          data-tour="request-approve"
          className="dg-btn dg-btn-primary"
          disabled={hasRunningAction}
          onClick={async () => {
            const warning = await loadApprovalDraftWarning(orgId, req, currentEmpId);
            setPendingConfirmation({
              confirmLabel: "Approve",
              key: `approve:${req.id}`,
              message:
                note || hasApprovalWarning(warning) ? (
                  <>
                    {note ? (
                      <div>
                        Your note: <em>{note}</em>
                      </div>
                    ) : null}
                    <ApprovalDraftWarning warning={warning} />
                  </>
                ) : undefined,
              onConfirm: async () => {
                const done = await onResolve(req.id, true, note);
                if (done !== false) clearNote(req.id);
                return done;
              },
              title: requestTitle("Approve"),
              variant: hasApprovalWarning(warning) ? "warning" : "info",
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
          key={managerCancel ? "withdraw" : "cancel"}
          aria-label={
            managerCancel
              ? `Cancel request from ${req.requesterName} for ${requestLabel}`
              : actionLabel("Cancel")
          }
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

  const hasActiveRequests = REQUEST_SECTION_ORDER.some((key) => sections[key].length > 0);
  const overviewGroups: ActiveRequestGroup[] = REQUEST_SECTION_ORDER.flatMap((key) => {
    const all = sections[key];
    if (all.length === 0) return [];
    // A section that fits is all there: nothing to count and nothing to open.
    const hasMore = all.length > previewOf(key);
    const group: ActiveRequestGroup = {
      key,
      title: REQUEST_SECTION_TITLES[key],
      section: key,
      count: hasMore ? all.length : null,
      requests: all.slice(0, previewOf(key)),
      action: hasMore
        ? {
            label: "See all",
            ariaLabel: `See all ${REQUEST_SECTION_TITLES[key].toLowerCase()}`,
            onClick: () => openSection(key),
          }
        : undefined,
    };
    return [group];
  });
  const { waiting, past } = requestSearch;
  const resultGroups: ActiveRequestGroup[] = [
    {
      key: "waiting",
      title: "Waiting",
      count: waiting.count,
      requests: waiting.requests,
      action: waiting.hasMore
        ? { label: "See all", ariaLabel: "See all waiting", onClick: waiting.showAll }
        : undefined,
    },
    {
      key: "past",
      title: "Past",
      count: past.count,
      requests: past.requests,
      action: past.hasMore
        ? { label: "Show more", ariaLabel: "Show more past requests", onClick: past.showMore }
        : undefined,
    },
  ].filter((group) => group.requests.length > 0);
  const sectionShownRequests = sectionMatches.slice(0, sectionShown);
  const sectionPeriods: ActiveRequestGroup[] = groupWaitingByPeriod(
    sectionShownRequests,
    sectionMatches,
    todayIso,
  ).map(({ key, title, count, items }) => ({
    key,
    title,
    section: section ?? undefined,
    count,
    requests: items,
    isPeriod: true,
  }));
  const renderRowActions = (req: ShiftRequest) =>
    renderActions(
      req,
      isOwnShiftRequest(req, currentEmpId),
      currentEmpId === req.targetEmpId,
      "row",
    );
  const toggleRequest = (id: string) => setOpenRequestId((current) => (current === id ? null : id));
  const renderResultActions = (req: ShiftRequest) =>
    sectionOf.has(req.id) ? renderRowActions(req) : renderRequestPill(req);
  const changeSearch = (next: string) => {
    requestSearch.setSearch(next);
    setOpenRequestId(null);
    panelBodyRef.current?.scrollTo?.({ top: 0 });
  };
  const showSkeleton = loading && !hasActiveRequests;

  return createPortal(
    <>
      <ProgressBar loading={loading} />
      {pendingConfirmation && (
        <ConfirmDialog
          confirmLabel={pendingConfirmation.confirmLabel}
          confirmTourTarget="request-confirm"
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

        {offersSearch || isSearching ? (
          <div className="shrink-0 bg-[var(--dg-color-surface)] px-5 pb-2">
            <RequestSearchField
              value={requestSearch.search}
              onChange={changeSearch}
              suggestions={suggestions}
              staff={staffOptions}
            />
          </div>
        ) : null}
        {isSearching ? null : (
          <div className="shrink-0 bg-[var(--dg-color-surface)] px-5">
            <UnderlineTabs<Tab>
              compact
              aria-label="Shift request lists"
              idPrefix="shift-requests"
              items={tabs}
              value={activeTab}
              onChange={(next) => {
                setActiveTab(next);
                showAllHistory();
                panelBodyRef.current?.scrollTo?.({ top: 0 });
                if (next === "requests") openSection(null);
              }}
            />
          </div>
        )}

        {/* Scrollable content */}
        <div
          {...(isSearching ? {} : underlineTabPanelProps("shift-requests", activeTab))}
          ref={panelBodyRef}
          style={{
            flex: 1,
            minHeight: 0,
            overflowY: "auto",
            padding: isMobile ? "16px" : "20px 24px",
            // Pinned headings reach over the padding, so no row shows above one.
            [REQUEST_LIST_INSET as string]: isMobile ? "16px" : "20px",
          }}
        >
          {error && (isSearching || activeTab === "requests") ? (
            <RequestsLoadError
              className="mb-3"
              hasRequests={hasActiveRequests}
              onRetry={() => onRetry?.()}
            />
          ) : null}
          {isSearching ? (
            <>
              <p role="status" className="sr-only">
                {requestSearch.isSettled
                  ? `${requestCountLabel(waiting.count + past.count)} found`
                  : ""}
              </p>
              {resultGroups.length > 0 ? (
                <RequestActiveList
                  groups={resultGroups}
                  openId={openRequestId}
                  focusId={null}
                  onToggle={toggleRequest}
                  describeRow={describeRow}
                  requesterOf={requesterOf}
                  viewerEmpId={currentEmpId}
                  renderRowActions={renderResultActions}
                  renderDetails={renderDetails}
                  compact={isMobile}
                />
              ) : null}
              {past.failed ? (
                <EmptyState
                  size="compact"
                  title="Past requests couldn't be searched"
                  action={
                    <Button type="button" className="dg-btn dg-btn-secondary" onClick={past.retry}>
                      Try again
                    </Button>
                  }
                />
              ) : requestSearch.nothingFound && error ? null : requestSearch.nothingFound ? (
                <EmptyState
                  size="compact"
                  title={`No requests match \u201c${requestSearch.typed}\u201d`}
                  description={
                    requestSearch.meant ? undefined : "Try a name, a date like Dec 24, or a shift."
                  }
                  action={
                    requestSearch.meant ? (
                      <Button
                        type="button"
                        className="dg-btn dg-btn-secondary"
                        onClick={() => changeSearch(requestSearch.meant ?? "")}
                      >
                        Did you mean {requestSearch.meant}?
                      </Button>
                    ) : undefined
                  }
                />
              ) : resultGroups.length === 0 ? (
                <CardGridSkeleton cards={3} singleColumn label="Searching requests" />
              ) : null}
            </>
          ) : activeTab === "history" ? (
            <>
              {historyRequestId ? (
                <Button
                  type="button"
                  className="dg-btn dg-btn-ghost"
                  onClick={showAllHistory}
                  style={{ gap: 4, marginBottom: 12, padding: "4px 8px 4px 2px" }}
                >
                  <ChevronLeft size={16} aria-hidden="true" />
                  All past requests
                </Button>
              ) : (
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
                            countLabel: count === undefined ? undefined : requestCountLabel(count),
                          };
                        })}
                        value={historyOutcome}
                        onChange={(next) => {
                          setHistoryOutcome(next);
                          setOpenHistoryId(null);
                        }}
                      />
                    </div>
                    <CustomSelect
                      ariaLabel="Sort"
                      fontSize="var(--dg-fs-caption)"
                      onChange={(next) => {
                        setHistorySort(next);
                        setOpenHistoryId(null);
                      }}
                      options={[
                        { value: "newest", label: "Newest decision first" },
                        { value: "oldest", label: "Oldest decision first" },
                      ]}
                      value={historySort}
                    />
                  </div>
                </div>
              )}
              {historyRequests.length === 0 ? (
                historyQuery.isPending ? (
                  <CardGridSkeleton cards={3} singleColumn label="Loading requests" />
                ) : historyQuery.isError ? (
                  <EmptyState
                    size="compact"
                    title="Past requests couldn't be loaded"
                    action={
                      <Button
                        type="button"
                        className="dg-btn dg-btn-secondary"
                        onClick={() => historyQuery.refetch()}
                      >
                        Try again
                      </Button>
                    }
                  />
                ) : historyRequestId ? (
                  <EmptyState size="compact" title="We couldn't find this request" />
                ) : isHistoryNarrowed ? (
                  <EmptyState
                    size="compact"
                    title="No past requests match"
                    action={
                      historyFilterCount > 0 ? (
                        <ClearFiltersButton
                          activeFilterCount={historyFilterCount}
                          onClear={clearHistoryFilters}
                        />
                      ) : undefined
                    }
                  />
                ) : (
                  <EmptyState
                    size="compact"
                    title="No past requests yet"
                    description="Requests move here once they're approved, declined, canceled or expired."
                  />
                )
              ) : (
                <RequestHistoryLedger
                  periods={historyPeriods}
                  openId={openHistoryId}
                  onToggle={(id) => setOpenHistoryId((current) => (current === id ? null : id))}
                  describeRow={describeHistoryRow}
                  renderPill={renderRequestPill}
                  renderFace={(req) => (
                    <RequestFace
                      person={
                        staffById.get(req.requesterEmpId) ?? {
                          id: req.requesterEmpId,
                          name: req.requesterName,
                        }
                      }
                      mark={describeShiftRequestMark(req)}
                      size={isMobile ? 28 : 32}
                    />
                  )}
                  renderDetails={renderDetails}
                  shownCount={historyRequests.length}
                  timeZone={timeZone}
                  total={historyCounts ? historyCounts[historyOutcome] : null}
                  hasMore={historyQuery.hasNextPage}
                  loadingMore={historyQuery.isFetchingNextPage}
                  loadMoreFailed={historyQuery.isFetchNextPageError}
                  onLoadMore={() => void historyQuery.fetchNextPage()}
                  loadMoreLabel={historySort === "oldest" ? "Show newer" : "Show older"}
                  compact={isMobile}
                />
              )}
            </>
          ) : section ? (
            <>
              <div style={{ display: "flex", flexDirection: "column", gap: 12, marginBottom: 12 }}>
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
                  {sectionRequests.length > 0 ? (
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
                  ) : null}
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
                        countLabel: requestCountLabel(count),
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
              {showSkeleton ? (
                <CardGridSkeleton cards={3} singleColumn label="Loading requests" />
              ) : sectionMatches.length === 0 ? (
                error && sectionRequests.length === 0 ? null : (
                  <EmptyState
                    size="compact"
                    title={
                      sectionFilterCount > 0 ? "No requests match" : SECTION_EMPTY_TITLES[section]
                    }
                    action={
                      sectionFilterCount > 0 ? (
                        <ClearFiltersButton
                          activeFilterCount={sectionFilterCount}
                          onClear={clearSectionFilters}
                        />
                      ) : undefined
                    }
                  />
                )
              ) : (
                <>
                  <RequestActiveList
                    groups={sectionPeriods}
                    openId={openRequestId}
                    focusId={focusRequestId}
                    onToggle={toggleRequest}
                    describeRow={describeRow}
                    requesterOf={requesterOf}
                    viewerEmpId={currentEmpId}
                    renderRowActions={renderRowActions}
                    renderDetails={renderDetails}
                    compact={isMobile}
                  />
                  {sectionMatches.length > REQUEST_PAGE_SIZE ? (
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
                  ) : null}
                </>
              )}
            </>
          ) : showSkeleton ? (
            <CardGridSkeleton cards={3} singleColumn label="Loading requests" />
          ) : overviewGroups.length === 0 ? (
            error ? null : (
              <EmptyState
                size="compact"
                title="No active requests"
                description={
                  currentEmpId
                    ? "Open one of your shifts on the schedule to offer, swap or call it off."
                    : undefined
                }
              />
            )
          ) : (
            <RequestActiveList
              groups={overviewGroups}
              openId={openRequestId}
              focusId={focusRequestId}
              onToggle={toggleRequest}
              describeRow={describeRow}
              requesterOf={requesterOf}
              viewerEmpId={currentEmpId}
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
