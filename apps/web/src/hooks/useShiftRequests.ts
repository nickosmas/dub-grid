import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  describeShiftRequestBackOut,
  describeShiftRequestDeclined,
  describeShiftRequestSubmitted,
  isOwnShiftRequest,
  isRequestNeedingYou,
} from "@dubgrid/domain";
import { getIsoDateInTimeZone, resolveActiveShiftRequests } from "@dubgrid/schedule-core";
import { toast } from "sonner";
import * as Sentry from "@/lib/sentry";
import { queryKeys } from "@/lib/query-keys";
import {
  cancelShiftRequest,
  claimShiftRequest,
  createShiftRequest,
  fetchShiftRequests,
  resolveShiftRequest,
  respondToShiftRequest,
  volunteerForOpenShift,
  withdrawShiftRequestAnswer,
} from "@/features/schedule/client";
import type {
  ScheduleCellInput,
  ShiftRequest,
  ShiftRequestType,
  ShiftRequestStatus,
} from "@/types";

/** The longest a timer runs: past it, a browser fires at once. */
const MAX_TIMEOUT_MS = 2 ** 31 - 1;

/** Extract message from Error or Supabase error objects. */
function errMsg(err: unknown, fallback: string): string {
  const message =
    err instanceof Error
      ? err.message
      : err && typeof err === "object" && "message" in err
        ? (err as { message: string }).message
        : fallback;

  if (/already volunteered for this open shift/i.test(message)) {
    return "You already volunteered for this open shift.";
  }

  return message;
}

export interface ShiftRequestsOptions {
  /**
   * Fetch every status in the window rather than only open and
   * pending-approval ones. `requests` and the derived lists still hold only
   * the active ones; `allRequests` holds everything fetched. The dashboard
   * uses this so its activity feed and its pending-approvals count come from
   * one request instead of two for the same period.
   */
  includeAllStatuses?: boolean;
  /**
   * Called once an action publishes a change: an approval, or a create,
   * claim, volunteer or accept the server approved at once. The schedule
   * grid holds its own copy of the published days and reloads it here.
   */
  onScheduleChanged?: () => void;
  /** A Gridmaster acting as someone approves nothing on the spot. */
  impersonating?: boolean;
}

export interface ShiftRequestsData {
  /** Everything the last fetch returned, before any activity filtering. */
  allRequests: ShiftRequest[];
  /** All requests for the org (filtered by active statuses by default). */
  requests: ShiftRequest[];
  /** Open shifts anyone may claim; a cover asked of one person is in theirs. */
  openPickups: ShiftRequest[];
  /** Requests involving the current employee (as requester or target). */
  myRequests: ShiftRequest[];
  /** Requests awaiting admin approval. */
  pendingApproval: ShiftRequest[];
  /** Count of actionable items (swap proposals for me + pending approvals for admins). */
  badgeCount: number;
  loading: boolean;
  /** Error message from the last fetch attempt, or null if successful. */
  error: string | null;
  /** Refetch all requests. */
  refetch: () => Promise<void>;
  /** Create a new pickup, swap, or calloff request. */
  create: (
    type: ShiftRequestType,
    requesterEmpId: string,
    requesterShiftDate: string,
    targetEmpId?: string,
    targetShiftDate?: string,
    absenceTypeId?: number,
    requesterSegmentIndex?: number,
    targetSegmentIndex?: number,
  ) => Promise<string | null>;
  /** Claim an open pickup request. */
  claim: (requestId: string, claimerEmpId: string) => Promise<boolean>;
  /** Accept or decline a swap proposal. */
  respond: (requestId: string, empId: string, accept: boolean) => Promise<boolean>;
  /** Take back a claim or an acceptance a manager hasn't decided yet. */
  backOut: (requestId: string, empId: string) => Promise<boolean>;
  /** Admin: approve or decline a pending request. */
  resolve: (requestId: string, approved: boolean, note?: string) => Promise<boolean>;
  /** Volunteer for a coverage-gap open shift. */
  volunteer: (
    empId: string,
    shiftDate: string,
    input: ScheduleCellInput,
    focusAreaId: number,
  ) => Promise<boolean>;
  /** Cancel your own request. */
  cancel: (requestId: string, empId: string, note?: string) => Promise<boolean>;
}

/** A label map as a stable string, so a query key changes with its labels rather than its identity. */
export function serializeLabelMap(map: Map<number, string>): string {
  return JSON.stringify([...map.entries()].sort((a, b) => a[0] - b[0]));
}

/** Shared with the sign-in prefetch so both read one cache entry. */
export function shiftRequestsQueryKey(
  orgId: string,
  startDate: string | null,
  endDate: string | null,
  includeAllStatuses: boolean,
  assignmentLabelMapKey: string,
) {
  return [
    ...queryKeys.shiftRequests.all(orgId),
    startDate ?? "",
    endDate ?? "",
    includeAllStatuses ? "all" : "active",
    assignmentLabelMapKey,
  ] as const;
}

export function useShiftRequests(
  orgId: string | null,
  assignmentLabelMap: Map<number, string>,
  currentEmpId: string | null,
  canApprove: boolean,
  timeZone?: string | null,
  // Optional — omit for the org-wide/unbounded fetch the schedule page needs
  // (a scheduler reviewing requests shouldn't have older ones disappear).
  // The dashboard passes its selected period so Pending Approvals matches
  // mobile's period-scoped behavior instead of showing every open-ended
  // request in the org regardless of the period toggle.
  dateRange?: { startDate: string; endDate: string } | null,
  options?: ShiftRequestsOptions,
): ShiftRequestsData {
  const queryClient = useQueryClient();
  const [now, setNow] = useState(() => Date.now());
  const includeAllStatuses = options?.includeAllStatuses === true;
  const impersonating = options?.impersonating === true;
  const onScheduleChangedRef = useRef(options?.onScheduleChanged);
  onScheduleChangedRef.current = options?.onScheduleChanged;
  const scheduleChanged = useCallback((published: boolean) => {
    if (published) onScheduleChangedRef.current?.();
  }, []);

  // Stabilize the Map reference: serialize to a string key so the query key
  // doesn't change identity every render (Map is compared by reference).
  const assignmentLabelMapKey = useMemo(
    () => serializeLabelMap(assignmentLabelMap),
    [assignmentLabelMap],
  );
  const assignmentLabelMapRef = useRef(assignmentLabelMap);
  assignmentLabelMapRef.current = assignmentLabelMap;
  const dateRangeStart = dateRange?.startDate ?? null;
  const dateRangeEnd = dateRange?.endDate ?? null;

  // Lives in react-query under the org's shiftRequests prefix, which is what
  // the shared org realtime channel (useOrgRealtimeInvalidation, mounted by
  // useOrganizationData) invalidates on every shift_requests row change.
  // This hook used to open its own raw channel per mount on top of that,
  // reintroducing the per-hook-channel problem the shared helper exists to
  // fix (build plan item 29).
  const query = useQuery({
    queryKey: shiftRequestsQueryKey(
      orgId ?? "none",
      dateRangeStart,
      dateRangeEnd,
      includeAllStatuses,
      assignmentLabelMapKey,
    ),
    queryFn: () =>
      fetchShiftRequests(orgId!, assignmentLabelMapRef.current, {
        ...(includeAllStatuses
          ? {}
          : { status: ["open", "pending_approval"] as ShiftRequestStatus[] }),
        ...(dateRangeStart && dateRangeEnd
          ? { startDate: dateRangeStart, endDate: dateRangeEnd }
          : {}),
      }),
    enabled: Boolean(orgId),
    staleTime: 15_000,
  });

  const requests = useMemo(() => (orgId ? (query.data ?? []) : []), [orgId, query.data]);
  const loading = Boolean(orgId) && query.isPending;
  const error = query.error
    ? errMsg(query.error, "We couldn't load shift requests. Try again.")
    : null;

  useEffect(() => {
    if (query.error) Sentry.captureException(query.error);
  }, [query.error]);

  const fetchRequests = useCallback(async () => {
    if (!orgId) return;
    await query.refetch();
  }, [orgId, query]);

  useEffect(() => {
    const expiryTimes = requests
      .filter((r) => !["expired", "cancelled", "approved", "rejected"].includes(r.status))
      .map((r) => Date.parse(r.expiresAt))
      .filter((ms) => ms > Date.now());

    if (expiryTimes.length === 0) return undefined;

    const nextExpiry = Math.min(...expiryTimes);
    const timeout = window.setTimeout(
      () => setNow(Date.now()),
      Math.min(Math.max(0, nextExpiry - Date.now() + 50), MAX_TIMEOUT_MS),
    );

    return () => {
      window.clearTimeout(timeout);
    };
  }, [requests]);

  useEffect(() => {
    const todayDate = getIsoDateInTimeZone(new Date(), timeZone);
    const hasSameDayActiveRequest = requests.some((request) => {
      if (["expired", "cancelled", "approved", "rejected"].includes(request.status)) {
        return false;
      }

      return (
        request.requesterShiftDate === todayDate ||
        (request.type === "swap" && request.targetShiftDate === todayDate)
      );
    });

    if (!hasSameDayActiveRequest) {
      return undefined;
    }

    // Keep the previous `now` unless the tick drops a request: a new value
    // re-renders the whole host page (the Schedule) every 30 seconds (F-170).
    // Time only removes requests from the active set, so equal counts mean
    // the same set.
    const interval = window.setInterval(() => {
      const next = Date.now();
      setNow((previous) =>
        resolveActiveShiftRequests(requests, new Date(previous), timeZone).length ===
        resolveActiveShiftRequests(requests, new Date(next), timeZone).length
          ? previous
          : next,
      );
    }, 30_000);
    return () => {
      window.clearInterval(interval);
    };
  }, [requests, timeZone]);

  // Filter expired at read time: must be a non-terminal status AND not past expiry.
  // Memoized so consumers get a stable array reference when the underlying data hasn't changed.
  const activeRequests = useMemo(
    () => resolveActiveShiftRequests(requests, new Date(now), timeZone),
    [requests, now, timeZone],
  );

  // Invalidate the whole org prefix rather than refetch just this query, so
  // a sibling instance (the dashboard's all-status window next to the
  // schedule page's active list) refreshes from the same mutation.
  const refetchAfterMutation = useCallback(async () => {
    if (!orgId) return;
    try {
      await queryClient.invalidateQueries({ queryKey: queryKeys.shiftRequests.all(orgId) });
    } catch (err) {
      Sentry.captureException(err);
    }
  }, [orgId, queryClient]);

  // A refusal usually means someone got there first, so the list is out of date.
  const refused = useCallback(
    async (err: unknown, fallback: string) => {
      toast.error(errMsg(err, fallback));
      await refetchAfterMutation();
    },
    [refetchAfterMutation],
  );

  const openPickups = useMemo(
    () =>
      activeRequests.filter(
        (r) =>
          r.type === "pickup" &&
          r.status === "open" &&
          r.requesterEmpId !== currentEmpId &&
          r.targetEmpId == null,
      ),
    [activeRequests, currentEmpId],
  );

  const myRequests = useMemo(
    () =>
      currentEmpId
        ? activeRequests.filter(
            (r) => isOwnShiftRequest(r, currentEmpId) || r.targetEmpId === currentEmpId,
          )
        : [],
    [activeRequests, currentEmpId],
  );

  const pendingApproval = useMemo(
    () => activeRequests.filter((r) => r.status === "pending_approval"),
    [activeRequests],
  );

  // Badge count: the board's Needs you, what waits on your own answer.
  const badgeCount = useMemo(
    () =>
      activeRequests.filter((r) => isRequestNeedingYou(r, { employeeId: currentEmpId, canApprove }))
        .length,
    [activeRequests, currentEmpId, canApprove],
  );

  const showSubmitted = useCallback(
    (submission: Parameters<typeof describeShiftRequestSubmitted>[0], autoApproved: boolean) => {
      const copy = describeShiftRequestSubmitted(submission, {
        autoApproved,
        viewerCanApprove: canApprove && !impersonating,
      });
      toast.success(copy.title, { description: copy.message });
    },
    [canApprove, impersonating],
  );

  const create = useCallback(
    async (
      type: ShiftRequestType,
      requesterEmpId: string,
      requesterShiftDate: string,
      targetEmpId?: string,
      targetShiftDate?: string,
      absenceTypeId?: number,
      requesterSegmentIndex?: number,
      targetSegmentIndex?: number,
    ): Promise<string | null> => {
      if (!orgId) return null;
      try {
        const { requestId, autoApproved } = await createShiftRequest(
          orgId,
          type,
          requesterEmpId,
          requesterShiftDate,
          targetEmpId,
          targetShiftDate,
          absenceTypeId,
          requesterSegmentIndex,
          targetSegmentIndex,
        );
        showSubmitted({ action: "created", type, targeted: targetEmpId != null }, autoApproved);
        // The server route already dispatches shift_request_created via
        // dispatchNotificationEvent; queuing it again here double-sent every
        // request's notification.
        await refetchAfterMutation();
        scheduleChanged(autoApproved);
        return requestId;
      } catch (err: unknown) {
        await refused(err, "We couldn't send your request. Try again.");
        return null;
      }
    },
    [orgId, refetchAfterMutation, refused, scheduleChanged, showSubmitted],
  );

  const claim = useCallback(
    async (requestId: string, claimerEmpId: string): Promise<boolean> => {
      if (!orgId) return false;
      try {
        const { autoApproved } = await claimShiftRequest(requestId, claimerEmpId, orgId);
        showSubmitted({ action: "claimed" }, autoApproved);
        // Server route already dispatches shift_request_claimed.
        await refetchAfterMutation();
        scheduleChanged(autoApproved);
        return true;
      } catch (err: unknown) {
        await refused(err, "We couldn't claim that shift. Try again.");
        return false;
      }
    },
    [orgId, refetchAfterMutation, refused, scheduleChanged, showSubmitted],
  );

  const volunteer = useCallback(
    async (
      empId: string,
      shiftDate: string,
      input: ScheduleCellInput,
      focusAreaId: number,
    ): Promise<boolean> => {
      if (!orgId) return false;
      try {
        const { autoApproved } = await volunteerForOpenShift(
          orgId,
          empId,
          shiftDate,
          input,
          focusAreaId,
        );
        showSubmitted({ action: "claimed" }, autoApproved);
        // Server route already dispatches shift_request_created.
        await refetchAfterMutation();
        scheduleChanged(autoApproved);
        return true;
      } catch (err: unknown) {
        await refused(err, "We couldn't volunteer you for that shift. Try again.");
        return false;
      }
    },
    [orgId, refetchAfterMutation, refused, scheduleChanged, showSubmitted],
  );

  const respond = useCallback(
    async (requestId: string, empId: string, accept: boolean): Promise<boolean> => {
      if (!orgId) return false;
      try {
        const requestType = requests.find((request) => request.id === requestId)?.type;
        const answeredType =
          requestType === "swap" || requestType === "pickup" ? requestType : null;
        const { autoApproved } = await respondToShiftRequest(requestId, empId, accept, orgId);
        if (accept) {
          showSubmitted({ action: "accepted", type: answeredType }, autoApproved);
        } else {
          const copy = describeShiftRequestDeclined(answeredType);
          toast.success(copy.title, { description: copy.message });
        }
        await refetchAfterMutation();
        scheduleChanged(accept && autoApproved);
        return true;
      } catch (err: unknown) {
        await refused(err, "We couldn't send your answer. Try again.");
        return false;
      }
    },
    [orgId, refetchAfterMutation, refused, requests, scheduleChanged, showSubmitted],
  );

  const backOut = useCallback(
    async (requestId: string, empId: string): Promise<boolean> => {
      if (!orgId) return false;
      try {
        const request = requests.find((candidate) => candidate.id === requestId);
        await withdrawShiftRequestAnswer(requestId, empId, orgId);
        if (request) {
          const { done } = describeShiftRequestBackOut(request);
          toast.success(done.title, { description: done.message });
        } else {
          toast.success("You backed out");
        }
        await refetchAfterMutation();
        return true;
      } catch (err: unknown) {
        await refused(err, "We couldn't take back your answer. Try again.");
        return false;
      }
    },
    [orgId, refetchAfterMutation, refused, requests],
  );

  const resolve = useCallback(
    async (requestId: string, approved: boolean, note?: string): Promise<boolean> => {
      if (!orgId) return false;
      try {
        await resolveShiftRequest(requestId, approved, note, orgId);
        toast.success(approved ? "Request approved" : "Request declined");
        // Server route already dispatches shift_request_resolved.
        await refetchAfterMutation();
        scheduleChanged(approved);
        return true;
      } catch (err: unknown) {
        await refused(err, "We couldn't update that request. Try again.");
        return false;
      }
    },
    [orgId, refetchAfterMutation, refused, scheduleChanged],
  );

  const cancel = useCallback(
    async (requestId: string, empId: string, note?: string): Promise<boolean> => {
      if (!orgId) return false;
      try {
        await cancelShiftRequest(requestId, empId, orgId, note);
        toast.success("Request canceled");
        await refetchAfterMutation();
        return true;
      } catch (err: unknown) {
        await refused(err, "We couldn't cancel that request. Try again.");
        return false;
      }
    },
    [orgId, refetchAfterMutation, refused],
  );

  return {
    allRequests: requests,
    requests: activeRequests,
    openPickups,
    myRequests,
    pendingApproval,
    badgeCount,
    loading,
    error,
    refetch: fetchRequests,
    create,
    claim,
    volunteer,
    respond,
    backOut,
    resolve,
    cancel,
  };
}
