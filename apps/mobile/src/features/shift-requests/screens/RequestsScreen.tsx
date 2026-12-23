import { resolveJobChipTone } from "@dubgrid/design-tokens";
import { useFoldEntering } from "../../../shared/layout/FoldFade";
import {
  announceShiftRequestSent,
  sentRequestFromAction,
} from "../../notifications/lib/request-sent-signal";
import {
  buildRequestSearchSuggestions,
  compareBySoonestShift,
  DEFAULT_ORGANIZATION_LABELS,
  describeAwaitingRecipient,
  describeShiftRequest,
  describeShiftRequestBanner,
  describeShiftRequestMark,
  describeShiftRequestNoteRecipients,
  describeShiftRequestPill,
  isAwaitingRecipient,
  isRequestNeedingYou,
  formatShiftRequestNote,
  groupPastByPeriod,
  hasManyRequests,
  managerNoteOf,
  parseRequestSearch,
  pluralLabelNoun,
  REQUEST_PAGE_SIZE,
  REQUEST_SECTION_TITLES,
  searchRequests,
  shiftRequestViewerName,
  soonestShiftDate,
  soonestShiftStart,
  suggestRequestSearch,
  type RequestFilters,
  type RequestSectionKey,
} from "@dubgrid/domain";
import {
  Fragment,
  isValidElement,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Stack, router, useIsFocused, useLocalSearchParams } from "expo-router";
import {
  createDetailStackOptions,
  createSplitTopLevelStackOptions,
} from "../../../shared/navigation/top-level-stack";
import { Keyboard, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { shouldPushPickOnClose } from "../../../shared/layout/fold-rule";
import { SplitView, useSplitLayout } from "../../../shared/layout/SplitView";
import { PaneTitle } from "../../../shared/layout/PaneTitle";
import { RequestDetail, ShiftRoster, shiftRosterKey } from "../components/RequestDetail";
import { PressableRow } from "../../../shared/components/PressableRow";
import { Text } from "../../../shared/components/Text";
import { useInfiniteQuery, useMutation, useQuery } from "@tanstack/react-query";
import type {
  MobileOpenShift,
  MobileScheduleEntrySegment,
  MobileShiftRequest,
  MobileShiftRequestHistoryCursor,
  ResolvedSchedulePresentation,
  ScheduleCellState,
} from "@dubgrid/contracts";
import {
  BottomSheetModal,
  SheetActions,
  SheetHeader,
} from "../../../shared/components/BottomSheetModal";
import { Button } from "../../../shared/components/Button";
import { ConfirmationModal } from "../../../shared/components/ConfirmationModal";
import { SectionNotice } from "../../people/components/SectionNotice";
import { WorkLimitBox } from "../components/WorkLimitBox";
import { ProfileTextInput } from "../../profile/components/ProfilePrimitives";
import { EmptyStateCard } from "../../../shared/components/EmptyStateCard";
import { Screen } from "../../../shared/components/Screen";
import { StatusBanner } from "../../../shared/components/StatusBanner";
import { useModalHandoff } from "../../../shared/hooks/useModalHandoff";
import { useManualRefresh } from "../../../shared/hooks/useManualRefresh";
import { useRealtimeNow } from "../../../shared/hooks/useRealtimeNow";
import { useUnsavedChangesGuard } from "../../../shared/hooks/useUnsavedChangesGuard";
import {
  getMySchedule,
  getShiftRequestHistory,
  getShiftRequests,
  updateShiftRequest,
} from "../../../shared/lib/api";
import { pushClientFriendlyErrorToast } from "../../../shared/lib/errors";
import {
  keepPreviousDataForMobileIdentity,
  mobileQueryKeys,
} from "../../../shared/lib/mobile-query-keys";
import { CardRowListSkeleton } from "../../../shared/components/skeleton";
import { useMobileContentState } from "../../../shared/hooks/useMobileContentState";
import {
  optimisticPatch,
  useOptimisticMutation,
} from "../../../shared/hooks/useOptimisticMutation";
import { useToast } from "../../../shared/providers/ToastProvider";
import {
  mobileDarkenTone,
  mobileRadii,
  mobileSpacing,
  mobileText,
  type MobileColors,
} from "../../../shared/theme/tokens";
import { useIsDarkMode, useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import { useAccessToken } from "../../auth/hooks/useAccessToken";
import { useBootstrap } from "../../auth/hooks/useBootstrap";
import { isOnSchedule } from "../../auth/hooks/employmentStatus";
import {
  type MobileRequestActionFeedback,
  getMobileRequestActionFeedback,
  getMobileRequestActionKey,
  getMobileRequestActionSuccessToast,
} from "../lib/request-action-feedback";
import { getMineEmptyState } from "../lib/mine-empty-state";
import { REQUEST_SEARCH_PLACEHOLDER } from "../lib/request-search-placeholder";
import {
  formatRequestRowWhen,
  getPresentationFocusAreaName,
  getPresentationShiftLabel,
  getPresentationTimeRange,
  requestAnsweredAt,
} from "../lib/request-shift-label";
import { SplitShiftSegmentList } from "../../schedule/components/SplitShift";
import {
  getOpenShiftFocusAreaName,
  getOpenShiftTimeRange,
} from "../../schedule/lib/openShiftPresentation";
import {
  addDaysToIsoDate,
  buildAvailableOpenShiftFeed,
  formatScheduleDayLabel,
  formatScheduleTimeValue,
  formatScheduleTimeRange,
  getIsoDateInTimeZone,
  getSplitShiftSegmentsFromPresentation,
  hasShiftRequestStarted,
} from "../../schedule/lib/schedule";
import { RequestCardActions, type RequestCardAction } from "../components/RequestCardActions";
import { OpenShiftListRow, RequestListRow } from "../components/RequestListRow";
import { RequestSearchEmpty, RequestSearchStart } from "../components/RequestSearchPage";
import { isPastRequest, PastRequestReceipt, RequestSheet } from "../components/RequestSheet";
import { RequestTiles } from "../components/RequestTiles";
import { RequestStatusBanner, requestToneFill } from "../components/RequestStatusBanner";
import { RequestTicket, RequestWho, lowerFirst } from "../components/RequestTicket";
import {
  RequestListActionRow,
  PAST_REQUESTS_PILL_CLEARANCE,
  PastRequestsPill,
  RequestPeriodSection,
  RequestListSection,
} from "../components/RequestListSection";
import { createStyles } from "./requestsScreenStyles";
import { RequestFilterSheet } from "../components/RequestFilterSheet";
import { buildSeeAllView, countActiveFilters, toSeeAllRow } from "../lib/see-all";
import { ScreenSearch, type SearchFieldHandle } from "../../../shared/components/ScreenSearch";
import { SegmentedSwitch } from "../../../shared/components/SegmentedSwitch";
import { PaneSearch } from "../../../shared/layout/PaneSearch";
import { HeaderFilterAction } from "../../../shared/navigation/HeaderFilterAction";
import { AppIcon } from "../../../shared/components/AppIcon";

const ACTIVE_REQUEST_STATUSES = new Set(["open", "pending_approval"]);
const HISTORY_PAGE_SIZE = 25;
/** How long typing rests before past requests are searched on the server. */
const HISTORY_SEARCH_DELAY_MS = 250;

type ShiftRequestsResponse = Awaited<ReturnType<typeof getShiftRequests>>;

/**
 * The status an action lands on, for the actions whose outcome the client can
 * state with certainty.
 *
 * `claim`, `respond` and `volunteer_open_shift` cascade into schedule cells,
 * coverage and open-shift availability that only the server resolves, so they
 * return null and wait rather than guessing. Being confidently wrong about
 * who is working is worse than being slow about it.
 */

function getOptimisticRequestStatus(body: RequestActionBody): MobileShiftRequest["status"] | null {
  if (body.action === "resolve") {
    return body.approved ? "approved" : "rejected";
  }

  if (body.action === "cancel") {
    return "cancelled";
  }

  return null;
}

/**
 * What a Requests page shows. The overview is one page of sections, most
 * urgent first (owner, 2026-12-06); each section's See all, and Past
 * requests, is a page of its own.
 */
export type RequestsView = "overview" | RequestSectionKey | "history";

const VIEW_TITLES: Record<RequestsView, string> = {
  overview: "Requests",
  ...REQUEST_SECTION_TITLES,
  history: "Past requests",
};

const SECTION_ROUTES: Record<RequestSectionKey, string> = {
  "needs-you": "/(tabs)/requests/needs-you",
  yours: "/(tabs)/requests/yours",
  "open-shifts": "/(tabs)/requests/open-shifts",
  team: "/(tabs)/requests/team",
};

/** Once there are many: the tiles' order, and whose soonest few lead the page. */
const TILE_ORDER: readonly RequestSectionKey[] = ["needs-you", "open-shifts", "yours", "team"];
const SOONEST_TITLES: Record<RequestSectionKey, string> = {
  "needs-you": "Soonest, waiting on you",
  "open-shifts": "Soonest open shifts",
  yours: "Your soonest requests",
  team: "Soonest team requests",
};
const SOONEST_ROWS = 3;

const isSectionView = (view: RequestsView): view is RequestSectionKey =>
  view !== "overview" && view !== "history";

type PastOutcome = "all" | "approved" | "not_approved";

/** How much of a search's Waiting and Past shows at first, and what Past adds. */
const WAITING_RESULTS = 8;
const PAST_RESULTS = 5;
const PAST_RESULTS_STEP = 10;
type RequestActionBody =
  | { action: "cancel"; empId: string; note?: string }
  | { action: "claim"; claimerEmpId: string }
  | { action: "respond"; empId: string; accept: boolean }
  | { action: "resolve"; approved: boolean; note?: string }
  | {
      action: "volunteer_open_shift";
      empId: string;
      shiftDate: string;
      focusAreaId: number;
      state: MobileOpenShift["state"];
    };
type PendingRequestAction = {
  key: string;
} | null;
type RequestActionConfirmation = {
  requestId: string;
  body: RequestActionBody;
  feedback: MobileRequestActionFeedback;
  /** A decision with an optional note to both people: a sheet, not a confirmation. */
  takesNote: boolean;
  requestType: MobileShiftRequest["type"] | null;
} | null;

type ShiftPillColors = {
  backgroundColor: string;
  borderColor: string;
  textColor: string;
};
type JobColorSource = {
  jobColor?: string | null;
  jobBorderColor?: string | null;
  jobTextColor?: string | null;
  isMentored?: boolean | null;
};
type JobChipKind = "job" | "general";
type JobChip = ShiftPillColors & {
  kind: JobChipKind;
  label: string;
  eyebrowLabel?: string | null;
  isMentored?: boolean;
};

function hasMentoredSegments(
  segments: ReadonlyArray<{ isMentored?: boolean | null }> | null | undefined,
): boolean {
  return segments?.some((segment) => segment.isMentored === true) ?? false;
}

function MentoredPill() {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);
  return (
    <View accessibilityLabel="Mentored assignment" style={styles.mentoredPill}>
      <Text fit="compact" style={styles.mentoredPillText}>
        Mentored
      </Text>
    </View>
  );
}

function readOptionalColor(value: string | null | undefined): string | null {
  if (typeof value !== "string") {
    return value ?? null;
  }

  const trimmedValue = value.trim();
  if (trimmedValue.length === 0) {
    return null;
  }

  return trimmedValue.toLowerCase() === "transparent" ? null : trimmedValue;
}

function getOpenShiftLabel(openShift: MobileOpenShift): string {
  return getPresentationShiftLabel(openShift.presentation);
}

function buildJobChip(
  mobileColors: MobileColors,
  isDark: boolean,
  label: string | null | undefined,
  colorSource?: JobColorSource | null,
): JobChip | null {
  const trimmedLabel = label?.trim() ?? "";
  const jobColor = readOptionalColor(colorSource?.jobColor);
  const jobBorderColor = readOptionalColor(colorSource?.jobBorderColor);
  const jobTextColor = readOptionalColor(colorSource?.jobTextColor);

  if (!trimmedLabel) {
    return null;
  }

  if (jobColor || jobBorderColor || jobTextColor) {
    return {
      kind: "job",
      label: trimmedLabel,
      ...mobileDarkenTone(
        {
          backgroundColor: jobColor ?? mobileColors.surfaceSecondary,
          borderColor: jobBorderColor ?? mobileColors.border,
          textColor: jobTextColor ?? mobileColors.textMuted,
        },
        isDark,
      ),
      isMentored: colorSource?.isMentored === true,
    };
  }

  const tone = resolveJobChipTone(trimmedLabel, isDark, mobileColors);

  return {
    kind: "job",
    label: trimmedLabel,
    isMentored: colorSource?.isMentored === true,
    ...tone,
  };
}

function isGeneralShiftSegment(segment: { shiftId?: number | null } | null | undefined): boolean {
  return (
    segment != null &&
    Object.prototype.hasOwnProperty.call(segment, "shiftId") &&
    segment.shiftId === null
  );
}

function getOpenShiftJobChip(
  mobileColors: MobileColors,
  isDark: boolean,
  openShift: MobileOpenShift,
): JobChip | null {
  const primarySegment = openShift.presentation.segments[0] ?? null;

  if (isGeneralShiftSegment(primarySegment)) {
    return null;
  }

  const segment = openShift.presentation.segments.find((item) => item.jobName) ?? null;

  return buildJobChip(mobileColors, isDark, segment?.jobName ?? null, segment);
}

function getSegmentJobChip(
  mobileColors: MobileColors,
  isDark: boolean,
  segment: MobileScheduleEntrySegment,
): JobChip | null {
  if (isGeneralShiftSegment(segment)) {
    return null;
  }

  return buildJobChip(mobileColors, isDark, segment.jobName ?? null, segment);
}

type ChipTone = {
  backgroundColor: string;
  borderColor: string;
  textColor: string;
};

// The one pill a card carries: a kind while open, in the tone Home's approval
// queue gives that kind (an open shift shares the brand tone), and a status
// tone once the request is waiting or decided. No red: a rejection is history.
function createChipTones(
  mobileColors: MobileColors,
): Record<MobileShiftRequest["type"] | "openShift" | "pending" | "approved" | "closed", ChipTone> {
  const brand = {
    backgroundColor: mobileColors.brandSoft,
    borderColor: mobileColors.brandBorder,
    textColor: mobileColors.brand,
  };
  const success = {
    backgroundColor: mobileColors.successSoft,
    borderColor: mobileColors.successBorder,
    textColor: mobileColors.successText,
  };
  const warning = {
    backgroundColor: mobileColors.warningSoft,
    borderColor: mobileColors.warningBorder,
    textColor: mobileColors.warningText,
  };

  return {
    openShift: brand,
    pickup: brand,
    swap: success,
    calloff: warning,
    pending: warning,
    approved: success,
    closed: {
      backgroundColor: mobileColors.surfaceSecondary,
      borderColor: mobileColors.border,
      textColor: mobileColors.textSecondary,
    },
  };
}

/**
 * The Requests tab, or with `page` one request as its own page: the closed
 * phone opens a request there, the same page the open iPhone Duo shows beside
 * its list, answers included.
 */
export default function RequestsScreen({
  page = false,
  view: viewProp,
}: {
  page?: boolean;
  view?: RequestsView;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);
  const params = useLocalSearchParams<{
    id?: string | string[];
    requestId?: string | string[];
    /** The search a past request was opened from, so its page finds it. */
    search?: string | string[];
    tab?: string | string[];
  }>();
  const accessToken = useAccessToken();
  const bootstrapQuery = useBootstrap(accessToken);
  const { pushToast } = useToast();
  const now = useRealtimeNow();
  const [pendingAction, setPendingAction] = useState<PendingRequestAction>(null);
  const [requestActionConfirmation, setRequestActionConfirmation] =
    useState<RequestActionConfirmation>(null);
  // An approver may leave a note with either decision; it lives in the
  // confirmation and travels with the body when the decision is confirmed.
  const [resolveNote, setResolveNote] = useState("");
  const linkedEmployeeId = bootstrapQuery.data?.linkedEmployee?.id ?? null;
  const timeZone = bootstrapQuery.data?.currentOrg.timezone;
  const openShiftVisibility = bootstrapQuery.data?.currentOrg.openShiftVisibility;
  const todayDate = useMemo(() => getIsoDateInTimeZone(now, timeZone), [now, timeZone]);
  const requestRange = useMemo(
    () => ({
      startDate: todayDate,
      endDate: addDaysToIsoDate(todayDate, 13),
    }),
    [todayDate],
  );
  const canApprove = Boolean(bootstrapQuery.data?.permissions.canApproveShiftRequests);
  const canEditShifts = Boolean(bootstrapQuery.data?.permissions.canEditShifts);
  const canManageEmployees = Boolean(bootstrapQuery.data?.permissions.canManageEmployees);
  const canViewAllRequests = canApprove || canEditShifts || canManageEmployees;
  const canViewScheduleTab = Boolean(bootstrapQuery.data?.permissions.canViewSchedule);
  const hasOwnShifts = isOnSchedule(bootstrapQuery.data?.linkedEmployee?.focusAreaIds ?? []);
  const requestsQueryKey = useMemo(
    () => mobileQueryKeys.shiftRequests(accessToken, requestRange),
    [accessToken, requestRange.startDate, requestRange.endDate],
  );
  const requestsQuery = useQuery({
    queryKey: requestsQueryKey,
    queryFn: ({ signal }) => getShiftRequests(accessToken!, requestRange, signal),
    enabled: Boolean(accessToken),
    // Keyed by the visible range: hold the previous page rather than flashing a
    // skeleton when the user changes it.
    placeholderData: (previousData, previousQuery) =>
      keepPreviousDataForMobileIdentity(accessToken, previousData, previousQuery),
  });
  const historyQueryKey = useMemo(
    () => mobileQueryKeys.shiftRequestHistory(accessToken, HISTORY_PAGE_SIZE),
    [accessToken],
  );
  const historyQuery = useInfiniteQuery({
    queryKey: historyQueryKey,
    enabled: Boolean(accessToken),
    initialPageParam: null as MobileShiftRequestHistoryCursor | null,
    queryFn: ({ pageParam, signal }) =>
      getShiftRequestHistory(
        accessToken!,
        {
          limit: HISTORY_PAGE_SIZE,
          cursorCreatedAt: pageParam?.createdAt,
          cursorId: pageParam?.id,
        },
        signal,
      ),
    getNextPageParam: (lastPage) => lastPage.nextCursor,
  });
  const routeTab = useMemo(() => {
    const rawTab = Array.isArray(params.tab) ? params.tab[0] : params.tab;

    if (
      rawTab === "available" ||
      rawTab === "all" ||
      rawTab === "mine" ||
      rawTab === "approval" ||
      rawTab === "history"
    ) {
      return rawTab;
    }

    return null;
  }, [params.tab]);
  const highlightedRequestId = useMemo(() => {
    const rawRequestId = Array.isArray(params.requestId) ? params.requestId[0] : params.requestId;

    return rawRequestId ?? null;
  }, [params.requestId]);
  // An old link that names a tab still lands on what replaced it.
  const view: RequestsView =
    viewProp ??
    (routeTab === "available"
      ? "open-shifts"
      : routeTab === "history"
        ? "history"
        : routeTab === "all"
          ? "team"
          : routeTab === "approval"
            ? "needs-you"
            : routeTab === "mine"
              ? "yours"
              : "overview");
  // Active requests are searched on the phone as you type; past ones load 25
  // at a time, so the server searches them once typing rests.
  const [searchText, setSearchText] = useState("");
  const [restedSearch, setRestedSearch] = useState("");
  const typedSearch = searchText.trim();
  const isSearching = typedSearch !== "";
  const searchTerms = useMemo(
    () => parseRequestSearch(typedSearch, todayDate),
    [typedSearch, todayDate],
  );
  // In use but still empty, the search offers what would find something.
  const [searchOpen, setSearchOpen] = useState(false);
  const [pastOutcome, setPastOutcome] = useState<PastOutcome>("all");
  const searchField = useRef<SearchFieldHandle>(null);
  const fillSearch = useCallback((search: string) => searchField.current?.fill(search), []);
  const [allWaitingShown, setAllWaitingShown] = useState(false);
  const [pastShown, setPastShown] = useState(PAST_RESULTS);
  useEffect(() => {
    if (!typedSearch) {
      setRestedSearch("");
      return;
    }
    const timer = setTimeout(() => setRestedSearch(typedSearch), HISTORY_SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [typedSearch]);
  const routeSearch = (Array.isArray(params.search) ? params.search[0] : params.search) ?? "";
  const historySearch = page ? routeSearch : isSectionView(view) ? "" : restedSearch;
  // Past requests' outcome switch filters only its own page.
  const historyOutcome = view === "history" && pastOutcome !== "all" ? pastOutcome : null;
  const plainHistoryKey = mobileQueryKeys.shiftRequestHistory(accessToken, HISTORY_PAGE_SIZE);
  const historySearchQuery = useInfiniteQuery({
    queryKey: mobileQueryKeys.shiftRequestHistory(
      accessToken,
      HISTORY_PAGE_SIZE,
      historySearch,
      historyOutcome,
    ),
    enabled: Boolean(accessToken) && (historySearch !== "" || historyOutcome != null),
    initialPageParam: null as MobileShiftRequestHistoryCursor | null,
    queryFn: ({ pageParam, signal }) =>
      getShiftRequestHistory(
        accessToken!,
        {
          limit: HISTORY_PAGE_SIZE,
          cursorCreatedAt: pageParam?.createdAt,
          cursorId: pageParam?.id,
          ...(historySearch ? { search: historySearch } : {}),
          ...(historyOutcome ? { outcome: historyOutcome } : {}),
        },
        signal,
      ),
    getNextPageParam: (lastPage) => lastPage.nextCursor,
    // The last search's matches hold while the next loads, but never the whole
    // list, which with nothing typed is what this key reads.
    placeholderData: (previousData, previousQuery) =>
      previousQuery && previousQuery.queryKey.length > plainHistoryKey.length
        ? keepPreviousDataForMobileIdentity(accessToken, previousData, previousQuery)
        : undefined,
  });
  const shownHistoryQuery = historySearch || historyOutcome ? historySearchQuery : historyQuery;
  // The outcome switch shows only when it would split the list, or is already set.
  const pastCounts = shownHistoryQuery.data?.pages[0]?.counts ?? null;
  const showsOutcomeSwitch =
    view === "history" &&
    (pastOutcome !== "all" ||
      (pastCounts != null && pastCounts.approved > 0 && pastCounts.approved < pastCounts.all));
  // Named rather than inline so the content-state gate below can ask the same
  // question: a query that is never enabled is also never "resolved".
  const canLoadAvailabilitySchedule =
    Boolean(accessToken) && Boolean(linkedEmployeeId) && !canViewAllRequests;
  const availabilityScheduleQuery = useQuery({
    queryKey: mobileQueryKeys.mySchedule(accessToken, requestRange),
    queryFn: ({ signal }) => getMySchedule(accessToken!, requestRange, signal),
    enabled: canLoadAvailabilitySchedule,
    // Keyed by today's range too: a new day keeps the requests on screen.
    placeholderData: (previousData, previousQuery) =>
      keepPreviousDataForMobileIdentity(accessToken, previousData, previousQuery),
  });
  const refreshRequests = useCallback(() => {
    const refreshes: Array<Promise<unknown>> = [requestsQuery.refetch(), historyQuery.refetch()];

    if (historySearch) refreshes.push(historySearchQuery.refetch());

    if (linkedEmployeeId && !canViewAllRequests) {
      refreshes.push(availabilityScheduleQuery.refetch());
    }

    return Promise.all(refreshes);
  }, [
    availabilityScheduleQuery,
    canViewAllRequests,
    historyQuery,
    historySearch,
    historySearchQuery,
    linkedEmployeeId,
    requestsQuery,
  ]);
  const manualRefresh = useManualRefresh(refreshRequests);
  const requestActionMutation = useOptimisticMutation({
    mutationFn: async (input: {
      requestId: string;
      body: RequestActionBody;
      requestType: MobileShiftRequest["type"] | null;
    }) => updateShiftRequest(accessToken!, input.requestId, input.body),
    patches: (input) => {
      const status = getOptimisticRequestStatus(input.body);

      if (!status) {
        return [];
      }

      return [
        optimisticPatch<ShiftRequestsResponse, typeof input>(requestsQueryKey, (previous) =>
          previous
            ? {
                ...previous,
                requests: previous.requests.map((request) =>
                  request.id === input.requestId ? { ...request, status } : request,
                ),
              }
            : previous,
        ),
      ];
    },
    successToast: (data, variables) => ({
      tone: "success",
      ...getMobileRequestActionSuccessToast(variables.body, data, variables.requestType),
    }),
    errorToast: {
      title: "Couldn't update request",
      fallbackMessage: "We couldn't update that shift request.",
    },
    announceOnSuccess: (data, variables) =>
      getMobileRequestActionSuccessToast(variables.body, data, variables.requestType).title ?? null,
    onSuccess: async (data, variables) => {
      const sent = sentRequestFromAction(
        variables.body,
        data,
        requestsQuery.data?.requests.find((request) => request.id === variables.requestId)
          ?.requesterShiftDate,
      );
      if (sent) announceShiftRequestSent(sent);
      // The user's own availability view is derived from schedule cells the
      // server rewrites on approval, so it has to come from the server.
      if (linkedEmployeeId && !canViewAllRequests) {
        await availabilityScheduleQuery.refetch();
      }
    },
    // Claim, respond and volunteer patch nothing optimistically, so the
    // requests query itself must be refetched or the card keeps its live
    // Claim button after a success toast.
    invalidateKeys: [
      requestsQueryKey,
      historyQueryKey,
      mobileQueryKeys.mySchedule(accessToken, requestRange),
    ],
  });
  const runRequestAction = useCallback(
    (requestId: string, body: RequestActionBody) => {
      if (requestActionMutation.isPending || pendingAction) {
        return;
      }

      const request = requestsQuery.data?.requests.find((candidate) => candidate.id === requestId);
      const feedback = getMobileRequestActionFeedback({
        requestId,
        body,
        request,
        viewerCanApprove: canApprove,
        viewerEmpId: linkedEmployeeId,
      });
      // A manager withdrawing over the recipient's head gets the note field
      // too; the requester's own cancel stays a plain confirmation.
      const takesNote =
        body.action === "resolve" ||
        (body.action === "cancel" &&
          request != null &&
          isAwaitingRecipient(request) &&
          request.requesterEmpId !== linkedEmployeeId);
      setResolveNote("");
      setRequestActionConfirmation({
        requestId,
        body,
        feedback,
        takesNote,
        requestType: request?.type ?? null,
      });
    },
    [
      canApprove,
      linkedEmployeeId,
      pendingAction,
      requestActionMutation.isPending,
      requestsQuery.data?.requests,
    ],
  );

  const confirmRequestAction = useCallback(() => {
    if (!requestActionConfirmation) return;

    const { requestId, feedback, requestType } = requestActionConfirmation;
    const note = resolveNote.trim();
    const body: RequestActionBody =
      requestActionConfirmation.takesNote &&
      note &&
      (requestActionConfirmation.body.action === "resolve" ||
        requestActionConfirmation.body.action === "cancel")
        ? { ...requestActionConfirmation.body, note }
        : requestActionConfirmation.body;
    setRequestActionConfirmation(null);
    setPendingAction({ key: feedback.key });
    // Returned so `ConfirmationModal` can latch on it. The guard above reads
    // state that a same-tick second tap has not seen cleared yet, so without
    // the promise a double-tap approves the request twice. Settling resolves
    // rather than rejects: the mutation's own `onError` already toasts.
    return new Promise<void>((resolve) => {
      requestActionMutation.mutate(
        { requestId, body, requestType },
        {
          onSettled: () => {
            setPendingAction(null);
            resolve();
          },
        },
      );
    });
  }, [requestActionConfirmation, requestActionMutation, resolveNote]);

  const requests = requestsQuery.data?.requests ?? [];
  const isResolveConfirmation = Boolean(requestActionConfirmation?.takesNote);
  // A typed note asks before it is dropped. No Save: the only way to keep it is
  // the decision itself, which is the person's to make on the sheet.
  const decisionNoteGuard = useUnsavedChangesGuard({
    isDirty: isResolveConfirmation && resolveNote.trim() !== "",
    disabled: pendingAction != null,
    onDiscard: () => setResolveNote(""),
    onClose: () => setRequestActionConfirmation(null),
  });
  const resolveNoteRecipients = useMemo(() => {
    const confirmation = requestActionConfirmation;
    if (!confirmation?.takesNote) return "";
    const request = requests.find((candidate) => candidate.id === confirmation.requestId);
    return request ? describeShiftRequestNoteRecipients(request) : "the staff involved";
  }, [requestActionConfirmation, requests]);

  const openShifts = requestsQuery.data?.openShifts ?? [];
  const availabilityScheduleEntries = availabilityScheduleQuery.data?.entries ?? [];
  const availableOpenShiftFeed = useMemo(
    () =>
      buildAvailableOpenShiftFeed({
        linkedEmployeeId,
        scheduleEntries: availabilityScheduleEntries,
        openShifts,
        requests,
        now,
        showAll: canViewAllRequests,
        timeZone,
        coverageGapVisibility: openShiftVisibility?.coverageGap,
        calloffVisibility: openShiftVisibility?.calloff,
      }),
    [
      availabilityScheduleEntries,
      linkedEmployeeId,
      now,
      openShifts,
      requests,
      canViewAllRequests,
      timeZone,
      openShiftVisibility,
    ],
  );
  const myRequests = useMemo(
    () =>
      linkedEmployeeId
        ? requests.filter(
            (request) =>
              (request.requesterEmpId === linkedEmployeeId ||
                request.targetEmpId === linkedEmployeeId) &&
              ACTIVE_REQUEST_STATUSES.has(request.status) &&
              !hasShiftRequestStarted(request, now, timeZone),
          )
        : [],
    [linkedEmployeeId, now, requests, timeZone],
  );
  // The manager's queue: what waits on them, and, so it is not invisible
  // until the recipient answers, what waits on someone else.
  const approvalRequests = useMemo(
    () =>
      canApprove
        ? requests.filter(
            (request) =>
              (request.status === "pending_approval" ||
                (request.status === "open" && request.targetEmpId == null) ||
                isAwaitingRecipient(request)) &&
              !hasShiftRequestStarted(request, now, timeZone),
          )
        : [],
    [canApprove, now, requests, timeZone],
  );
  const allRequests = useMemo(
    () =>
      canViewAllRequests
        ? requests.filter(
            (request) =>
              ACTIVE_REQUEST_STATUSES.has(request.status) &&
              !hasShiftRequestStarted(request, now, timeZone),
          )
        : [],
    [canViewAllRequests, now, requests, timeZone],
  );
  const historyRequests = useMemo(() => {
    const requestById = new Map<string, MobileShiftRequest>();

    for (const page of shownHistoryQuery.data?.pages ?? []) {
      for (const request of page.requests) {
        if (!requestById.has(request.id)) {
          requestById.set(request.id, request);
        }
      }
    }

    return [...requestById.values()];
  }, [shownHistoryQuery.data]);
  const contentState = useMobileContentState({
    // "The queries resolved", not "some derived bucket is non-empty". The old
    // form re-entered `loading` any time a refetch transiently emptied every
    // bucket, repainting the skeleton over content that was already on screen.
    // Every query named in `isLoading` is named here too, bootstrap included:
    // the tab counts and permissions come from it, so clearing the skeleton
    // without it shows an empty, wrong-looking set of tabs for a frame.
    // The availability query is disabled for anyone who can view all requests,
    // and a disabled query never resolves, so requiring its data left `hasData`
    // false forever for admins and approvers: every error or offline moment
    // repainted the whole screen over requests already on it.
    hasData:
      requestsQuery.data !== undefined &&
      (!canLoadAvailabilitySchedule || availabilityScheduleQuery.data !== undefined) &&
      bootstrapQuery.data !== undefined,
    isEmpty:
      availableOpenShiftFeed.totalCount === 0 &&
      allRequests.length === 0 &&
      myRequests.length === 0 &&
      approvalRequests.length === 0,
    isLoading:
      requestsQuery.isLoading || bootstrapQuery.isLoading || availabilityScheduleQuery.isLoading,
    error: requestsQuery.error ?? bootstrapQuery.error ?? availabilityScheduleQuery.error,
  });
  const hasPastRequests =
    (historyQuery.data?.pages.some((loaded) => loaded.requests.length > 0) ?? false) ||
    historyQuery.error != null;
  const historyContentState = useMobileContentState({
    hasData: shownHistoryQuery.data !== undefined,
    isEmpty: historyRequests.length === 0 && !shownHistoryQuery.hasNextPage,
    isLoading: shownHistoryQuery.isLoading,
    error: shownHistoryQuery.error,
  });
  // Past requests floats at the overview's foot, empty or not, few requests
  // or many, on every phone and the iPhone Duo (owner, 2026-12-20, replacing
  // the empty state's button and the many view's row; 2026-12-21). It waits for a past
  // request to open; a history that failed to load keeps it, so its page can
  // retry.
  const showPastRequests =
    view === "overview" &&
    !isSearching &&
    !searchOpen &&
    hasPastRequests &&
    (contentState.kind === "ready" || contentState.kind === "empty");
  const viewTitle = VIEW_TITLES[view];
  // What waits on you: a teammate's ask to answer, or, if you approve, a
  // request to decide. Both mean you have to act, so they share a section.
  // Every section reads soonest shift first, then the oldest ask.
  const needsYouRequests = useMemo(
    () =>
      requests
        .filter(
          (request) =>
            !hasShiftRequestStarted(request, now, timeZone) &&
            isRequestNeedingYou(request, { employeeId: linkedEmployeeId, canApprove }),
        )
        .sort(compareBySoonestShift),
    [canApprove, linkedEmployeeId, now, requests, timeZone],
  );
  const needsYouIds = useMemo(
    () => new Set(needsYouRequests.map((request) => request.id)),
    [needsYouRequests],
  );
  const yourRequests = useMemo(
    () => myRequests.filter((request) => !needsYouIds.has(request.id)).sort(compareBySoonestShift),
    [myRequests, needsYouIds],
  );
  const openShiftItems = useMemo(
    () => availableOpenShiftFeed.groups.flatMap((group) => group.items),
    [availableOpenShiftFeed],
  );
  // Everything else in flight, for someone who sees every request; a shift
  // offered to everyone is already under Open shifts.
  const teamRequests = useMemo(() => {
    const listedAsOpenShift = new Set(
      openShiftItems.flatMap((item) => (item.kind === "open_shift" ? [] : [item.request.id])),
    );
    return allRequests
      .filter(
        (request) =>
          !needsYouIds.has(request.id) &&
          !listedAsOpenShift.has(request.id) &&
          request.requesterEmpId !== linkedEmployeeId &&
          request.targetEmpId !== linkedEmployeeId,
      )
      .sort(compareBySoonestShift);
  }, [allRequests, linkedEmployeeId, needsYouIds, openShiftItems]);

  // Open on the iPhone Duo, the list sits beside the whole request. Before a
  // pick it shows the first request in the tab.
  const split = useSplitLayout();
  const foldEntering = useFoldEntering(split !== null);
  const [pickedRequestId, setPickedRequestId] = useState<string | null>(null);
  const [sheetItemId, setSheetItemId] = useState<string | null>(null);
  const handoff = useModalHandoff();
  const asItem = (request: MobileShiftRequest): PaneItem => ({ kind: "request", request });
  const openShiftPaneItems = useMemo(
    () =>
      openShiftItems.map((item): PaneItem =>
        item.kind === "open_shift"
          ? { kind: "open_shift", openShift: item.openShift }
          : { kind: "request", request: item.request },
      ),
    [openShiftItems],
  );
  const sectionItems = useMemo(
    (): Record<RequestSectionKey, PaneItem[]> => ({
      "needs-you": needsYouRequests.map(asItem),
      yours: yourRequests.map(asItem),
      "open-shifts": openShiftPaneItems,
      team: teamRequests.map(asItem),
    }),
    [needsYouRequests, yourRequests, openShiftPaneItems, teamRequests],
  );
  // A See all page: its section searched, filtered, by day and 25 at a time.
  const [seeAllFilters, setSeeAllFilters] = useState<RequestFilters>({});
  const [seeAllShown, setSeeAllShown] = useState(REQUEST_PAGE_SIZE);
  const [filterSheetVisible, setFilterSheetVisible] = useState(false);
  const focusAreas = bootstrapQuery.data?.focusAreas;
  const focusAreaNames = useMemo(
    () => new Map((focusAreas ?? []).map((area) => [area.id, area.name])),
    [focusAreas],
  );
  const focusAreaTitle = pluralLabelNoun(
    bootstrapQuery.data?.currentOrg.labels?.focusArea ?? DEFAULT_ORGANIZATION_LABELS.focusArea,
  );
  const absenceTypes = bootstrapQuery.data?.absenceTypes;
  const absenceNameOf = useCallback(
    (request: MobileShiftRequest) =>
      request.absenceTypeId == null
        ? null
        : (absenceTypes?.find((type) => type.id === request.absenceTypeId)?.name?.trim() ?? null),
    [absenceTypes],
  );
  // Every request still waiting, soonest shift first, as the search reads them.
  const waitingRows = useMemo(
    () =>
      Object.values(sectionItems)
        .flat()
        .map((item) => toSeeAllRow(item, absenceNameOf))
        .sort(compareBySoonestShift),
    [sectionItems, absenceNameOf],
  );
  const seeAllView = useMemo(
    () =>
      buildSeeAllView(
        isSectionView(view)
          ? searchRequests(
              sectionItems[view].map((item) => toSeeAllRow(item, absenceNameOf)),
              searchTerms,
              (row) => row.names,
            )
          : [],
        seeAllFilters,
        seeAllShown,
        focusAreaNames,
        todayDate,
      ),
    [
      view,
      sectionItems,
      absenceNameOf,
      searchTerms,
      seeAllFilters,
      seeAllShown,
      focusAreaNames,
      todayDate,
    ],
  );
  const changeSeeAllFilters = useCallback((filters: RequestFilters) => {
    setSeeAllFilters(filters);
    setSeeAllShown(REQUEST_PAGE_SIZE);
  }, []);
  const changeSearch = useCallback((search: string) => {
    setSearchText(search);
    setSeeAllShown(REQUEST_PAGE_SIZE);
    setAllWaitingShown(false);
    setPastShown(PAST_RESULTS);
  }, []);
  const waitingMatches = useMemo(
    () =>
      view === "overview" && isSearching
        ? searchRequests(waitingRows, searchTerms, (row) => row.names).map((row) => row.item)
        : [],
    [view, isSearching, waitingRows, searchTerms],
  );
  const shownWaiting = allWaitingShown ? waitingMatches : waitingMatches.slice(0, WAITING_RESULTS);
  const shownPast = historySearch ? historyRequests.slice(0, pastShown) : [];
  const searchSuggestions = useMemo(
    () =>
      buildRequestSearchSuggestions(
        waitingRows,
        sectionItems["needs-you"].flatMap((item) =>
          item.kind === "request" ? [item.request] : [],
        ),
        todayDate,
      ),
    [waitingRows, sectionItems, todayDate],
  );
  const avatarColors = useMemo(
    () =>
      new Map(
        requests.map((request) => [request.requesterEmpId, request.requesterAvatarColor ?? null]),
      ),
    [requests],
  );
  const showsSuggestions =
    view === "overview" &&
    searchOpen &&
    !isSearching &&
    Object.values(searchSuggestions).some((offers) => offers.length > 0);
  // A name a misspelled search may have meant, from everything the page holds.
  const suggestSearch = () =>
    suggestRequestSearch(
      typedSearch,
      [
        ...waitingRows.flatMap((row) => [row.requesterName, row.targetName, ...row.names]),
        ...(historyQuery.data?.pages.flatMap((loaded) =>
          loaded.requests.flatMap((request) => [request.requesterName, request.targetName]),
        ) ?? []),
      ],
      todayDate,
    );
  // Many waiting: compact rows, a search, and each section's first few. Once
  // it starts it holds while the page is open, so answering requests never
  // redraws the list under a finger; coming back to the page looks again.
  const isFocused = useIsFocused();
  const manyWaiting = hasManyRequests(sectionItems);
  const [isMany, setIsMany] = useState(manyWaiting);
  // Once the page has loaded, a later load (a new day's range on coming back)
  // keeps its scroll view: one rebuilt on a page already showing opens under
  // the header instead of below it.
  const [hasLoaded, setHasLoaded] = useState(false);
  if (contentState.kind !== "loading" && !hasLoaded) setHasLoaded(true);
  if (manyWaiting && !isMany) setIsMany(true);
  const wasFocusedRef = useRef(isFocused);
  useEffect(() => {
    const returned = isFocused && !wasFocusedRef.current;
    wasFocusedRef.current = isFocused;
    if (returned && !isSearching && !searchOpen) setIsMany(manyWaiting);
  }, [isFocused, isSearching, searchOpen, manyWaiting]);
  // Many show as a tile for each kind over the soonest few of the first.
  const soonestKey = isMany
    ? (TILE_ORDER.find((key) => sectionItems[key].length > 0) ?? null)
    : null;
  const previewOf = useCallback(
    (key: RequestSectionKey) => (!isMany ? Infinity : key === soonestKey ? SOONEST_ROWS : 0),
    [isMany, soonestKey],
  );
  // A request an alert points at is loaded and shown, however far down.
  useEffect(() => {
    if (!highlightedRequestId || !isSectionView(view)) return;
    const index = seeAllView.matches.findIndex((row) => row.id === highlightedRequestId);
    if (index >= seeAllShown) {
      setSeeAllShown(Math.ceil((index + 1) / REQUEST_PAGE_SIZE) * REQUEST_PAGE_SIZE);
    }
  }, [highlightedRequestId, view, seeAllView.matches, seeAllShown]);
  // On the overview, one beyond its section's first few opens that section.
  const openedFocusRef = useRef<string | null>(null);
  useEffect(() => {
    if (page || view !== "overview" || !highlightedRequestId) return;
    if (openedFocusRef.current === highlightedRequestId) return;
    for (const key of Object.keys(SECTION_ROUTES) as RequestSectionKey[]) {
      const index = sectionItems[key].findIndex(
        (item) => paneItemId(item) === highlightedRequestId,
      );
      if (index < 0) continue;
      openedFocusRef.current = highlightedRequestId;
      if (index >= previewOf(key)) {
        router.push({
          pathname: SECTION_ROUTES[key] as "/(tabs)/requests/needs-you",
          params: { requestId: highlightedRequestId },
        });
      }
      return;
    }
  }, [page, view, highlightedRequestId, sectionItems, previewOf]);
  // Every item the page lists, in its order; the Duo's right pane shows one.
  const tabItems = useMemo((): PaneItem[] => {
    if (view === "history") return historyRequests.map(asItem);
    if (isSectionView(view)) {
      return seeAllView.periods.flatMap((period) => period.items.map((row) => row.item));
    }
    if (isSearching) {
      return [...shownWaiting, ...shownPast.map(asItem)];
    }
    return (Object.keys(sectionItems) as RequestSectionKey[]).flatMap((key) =>
      sectionItems[key].slice(0, previewOf(key)),
    );
  }, [
    view,
    historyRequests,
    isSearching,
    shownWaiting,
    shownPast,
    seeAllView.periods,
    sectionItems,
    previewOf,
  ]);
  const tabRequests = useMemo(
    () => tabItems.flatMap((item) => (item.kind === "request" ? [item.request] : [])),
    [tabItems],
  );
  const shownItem =
    tabItems.find((item) => paneItemId(item) === pickedRequestId) ?? tabItems[0] ?? null;
  // While the page loads, the split holds its place; an empty page is one
  // page across the screen.
  const tabLoading =
    view === "history" ? historyContentState.kind === "loading" : contentState.kind === "loading";
  // A search that finds nothing keeps it too, or its field would be drawn anew
  // on the wider page and drop what was typed.
  const showsSplit =
    split !== null && (shownItem !== null || tabLoading || isSearching || searchOpen);
  // A See all page is pushed, with Back and its own large title.
  const requestsStackOptions = useMemo(
    () =>
      viewProp && !showsSplit
        ? createDetailStackOptions(mobileColors, viewTitle, { largeTitle: true })
        : createSplitTopLevelStackOptions(mobileColors, viewTitle, showsSplit),
    [mobileColors, showsSplit, viewProp, viewTitle],
  );
  const pageRequestId = page ? (Array.isArray(params.id) ? params.id[0] : params.id) : null;
  const pageRequest = useMemo(
    () =>
      pageRequestId
        ? ([...requests, ...historyRequests].find((request) => request.id === pageRequestId) ??
          null)
        : null,
    [historyRequests, pageRequestId, requests],
  );
  // An open shift opens on the same page, as the iPhone Duo shows it beside
  // the list. Its id is not a request's, so once it's taken it says so.
  const pageOpenShift = useMemo(() => {
    if (!pageRequestId || pageRequest) return null;
    for (const item of openShiftItems) {
      if (item.kind === "open_shift" && item.openShift.id === pageRequestId) {
        return item.openShift;
      }
    }
    return null;
  }, [openShiftItems, pageRequest, pageRequestId]);
  const pageIsOpenShift =
    pageOpenShift != null || (pageRequestId != null && !isGuid(pageRequestId));
  // The request's kind is the page's native large title, collapsing into the
  // bar as it scrolls, as People's pages read.
  const pageTitle = pageRequest
    ? describeShiftRequestPill(pageRequest.type, "open").label
    : pageIsOpenShift
      ? "Open shift"
      : "Request";
  const pageStackOptions = useMemo(
    () => createDetailStackOptions(mobileColors, pageTitle, { largeTitle: true }),
    [mobileColors, pageTitle],
  );
  // Opening the Duo on a request's page goes back to the list with it picked.
  useEffect(() => {
    if (pageRequestId && split) {
      router.dismissTo({ pathname: "/(tabs)/requests", params: { requestId: pageRequestId } });
    }
  }, [pageRequestId, split]);
  useEffect(() => {
    if (!page && split && highlightedRequestId) setPickedRequestId(highlightedRequestId);
  }, [page, split, highlightedRequestId]);
  const isShown = (id: string) =>
    split !== null && shownItem !== null && paneItemId(shownItem) === id;
  // Folding closed keeps a picked request in view: the closed list shows it
  // outlined, with its answers, the way a link to a request does. A default
  // the split chose on its own leaves the list as it was.
  const wasSplitRef = useRef(split !== null);
  useEffect(() => {
    const wasSplit = wasSplitRef.current;
    wasSplitRef.current = split !== null;
    if (!isFocused) return;
    // A picked request becomes its page with Back; an open shift's card
    // already holds all of it, so the closed list just shows it.
    const pickedRequest = tabRequests.some((request) => request.id === pickedRequestId);
    if (
      pickedRequest &&
      shouldPushPickOnClose({ wasSplit, isSplit: split !== null, pickedId: pickedRequestId })
    ) {
      openRequestPage(pickedRequestId as string, historySearch);
    }
  }, [split, isFocused, pickedRequestId, tabRequests, historySearch]);
  const mayApprove = (request: MobileShiftRequest) =>
    canApprove && request.status === "pending_approval" && needsYouIds.has(request.id);
  // On a phone, anything in the list opens over it as a sheet; an answer
  // closes the sheet before its confirmation, since UIKit shows one at a time.
  const answerFromSheet = (id: string) => (body: RequestActionBody) => {
    setSheetItemId(null);
    handoff(() => runRequestAction(id, body));
  };
  const sheetItem = useMemo((): PaneItem | null => {
    if (!sheetItemId || split) return null;
    const listed = tabItems.find((item) => paneItemId(item) === sheetItemId);
    if (listed) return listed;
    const request = [...requests, ...historyRequests].find(({ id }) => id === sheetItemId);
    return request ? { kind: "request", request } : null;
  }, [sheetItemId, split, tabItems, requests, historyRequests]);
  const actionsFor = (
    item: PaneItem | null,
    onAction: (id: string) => (body: RequestActionBody) => void,
  ): RequestCardAction[] => {
    if (!item) return [];
    const context = { linkedEmployeeId, onAction: onAction(paneItemId(item)), pendingAction };
    if (item.kind === "request") {
      return buildRequestActions(item.request, {
        ...context,
        canApprove: canApprove && item.request.requesterEmpId !== linkedEmployeeId,
      });
    }
    const claim = buildVolunteerAction(item.openShift, context);
    return claim && item.openShift.canVolunteer !== false ? [claim] : [];
  };
  const sheetActions = useMemo(
    () => actionsFor(sheetItem, answerFromSheet),
    [sheetItem, linkedEmployeeId, pendingAction, canApprove, runRequestAction, handoff],
  );
  // A page or pane keeps its answers in reach at the foot, over whatever scrolls.
  const pageFooter = (item: PaneItem | null) => {
    const actions = actionsFor(item, (id) => (body) => runRequestAction(id, body));
    return actions.length > 0 ? <RequestCardActions actions={actions} /> : undefined;
  };
  const openItem = (id: string) => {
    if (split) return setPickedRequestId(id);
    // Left up, the keyboard comes back as the sheet closes and scrolls the list.
    Keyboard.dismiss();
    setSheetItemId(id);
  };
  // A waiting request goes by its soonest shift, a past one by its answer.
  const isPastRequest = (request: MobileShiftRequest) =>
    request.status !== "open" && request.status !== "pending_approval";
  const rowWhen = (item: PaneItem) => {
    const underHeadings = view === "history" || isSectionView(view);
    if (item.kind === "request" && isPastRequest(item.request)) {
      const { date, time } = requestAnsweredAt(item.request, timeZone);
      return formatRequestRowWhen(date, todayDate, underHeadings ? time : undefined);
    }
    // An open shift's line already gives its hours.
    if (item.kind === "open_shift") {
      return formatRequestRowWhen(item.openShift.date, todayDate, underHeadings ? null : undefined);
    }
    const start = soonestShiftStart(item.request);
    return formatRequestRowWhen(
      soonestShiftDate(item.request),
      todayDate,
      underHeadings ? (start ? formatScheduleTimeValue(start) : null) : undefined,
    );
  };
  // Your own requests are all you, and an open shift has no one yet.
  const hasFaces = (section?: RequestSectionKey) =>
    section !== "yours" && section !== "open-shifts";
  // A long list's row only reads: opening it is where it is answered.
  const itemRow = (
    item: PaneItem,
    {
      lead = false,
      section,
      past = false,
    }: { lead?: boolean; section?: RequestSectionKey; past?: boolean } = {},
  ) => {
    const id = paneItemId(item);
    const rowProps = {
      selected: split ? isShown(id) : highlightedRequestId === id,
      when: rowWhen(item),
      showsState: section !== "open-shifts",
      showsFace: hasFaces(section),
      showsArea: !lead,
      outcomePill: past,
      todayDate,
      onPress: () => openItem(id),
    };
    return item.kind === "open_shift" ? (
      <OpenShiftListRow key={id} {...rowProps} openShift={item.openShift} />
    ) : (
      <RequestListRow
        key={id}
        {...rowProps}
        absenceName={absenceNameOf(item.request)}
        linkedEmployeeId={linkedEmployeeId}
        isPast={isPastRequest(item.request)}
        needsYou={needsYouIds.has(id)}
        request={item.request}
      />
    );
  };
  // With only a few, each is its own card with its answers on it.
  const itemCard = (item: PaneItem) =>
    item.kind === "request" ? (
      <RequestCard
        key={item.request.id}
        now={now}
        timeZone={timeZone}
        actions={buildRequestActions(item.request, {
          canApprove: mayApprove(item.request),
          linkedEmployeeId,
          onAction: (body) => runRequestAction(item.request.id, body),
          pendingAction,
        })}
        linkedEmployeeId={linkedEmployeeId}
        highlighted={highlightedRequestId === item.request.id}
        onOpen={() => openItem(item.request.id)}
        request={item.request}
      />
    ) : (
      <OpenShiftCard
        key={item.openShift.id}
        onOpen={() => openItem(item.openShift.id)}
        claim={buildVolunteerAction(item.openShift, {
          linkedEmployeeId,
          onAction: (body) => runRequestAction(item.openShift.id, body),
          pendingAction,
        })}
        openShift={item.openShift}
        todayDate={todayDate}
      />
    );
  const rowList = (items: ReactNode[], { inCard = false, faces = false } = {}) => (
    <View style={inCard ? styles.rowGroup : styles.plainRows}>
      {items.map((item, index) => (
        <Fragment key={isValidElement(item) && item.key != null ? item.key : index}>
          {index > 0 ? (
            <View
              style={[
                inCard ? styles.rowDivider : styles.plainDivider,
                faces && styles.plainDividerPastFace,
              ]}
            />
          ) : null}
          {item}
        </Fragment>
      ))}
    </View>
  );
  // With a few, each is a card; the manager acts on a team request once it's
  // open, so those are always rows.
  const fewList = (key: RequestSectionKey, items: PaneItem[]) =>
    split || key === "team" ? (
      rowList(
        items.map((item) => itemRow(item, { section: key })),
        { inCard: !split, faces: hasFaces(key) },
      )
    ) : (
      <View style={styles.groupItems}>{items.map(itemCard)}</View>
    );
  // Past requests as a page of its own.
  const pastRequestList = () => (
    <>
      <View>
        {groupPastByPeriod(historyRequests, {
          today: todayDate,
          answeredOn: (request) => requestAnsweredAt(request, timeZone).date,
          hasMore: shownHistoryQuery.hasNextPage,
        }).map((period) => (
          <RequestPeriodSection key={period.key} count={period.count} title={period.title}>
            {rowList(
              period.items.map((request) => itemRow(asItem(request), { past: true })),
              { faces: true },
            )}
          </RequestPeriodSection>
        ))}
      </View>
      {shownHistoryQuery.hasNextPage ? (
        <RequestListActionRow
          label="Load more"
          loading={shownHistoryQuery.isFetchingNextPage}
          onPress={() => shownHistoryQuery.fetchNextPage()}
        />
      ) : null}
    </>
  );
  const manyOverview = () => (
    <>
      <RequestTiles
        tiles={TILE_ORDER.flatMap((key) =>
          sectionItems[key].length > 0 ? [{ key, count: sectionItems[key].length }] : [],
        )}
        onOpen={(key) => router.push(SECTION_ROUTES[key] as "/(tabs)/requests/team")}
      />
      {soonestKey ? (
        <RequestListSection plain title={SOONEST_TITLES[soonestKey]}>
          {rowList(
            sectionItems[soonestKey]
              .slice(0, SOONEST_ROWS)
              .map((item) => itemRow(item, { lead: true, section: soonestKey })),
            { faces: hasFaces(soonestKey) },
          )}
        </RequestListSection>
      ) : null}
    </>
  );
  const searchedOverview = () => {
    const pastRested = historySearch === typedSearch;
    const hasPast = historySearch !== "" && historyContentState.kind === "ready";
    const pastFailed = historySearch !== "" && historyContentState.kind === "error";
    const isWaiting = hasPastRequests && (!pastRested || historyContentState.kind === "loading");
    if (waitingMatches.length === 0 && !hasPast && !pastFailed) {
      return isWaiting ? (
        <CardRowListSkeleton rows={3} />
      ) : (
        <RequestSearchEmpty
          meant={suggestSearch()}
          title={`No requests match “${typedSearch}”`}
          onPick={fillSearch}
        />
      );
    }
    const morePast = historyRequests.length > pastShown || shownHistoryQuery.hasNextPage;
    const showMorePast = () => {
      const next = pastShown + PAST_RESULTS_STEP;
      setPastShown(next);
      if (next > historyRequests.length && shownHistoryQuery.hasNextPage) {
        void shownHistoryQuery.fetchNextPage();
      }
    };
    return (
      <>
        {waitingMatches.length > 0 ? (
          <RequestListSection
            action={
              shownWaiting.length < waitingMatches.length
                ? {
                    label: "See all",
                    accessibilityLabel: "See all waiting",
                    onPress: () => setAllWaitingShown(true),
                  }
                : undefined
            }
            count={waitingMatches.length}
            plain
            title="Waiting"
          >
            {rowList(
              shownWaiting.map((item) => itemRow(item)),
              { faces: shownWaiting.every((item) => item.kind === "request") },
            )}
          </RequestListSection>
        ) : null}
        {hasPast ? (
          <RequestListSection
            action={
              morePast
                ? {
                    label: "Show more",
                    accessibilityLabel: "Show more past requests",
                    onPress: showMorePast,
                  }
                : undefined
            }
            count={
              shownHistoryQuery.hasNextPage ? `${historyRequests.length}+` : historyRequests.length
            }
            plain
            title="Past"
          >
            {rowList(
              shownPast.map((request) => itemRow(asItem(request))),
              { faces: true },
            )}
          </RequestListSection>
        ) : pastFailed ? (
          <StatusBanner
            actionLabel="Try again"
            body={historyContentState.message}
            title="Couldn't search past requests"
            onAction={() => {
              void historySearchQuery.refetch();
            }}
          />
        ) : null}
      </>
    );
  };
  const seeAllFilterCount = countActiveFilters(seeAllFilters);
  const seeAllPage = (key: RequestSectionKey) => {
    const total = seeAllView.matches.length;
    if (sectionItems[key].length === 0) {
      return (
        <EmptyStateCard
          fillScreen
          scene={key === "open-shifts" ? "pickup-none" : "active-none"}
          title={`No ${REQUEST_SECTION_TITLES[key].toLowerCase()}`}
        />
      );
    }
    if (total === 0 && isSearching && seeAllFilterCount === 0) {
      return (
        <RequestSearchEmpty
          meant={suggestSearch()}
          title={`No requests match “${typedSearch}”`}
          onPick={fillSearch}
        />
      );
    }
    if (total === 0) {
      return (
        <EmptyStateCard
          actionLabel="Clear filters"
          fillScreen
          onAction={() => changeSeeAllFilters({})}
          scene="active-none"
          title="No requests match"
        />
      );
    }
    return (
      <>
        {isSearching || seeAllFilterCount > 0 ? (
          <Text style={styles.seeAllSummary}>
            {`${total.toLocaleString("en-US")} of ${sectionItems[key].length.toLocaleString("en-US")}`}
          </Text>
        ) : null}
        <View>
          {seeAllView.periods.map((period) => (
            <RequestPeriodSection key={period.key} count={period.count} title={period.title}>
              {rowList(
                period.items.map((row) => itemRow(row.item, { section: key })),
                { faces: hasFaces(key) },
              )}
            </RequestPeriodSection>
          ))}
        </View>
        {seeAllView.shown < total ? (
          <>
            <Text style={styles.seeAllSummary}>
              {`Showing ${seeAllView.shown.toLocaleString("en-US")} of ${total.toLocaleString("en-US")}`}
            </Text>
            <RequestListActionRow
              label="Load more"
              onPress={() => setSeeAllShown((shown) => shown + REQUEST_PAGE_SIZE)}
            />
          </>
        ) : null}
      </>
    );
  };

  const actionModals = (
    <>
      {/* A decision that takes a note is a small form, so it gets a sheet;
        the confirmation modal stays for the one-tap actions. */}
      <ConfirmationModal
        body={requestActionConfirmation?.feedback.message}
        confirmLabel={requestActionConfirmation?.feedback.confirmLabel ?? "Confirm"}
        confirmTone={
          requestActionConfirmation?.feedback.confirmStyle === "destructive" ? "danger" : "primary"
        }
        onCancel={() => setRequestActionConfirmation(null)}
        onConfirm={confirmRequestAction}
        title={requestActionConfirmation?.feedback.title ?? "Confirm action?"}
        visible={Boolean(requestActionConfirmation) && !isResolveConfirmation}
      />
      <BottomSheetModal
        footer={
          <SheetActions
            primaryAction={
              <Button
                label={requestActionConfirmation?.feedback.confirmLabel ?? "Confirm"}
                onPress={confirmRequestAction}
                tone={
                  requestActionConfirmation?.feedback.confirmStyle === "destructive"
                    ? "danger"
                    : "primary"
                }
              />
            }
          >
            {/* "Dismiss" when the decision itself is a cancel, so the two
              buttons cannot read as the same word. */}
            <Button
              label={requestActionConfirmation?.body.action === "cancel" ? "Dismiss" : "Cancel"}
              onPress={decisionNoteGuard.requestClose}
              tone="neutral"
            />
          </SheetActions>
        }
        header={
          <SheetHeader
            subtitle={requestActionConfirmation?.feedback.message}
            title={requestActionConfirmation?.feedback.title ?? "Confirm action?"}
          />
        }
        hasUnsavedChanges={decisionNoteGuard.isDirty}
        overlay={
          <ConfirmationModal presentation="inline" {...decisionNoteGuard.confirmationProps} />
        }
        visible={isResolveConfirmation}
        onDismiss={decisionNoteGuard.requestClose}
      >
        <SectionNotice
          messages={requestActionConfirmation?.feedback.warning ?? []}
          tone="warning"
        />
        <WorkLimitBox people={requestActionConfirmation?.feedback.workLimits ?? []} />
        {/* A multiline field shows its placeholder in place of its label, so
          the placeholder says who reads the note and that it's optional, in
          the web's own words. */}
        <ProfileTextInput
          label={`Note to ${resolveNoteRecipients}? (Optional)`}
          maxLength={500}
          multiline
          onChangeText={setResolveNote}
          placeholder={`Note to ${resolveNoteRecipients}? (Optional)`}
          value={resolveNote}
        />
      </BottomSheetModal>
    </>
  );

  const pageScreen = (
    <Screen
      bottomPaddingMode="tabbed"
      footer={pageFooter(
        pageRequest
          ? { kind: "request", request: pageRequest }
          : pageOpenShift
            ? { kind: "open_shift", openShift: pageOpenShift }
            : null,
      )}
      refreshing={manualRefresh.isRefreshing}
      onRefresh={manualRefresh.refresh}
    >
      <Stack.Screen options={pageStackOptions} />
      {pageRequest && isPastRequest(pageRequest) ? (
        <PastRequestDetail
          absenceName={absenceNameOf(pageRequest)}
          linkedEmployeeId={linkedEmployeeId}
          now={now}
          request={pageRequest}
          timeZone={timeZone}
          titleInHeader
        />
      ) : pageRequest ? (
        <RequestDetail
          heading={describeRequestHeading(pageRequest, linkedEmployeeId)}
          titleInHeader
          card={
            <RequestCard
              variant="detail"
              highlighted={false}
              linkedEmployeeId={linkedEmployeeId}
              now={now}
              request={pageRequest}
              timeZone={timeZone}
              viewerCanApprove={canApprove}
            />
          }
          now={now}
          request={pageRequest}
          timeZone={timeZone}
          viewerEmpId={linkedEmployeeId}
        />
      ) : pageOpenShift ? (
        <OpenShiftDetail
          card={<OpenShiftCard openShift={pageOpenShift} todayDate={todayDate} />}
          now={now}
          openShift={pageOpenShift}
          timeZone={timeZone}
          titleInHeader
        />
      ) : contentState.kind === "loading" || historyContentState.kind === "loading" ? (
        <CardRowListSkeleton rows={2} />
      ) : pageIsOpenShift ? (
        <EmptyStateCard
          body="Someone may have taken it. Anything you asked for is on the Requests page."
          fillScreen
          scene="requests-none"
          title="This shift isn't open anymore"
        />
      ) : (
        <EmptyStateCard
          body="It may have been withdrawn, or it's older than your history."
          fillScreen
          scene="requests-none"
          title="This request isn't here"
        />
      )}
      {actionModals}
    </Screen>
  );

  const listScreen = (
    <Screen
      bottomPaddingMode="tabbed"
      // Each view is its own scroll view, opening at its top under the large
      // title: iOS doesn't pull a shorter page back from the last offset, and
      // scrollTo can't reach the top above a native large title. It starts over
      // once its requests load too, and when the overview's search field is
      // added, or the title stays collapsed over them. Only the first load
      // starts it over.
      key={`${view}-${hasLoaded ? (isMany ? "search" : "plain") : "loading"}`}
      refreshing={manualRefresh.isRefreshing}
      onRefresh={manualRefresh.refresh}
      // A skeleton is a placeholder, not content: it must not scroll, and there
      // is nothing to pull-to-refresh while the thing is already loading.
      // Everything else scrolls — `Screen`'s `flexGrow: 1` gives a `fillScreen`
      // state real space to centre in without leaving scroll mode.
      scrollEnabled={contentState.kind !== "loading"}
      renderOverlay={
        showPastRequests
          ? () => <PastRequestsPill onPress={() => router.push("/(tabs)/requests/history")} />
          : undefined
      }
    >
      {/* The page's own large title in every pose, as People's. */}
      <Stack.Screen options={requestsStackOptions} />
      {isSectionView(view) ? (
        <>
          <HeaderFilterAction
            accessibilityLabel="Filter requests"
            activeCount={seeAllFilterCount}
            onPress={() => setFilterSheetVisible(true)}
          />
          <RequestFilterSheet
            filters={seeAllFilters}
            focusAreaTitle={focusAreaTitle}
            view={seeAllView}
            visible={filterSheetVisible}
            onChange={changeSeeAllFilters}
            onClose={() => setFilterSheetVisible(false)}
          />
        </>
      ) : null}
      {view === "overview" && !isMany ? null : !split ? (
        <ScreenSearch
          ref={searchField}
          placeholder={REQUEST_SEARCH_PLACEHOLDER}
          onOpenChange={setSearchOpen}
          onSearchChange={changeSearch}
        />
      ) : showsSplit ? (
        <View style={styles.paneSearch}>
          <PaneSearch
            ref={searchField}
            placeholder={REQUEST_SEARCH_PLACEHOLDER}
            onChange={changeSearch}
            onFocusChange={setSearchOpen}
          />
        </View>
      ) : null}
      {showsOutcomeSwitch ? (
        <View style={styles.outcomeSwitch}>
          <SegmentedSwitch
            accessibilityLabel="Show"
            options={[
              { value: "all", label: "All" },
              { value: "approved", label: "Approved" },
              { value: "not_approved", label: "Not approved" },
            ]}
            value={pastOutcome}
            onChange={setPastOutcome}
          />
        </View>
      ) : null}
      {view === "history" ? (
        <View style={styles.section}>
          {historyContentState.kind === "loading" ? (
            historyContentState.showSkeleton ? (
              <CardRowListSkeleton rows={4} />
            ) : null
          ) : historyContentState.kind === "error" ? (
            <StatusBanner
              actionLabel="Try again"
              body={historyContentState.message}
              cause={historyContentState.reason}
              fillScreen
              title="Couldn't load past requests"
              variant="centered"
              onAction={() => {
                void shownHistoryQuery.refetch();
              }}
            />
          ) : historyContentState.kind === "empty" ? (
            historySearch ? (
              <RequestSearchEmpty
                meant={suggestSearch()}
                title={`No past requests match “${typedSearch}”`}
                onPick={fillSearch}
              />
            ) : (
              <EmptyStateCard fillScreen scene="history-none" title="No past requests" />
            )
          ) : (
            pastRequestList()
          )}
        </View>
      ) : contentState.kind === "loading" ? (
        contentState.showSkeleton ? (
          <CardRowListSkeleton rows={4} />
        ) : null
      ) : contentState.kind === "error" ? (
        <StatusBanner
          actionLabel="Try again"
          body={contentState.message}
          cause={contentState.reason}
          fillScreen
          title="Couldn't load requests"
          variant="centered"
          onAction={() => {
            void refreshRequests();
          }}
        />
      ) : isSectionView(view) ? (
        <View style={styles.section}>{seeAllPage(view)}</View>
      ) : isSearching ? (
        <View style={styles.section}>{searchedOverview()}</View>
      ) : showsSuggestions ? (
        <RequestSearchStart
          avatarColors={avatarColors}
          suggestions={searchSuggestions}
          onPick={fillSearch}
        />
      ) : (
        <View style={styles.section}>
          {isMany
            ? manyOverview()
            : (Object.keys(SECTION_ROUTES) as RequestSectionKey[]).map((key) =>
                sectionItems[key].length > 0 ? (
                  <RequestListSection
                    key={key}
                    plain={split !== null}
                    title={REQUEST_SECTION_TITLES[key]}
                  >
                    {fewList(key, sectionItems[key])}
                  </RequestListSection>
                ) : null,
              )}
          {contentState.kind === "empty" ? (
            <OverviewEmptyState
              canViewScheduleTab={canViewScheduleTab}
              hasOwnShifts={hasOwnShifts}
            />
          ) : null}
          {/* Room for Past requests, which floats at the page's foot. */}
          {showPastRequests ? <View style={styles.pastRequestsClearance} /> : null}
        </View>
      )}
      <RequestSheet
        absenceName={sheetItem?.kind === "request" ? absenceNameOf(sheetItem.request) : null}
        actions={sheetActions}
        item={sheetItem}
        linkedEmployeeId={linkedEmployeeId}
        now={now}
        timeZone={timeZone}
        viewerCanApprove={canApprove}
        onDismiss={() => {
          setSheetItemId(null);
        }}
      />
      {actionModals}
    </Screen>
  );

  if (page) return pageScreen;
  // A tab with nothing in it takes the whole page: its empty state says so
  // once, with no blank pane beside it. Still loading, it keeps the split so
  // the page doesn't jump when its items arrive.
  if (!split || !showsSplit) return listScreen;

  return (
    <SplitView
      detailBar
      entering={foldEntering}
      layout={split}
      listTitle={viewTitle}
      list={listScreen}
      detail={
        shownItem ? (
          <Screen
            bottomPaddingMode="tabbed"
            footer={pageFooter(shownItem)}
            key={paneItemId(shownItem)}
          >
            {shownItem.kind === "request" && isPastRequest(shownItem.request) ? (
              <PastRequestDetail
                absenceName={absenceNameOf(shownItem.request)}
                linkedEmployeeId={linkedEmployeeId}
                now={now}
                request={shownItem.request}
                timeZone={timeZone}
              />
            ) : shownItem.kind === "request" ? (
              <RequestDetail
                heading={describeRequestHeading(shownItem.request, linkedEmployeeId)}
                card={
                  <RequestCard
                    variant="detail"
                    viewerCanApprove={canApprove}
                    highlighted={false}
                    linkedEmployeeId={linkedEmployeeId}
                    now={now}
                    request={shownItem.request}
                    timeZone={timeZone}
                  />
                }
                now={now}
                request={shownItem.request}
                timeZone={timeZone}
                viewerEmpId={linkedEmployeeId}
              />
            ) : (
              <OpenShiftDetail
                card={<OpenShiftCard openShift={shownItem.openShift} todayDate={todayDate} />}
                now={now}
                openShift={shownItem.openShift}
                timeZone={timeZone}
              />
            )}
          </Screen>
        ) : (
          // With nothing in the tab the pane stays empty; the list's empty
          // state sits centered beside it.
          <View style={styles.emptyPane} />
        )
      }
    />
  );
}

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Requests have GUIDs; an open shift's id is built from its day and shift. */
function isGuid(id: string): boolean {
  return GUID.test(id);
}

function openRequestPage(id: string, search = "") {
  router.push({
    pathname: "/(tabs)/requests/[id]",
    params: search ? { id, search } : { id },
  });
}

type PaneItem =
  | { kind: "request"; request: MobileShiftRequest }
  | { kind: "open_shift"; openShift: MobileOpenShift };

function paneItemId(item: PaneItem): string {
  return item.kind === "request" ? item.request.id : item.openShift.id;
}

/**
 * A finished request beside the list or on its own page: the same receipt the
 * phone's sheet shows, never the waiting request's banner or who else works
 * its shifts (owner, 2026-12-21).
 */
function PastRequestDetail({
  request,
  absenceName,
  linkedEmployeeId,
  now,
  timeZone,
  titleInHeader = false,
}: {
  request: MobileShiftRequest;
  absenceName: string | null;
  linkedEmployeeId: string | null;
  now: Date;
  timeZone: string | null | undefined;
  /** On its own page the header's large title names it, so the pane's title goes. */
  titleInHeader?: boolean;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);
  const day = useCallback(
    (date: string) => formatScheduleDayLabel(date, now, timeZone),
    [now, timeZone],
  );
  return (
    <View style={styles.detailPage}>
      {titleInHeader ? null : (
        <PaneTitle title={describeRequestHeading(request, linkedEmployeeId).title} />
      )}
      <View style={styles.receiptCard} testID="past-request-receipt">
        <PastRequestReceipt
          absenceName={absenceName}
          day={day}
          linkedEmployeeId={linkedEmployeeId}
          request={request}
          timeZone={timeZone}
        />
      </View>
    </View>
  );
}

/** An open shift beside the Available list: its card with Claim, and who works that shift. */
function OpenShiftDetail({
  openShift,
  card,
  now,
  timeZone,
  titleInHeader = false,
}: {
  openShift: MobileOpenShift;
  card: ReactNode;
  now: Date;
  timeZone: string | null | undefined;
  /** On its own page the header's large title names it, so the pane's title goes. */
  titleInHeader?: boolean;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);
  const key = shiftRosterKey(openShift.state, openShift.presentation);
  const shifts = useMemo(() => new Set(key ? [key] : []), [key]);
  return (
    <View style={styles.detailPage}>
      {titleInHeader ? null : (
        <PaneTitle
          eyebrow={formatScheduleDayLabel(openShift.date, now, timeZone)}
          title="Open shift"
        />
      )}
      {card}
      <ShiftRoster date={openShift.date} now={now} shifts={shifts} timeZone={timeZone} />
    </View>
  );
}

function OverviewEmptyState(props: Parameters<typeof getMineEmptyState>[0]) {
  const state = getMineEmptyState(props);

  return <EmptyStateCard body={state.body} fillScreen scene="requests-none" title={state.title} />;
}

type RequestActionContext = {
  linkedEmployeeId: string | null;
  pendingAction: PendingRequestAction;
  onAction: (body: RequestActionBody) => void;
};

/** What the reader may do with a request, the way forward last. */
export function buildRequestActions(
  request: MobileShiftRequest,
  {
    canApprove,
    linkedEmployeeId,
    pendingAction,
    onAction,
  }: RequestActionContext & { canApprove: boolean },
): RequestCardAction[] {
  // The requester withdraws their own request; a manager may also withdraw
  // one still waiting on its recipient, since nothing else can move it.
  const canCancel =
    (Boolean(linkedEmployeeId) &&
      request.requesterEmpId === linkedEmployeeId &&
      (request.status === "open" || request.status === "pending_approval")) ||
    (canApprove && isAwaitingRecipient(request));
  const canClaim =
    Boolean(linkedEmployeeId) &&
    request.type === "pickup" &&
    request.status === "open" &&
    request.targetEmpId == null &&
    request.requesterEmpId !== linkedEmployeeId;
  const canRespond =
    Boolean(linkedEmployeeId) &&
    request.targetEmpId === linkedEmployeeId &&
    request.status === "open";
  const canResolve = canApprove && request.status === "pending_approval";
  const action = (
    body: RequestActionBody,
    label: string,
    emphasis: RequestCardAction["emphasis"],
  ): RequestCardAction => ({
    key: getMobileRequestActionKey(request.id, body),
    label,
    emphasis,
    disabled: Boolean(pendingAction),
    loading: pendingAction?.key === getMobileRequestActionKey(request.id, body),
    onPress: () => onAction(body),
  });
  return [
    ...(canCancel
      ? [action({ action: "cancel", empId: request.requesterEmpId }, "Cancel request", "plain")]
      : []),
    ...(canClaim
      ? [action({ action: "claim", claimerEmpId: linkedEmployeeId! }, "Claim", "primary")]
      : []),
    ...(canRespond
      ? [
          action(
            { action: "respond", empId: linkedEmployeeId!, accept: false },
            "Decline",
            "plain",
          ),
          action(
            { action: "respond", empId: linkedEmployeeId!, accept: true },
            "Accept",
            "primary",
          ),
        ]
      : []),
    ...(canResolve
      ? [
          action({ action: "resolve", approved: false }, "Reject", "plain"),
          action({ action: "resolve", approved: true }, "Approve", "primary"),
        ]
      : []),
  ];
}

/** Claim on an open shift, for someone with shifts of their own. */
export function buildVolunteerAction(
  openShift: MobileOpenShift,
  { linkedEmployeeId, pendingAction, onAction }: RequestActionContext,
): RequestCardAction | null {
  if (!linkedEmployeeId) return null;
  const body: RequestActionBody = {
    action: "volunteer_open_shift",
    empId: linkedEmployeeId,
    shiftDate: openShift.date,
    focusAreaId: openShift.focusAreaId,
    state: openShift.state,
  };
  return {
    key: "claim",
    label: "Claim",
    emphasis: "primary",
    disabled: Boolean(pendingAction) || openShift.canVolunteer === false,
    loading: pendingAction?.key === getMobileRequestActionKey(openShift.id, body),
    onPress: () => {
      if (openShift.canVolunteer !== false) onAction(body);
    },
  };
}

// Exported for the first-run tour's live preview of a swap and a call-off.
export function RequestCard({
  request,
  linkedEmployeeId,
  actions = [],
  highlighted,
  now,
  timeZone,
  variant = "card",
  onOpen,
  viewerCanApprove = false,
}: {
  request: MobileShiftRequest;
  /**
   * The reader can approve requests, which decides what the detail's banner
   * says their answer does.
   */
  viewerCanApprove?: boolean;
  /** Answers on the card itself; a page or pane keeps them at its foot. */
  actions?: readonly RequestCardAction[];
  /** "detail": on its own page or pane, whose title already names who asked and what. */
  variant?: "card" | "detail";
  /** The closed list's card opens the request's page from anywhere on it. */
  onOpen?: () => void;
  linkedEmployeeId: string | null;
  highlighted: boolean;
  now: Date;
  timeZone: string | null | undefined;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);
  const chipTones = useMemo(() => createChipTones(mobileColors), [mobileColors]);
  const isSwap = request.type === "swap" && request.targetName != null;
  const pill = describeShiftRequestPill(request.type, request.status);
  const pillTone = pill.tone === "kind" ? chipTones[request.type] : chipTones[pill.tone];
  const copy = describeShiftRequest(request, linkedEmployeeId);
  const accessToken = useAccessToken();
  const absenceTypes = useBootstrap(accessToken).data?.absenceTypes;

  const awaitingRecipient = isAwaitingRecipient(request);

  // Everyone but the person asked sees who it waits on; they see the answers.
  const awaitingNote =
    awaitingRecipient && request.targetName && request.targetEmpId !== linkedEmployeeId ? (
      <Text style={styles.awaitingNote}>{describeAwaitingRecipient(request.targetName)}</Text>
    ) : null;
  const todayDate = getIsoDateInTimeZone(now, timeZone);
  // The sentence already says what was asked; once it is no longer open the
  // tag in the card's corner says where it stands.
  const statusTag =
    request.status === "open"
      ? null
      : {
          backgroundColor: pillTone.backgroundColor,
          label: pill.label.split(" · ").pop() ?? pill.label,
          textColor: pillTone.textColor,
        };
  const adminNote = formatShiftRequestNote(
    request.adminNote,
    shiftRequestViewerName(request, linkedEmployeeId),
  );
  // The detail leads with what the request did, or who it waits on, and
  // gives a manager's own words a box of their own.
  const managerNote = variant === "detail" ? managerNoteOf(request.adminNote) : null;
  const banner = describeShiftRequestBanner(request, {
    employeeId: linkedEmployeeId,
    canApprove: viewerCanApprove,
  });
  const absence = describeRequestAbsence(request, linkedEmployeeId, absenceTypes);

  // The page holds a request's details straight on it, each shift its own
  // panel; in a list the request is one card.
  const cardStyle =
    variant === "detail"
      ? [styles.detailStack]
      : [styles.requestCard, styles.ticketCard, highlighted && styles.requestCardHighlighted];
  const onPage = variant === "detail";
  const content = (
    <>
      {variant === "detail" ? (
        <RequestStatusBanner banner={banner} />
      ) : (
        <>
          <RequestWho
            avatarColor={request.requesterAvatarColor}
            avatarSeed={request.requesterEmpId}
            mark={describeShiftRequestMark(request)}
            name={copy.title}
            onPress={onOpen}
            sentence={lowerFirst(copy.subtitle)}
            tag={statusTag}
          />
          {awaitingNote}
        </>
      )}
      {isSwap ? (
        // A swap is one card about two shifts: each shift is its own panel,
        // and the swap disc straddles the seam between them.
        <View>
          <RequestShift
            date={request.requesterShiftDate}
            onPage={onPage}
            panel="seam-below"
            personName={copy.requesterShiftLabel}
            presentation={request.requesterPresentation}
            state={request.requesterState}
            todayDate={todayDate}
          />
          {/* A fixed strip between the panels owns the disc, so it sits on
              the seam whatever the panels' heights or the text size. */}
          <View pointerEvents="none" style={styles.swapSeam}>
            <View
              accessibilityLabel="Swap"
              accessibilityRole="image"
              style={[
                styles.swapArrow,
                onPage && styles.swapArrowOnPage,
                { backgroundColor: requestToneFill(banner.tone) },
              ]}
              testID="request-swap-disc"
            >
              <AppIcon color="#FFFFFF" name="trade" size={16} />
            </View>
          </View>
          <RequestShift
            date={request.targetShiftDate}
            onPage={onPage}
            panel="seam-above"
            personName={copy.targetShiftLabel}
            presentation={request.targetPresentation ?? null}
            state={request.targetState ?? null}
            todayDate={todayDate}
          />
        </View>
      ) : (
        <RequestShift
          absence={absence}
          date={request.requesterShiftDate}
          onPage={onPage}
          panel={onPage ? "solo" : undefined}
          personName={null}
          presentation={request.requesterPresentation}
          state={request.requesterState}
          struck={request.status === "approved" && absence != null}
          todayDate={todayDate}
        />
      )}
      {variant === "detail" ? (
        managerNote ? (
          <View style={styles.managerNote}>
            <Text style={styles.managerNoteHeading}>
              {request.adminName ? `Note from ${request.adminName}` : "Manager note"}
            </Text>
            <Text style={styles.managerNoteText}>{managerNote}</Text>
          </View>
        ) : null
      ) : adminNote ? (
        <Text style={styles.metaText}>{adminNote}</Text>
      ) : null}
      <RequestCardActions actions={actions} />
    </>
  );

  // Anywhere on the card opens the request; its buttons still do their own
  // job (owner, 2026-12-07). The header row stays the accessible way in, so
  // the card itself is hidden from screen readers and its buttons are not.
  return onOpen ? (
    <Pressable
      accessible={false}
      onPress={onOpen}
      style={({ pressed }) => [...cardStyle, pressed && styles.requestCardPressed]}
      testID="request-card"
    >
      {content}
    </Pressable>
  ) : (
    <View style={cardStyle}>{content}</View>
  );
}

/**
 * The page names the kind of request; who asked whom is one sentence under
 * it, as the card says it. Where it stands is the banner's to say.
 */
function describeRequestHeading(request: MobileShiftRequest, linkedEmployeeId: string | null) {
  const copy = describeShiftRequest(request, linkedEmployeeId);
  return {
    title: describeShiftRequestPill(request.type, "open").label,
    subtitle: `${copy.title} ${lowerFirst(copy.subtitle)}`,
  };
}

/** A call-off, or a cover request, trades the asker's shift for an absence. */
function describeRequestAbsence(
  request: MobileShiftRequest,
  linkedEmployeeId: string | null,
  absenceTypes: readonly { id: number; name?: string }[] | undefined,
): { label: string; covering: string | null } | null {
  const isCover =
    request.type === "pickup" && request.targetEmpId != null && request.parentRequestId == null;
  if (request.absenceTypeId == null || (request.type !== "calloff" && !isCover)) return null;
  const name = absenceTypes?.find((type) => type.id === request.absenceTypeId)?.name?.trim();
  const covering = isCover
    ? request.targetEmpId === linkedEmployeeId
      ? "you"
      : (request.targetName?.trim().split(/\s+/)[0] ?? null)
    : null;
  return { label: name ? `${name} absence` : "An absence", covering };
}

/**
 * One shift in a request card as a ticket: whose it is (only when the card
 * holds more than one person's shift), its day, the shift and its jobs, the
 * time and its focus area. A swap's two shifts are panels meeting at a seam.
 * Split shifts list their segments the way the open-shift card does.
 */
function RequestShift({
  absence = null,
  date,
  onPage = false,
  personName,
  presentation,
  panel,
  state,
  struck = false,
  todayDate,
}: {
  absence?: { label: string; covering: string | null } | null;
  struck?: boolean;
  onPage?: boolean;
  date: string | null;
  personName: string | null;
  presentation: ResolvedSchedulePresentation | null;
  state: ScheduleCellState | null;
  todayDate: string;
  panel?: "solo" | "seam-below" | "seam-above";
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const splitSegments = getSplitShiftSegmentsFromPresentation(presentation, state);
  const segments = presentation?.segments ?? [];
  // One pill per named job (the default shift job arrives unnamed and draws
  // nothing), the same chip the open-shift card uses, so colours match.
  const jobChips = segments
    .map((segment) => ({
      chip: buildJobChip(mobileColors, isDark, segment.jobName ?? null, segment),
      isMentored: segment.isMentored === true,
    }))
    .filter(({ chip, isMentored }) => chip != null || isMentored);
  const focusAreaName = getPresentationFocusAreaName(presentation);

  return (
    <RequestTicket
      onPage={onPage}
      absence={absence}
      struck={struck}
      chips={jobChips.map(({ chip, isMentored: segmentMentored }, index) => (
        <JobPill chip={chip} compact isMentored={segmentMentored} key={index} />
      ))}
      date={date}
      todayDate={todayDate}
      label={personName}
      meta={splitSegments.length > 1 ? null : focusAreaName}
      panel={panel}
      segments={
        splitSegments.length > 1 ? (
          <SplitShiftSegmentList
            renderSegmentChip={(segment) => (
              <JobPill
                chip={getSegmentJobChip(mobileColors, isDark, segment)}
                compact
                isMentored={segment.isMentored === true}
              />
            )}
            segments={splitSegments}
            variant="compact"
          />
        ) : undefined
      }
      time={getPresentationTimeRange(presentation, state, date)}
      title={getPresentationShiftLabel(presentation)}
    />
  );
}

// Exported for the first-run tour's live preview of the Available list.
export function OpenShiftCard({
  openShift,
  claim = null,
  todayDate = null,
  onOpen,
}: {
  openShift: MobileOpenShift;
  /** Claim on the card itself; a page or pane keeps it at its foot. */
  claim?: RequestCardAction | null;
  /** Fills the date tile blue on the day itself. */
  todayDate?: string | null;
  /** The closed list's card opens the open shift's page from anywhere on it. */
  onOpen?: () => void;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);
  const shiftLabel = getOpenShiftLabel(openShift);
  const focusAreaName = getOpenShiftFocusAreaName(openShift);
  const jobChip = getOpenShiftJobChip(mobileColors, isDark, openShift);
  const isMentored = hasMentoredSegments(openShift.presentation.segments);
  const timeRange = getOpenShiftTimeRange(openShift, { namesDays: true });
  const splitSegments = getSplitShiftSegmentsFromPresentation(
    openShift.presentation,
    openShift.state,
  );
  const volunteerBlockReason =
    openShift.canVolunteer === false
      ? (openShift.volunteerBlockReason ?? "You can't volunteer for this shift right now.")
      : null;

  const ticket = (
    <RequestTicket
      chips={
        splitSegments.length <= 1 && (jobChip || isMentored) ? (
          <JobPill chip={jobChip} compact isMentored={isMentored} />
        ) : null
      }
      date={openShift.date}
      todayDate={todayDate}
      meta={[splitSegments.length <= 1 ? focusAreaName : null, `${openShift.needed} needed`]
        .filter(Boolean)
        .join(" · ")}
      segments={
        splitSegments.length > 1 ? (
          <SplitShiftSegmentList
            renderSegmentChip={(segment) => (
              <JobPill
                chip={getSegmentJobChip(mobileColors, isDark, segment)}
                compact
                isMentored={segment.isMentored === true}
              />
            )}
            segments={splitSegments}
            variant="compact"
          />
        ) : undefined
      }
      time={timeRange}
      title={shiftLabel}
    />
  );
  const rest = (
    <>
      {volunteerBlockReason ? <Text style={styles.metaText}>{volunteerBlockReason}</Text> : null}
      {claim ? <RequestCardActions actions={[claim]} /> : null}
    </>
  );

  // Anywhere on the card opens the open shift's page; Claim still claims
  // (owner, 2026-12-07). The ticket is the accessible way in, so the card
  // itself is hidden from screen readers and Claim is not.
  return onOpen ? (
    <Pressable
      accessible={false}
      onPress={onOpen}
      style={({ pressed }) => [
        styles.requestCard,
        styles.ticketCard,
        pressed && styles.requestCardPressed,
      ]}
      testID="open-shift-card"
    >
      <Pressable
        accessibilityHint="Opens the open shift"
        accessibilityLabel={`Open ${shiftLabel}`}
        accessibilityRole="button"
        onPress={onOpen}
      >
        {ticket}
      </Pressable>
      {rest}
    </Pressable>
  ) : (
    <View style={[styles.requestCard, styles.ticketCard]}>
      {ticket}
      {rest}
    </View>
  );
}

function JobPill({
  chip,
  compact,
  isMentored = chip?.isMentored === true,
}: {
  chip: JobChip | null;
  compact?: boolean;
  isMentored?: boolean;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);
  if (!chip) {
    return isMentored ? <MentoredPill /> : null;
  }

  const accessibilityLabel = chip.eyebrowLabel
    ? `${chip.eyebrowLabel} ${chip.label}${isMentored ? " mentored assignment" : ""}`
    : `Job ${chip.label}${isMentored ? " mentored assignment" : ""}`;

  return (
    <View
      accessibilityLabel={accessibilityLabel}
      style={[
        styles.jobPill,
        compact && styles.jobPillCompact,
        { backgroundColor: chip.backgroundColor },
      ]}
    >
      {chip.eyebrowLabel ? (
        <View style={styles.jobPillTextStack}>
          <Text fit="compact" style={[styles.jobPillEyebrowText, { color: chip.textColor }]}>
            {chip.eyebrowLabel}
          </Text>
          <Text fit="compact" style={[styles.jobPillValueText, { color: chip.textColor }]}>
            {chip.label}
            {isMentored ? <Text style={{ color: chip.textColor }}> (Mentored)</Text> : null}
          </Text>
        </View>
      ) : (
        <View style={styles.jobPillInlineTextRow}>
          <Text fit="compact" style={[styles.jobPillText, { color: chip.textColor }]}>
            {chip.label}
          </Text>
          {isMentored ? (
            <Text
              fit="compact"
              style={[styles.jobPillMentoredInlineText, { color: chip.textColor }]}
            >
              (Mentored)
            </Text>
          ) : null}
        </View>
      )}
    </View>
  );
}
