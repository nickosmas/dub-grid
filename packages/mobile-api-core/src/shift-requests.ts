import { normalizeMobileScheduleRange, type MobileScheduleQuery } from "@dubgrid/contracts";
import type {
  MobileBootstrapResponse,
  MobileCreateShiftRequestBody,
  MobileOpenShift,
  MobileScheduleEntry,
  MobileShiftRequest,
  MobileShiftRequestHistoryCursor,
  MobileShiftRequestHistoryResponse,
  MobileUpdateShiftRequestBody,
} from "@dubgrid/contracts";
import { toShiftRequestDraftCell, type ShiftRequestDraftCellRow } from "@dubgrid/domain";
import {
  hasShiftRequestStarted,
  timesOverlap,
  type NamedRequestWorkLimitPerson,
  type TimeRange,
} from "@dubgrid/schedule-core";
import type { SupabaseClient } from "@supabase/supabase-js";

type MobileShiftRequestEmployee = NonNullable<MobileBootstrapResponse["linkedEmployee"]>;

export type MobileShiftRequestsContext = {
  currentOrg: {
    id: string;
    timezone?: string | null;
    openShiftVisibility?: { calloff: "hidden" | "matched" | "always" } | null;
  };
  permissions: {
    canEditShifts: boolean;
    canManageEmployees: boolean;
    canApproveShiftRequests: boolean;
  };
  serviceClient: SupabaseClient;
  user: {
    id: string;
  };
  userClient: SupabaseClient;
};

type FetchLinkedEmployeeForUser<TEmployee extends MobileShiftRequestEmployee> = (
  serviceClient: SupabaseClient,
  orgId: string,
  userId: string,
) => Promise<TEmployee | null>;

type FetchMobileShiftRequests = (
  serviceClient: SupabaseClient,
  input: {
    orgId: string;
    employeeId?: string;
    includeOpenPickupRequests: boolean;
    startDate?: string;
    endDate?: string;
  },
) => Promise<MobileShiftRequest[]>;

type FetchMobileShiftRequestHistory = (
  serviceClient: SupabaseClient,
  input: {
    orgId: string;
    employeeId?: string;
    limit: number;
    cursor?: MobileShiftRequestHistoryCursor | null;
    search?: string;
    outcome?: "approved" | "not_approved";
    requestId?: string;
  },
) => Promise<MobileShiftRequestHistoryResponse>;

type FetchMobileOpenShifts<TEmployee extends MobileShiftRequestEmployee> = (
  serviceClient: SupabaseClient,
  input: {
    orgId: string;
    employee?: TEmployee;
    startDate?: string;
    endDate?: string;
    showAll?: boolean;
    timeZone?: string | null;
    includeDrafts?: boolean;
  },
) => Promise<MobileOpenShift[]>;

type FetchMobileScheduleEntries = (
  serviceClient: SupabaseClient,
  input: {
    orgId: string;
    employeeId?: string;
    startDate: string;
    endDate: string;
  },
) => Promise<MobileScheduleEntry[]>;

type ShiftRequestNotificationEvent =
  | {
      action: "shift_request_created";
      orgId: string;
      requestId: string;
      requestType: "pickup" | "swap" | "calloff";
    }
  | {
      action: "shift_request_claimed";
      orgId: string;
      requestId: string;
      requestType: "pickup";
    }
  | {
      action: "shift_request_responded";
      orgId: string;
      requestId: string;
      requestType: "pickup" | "swap" | "calloff";
      accepted: boolean;
    }
  | {
      action: "shift_request_withdrawn";
      orgId: string;
      requestId: string;
      withdrawnEmpId: string;
    }
  | {
      action: "shift_request_resolved";
      orgId: string;
      requestId: string;
      requestType: "pickup" | "swap" | "calloff";
      approved: boolean;
      adminNote?: string;
      autoApproved?: boolean;
      previousTargetEmpId?: string | null;
    }
  | {
      action: "shift_request_cancelled";
      orgId: string;
      requestId: string;
      adminNote?: string;
    };

// The dispatcher may return a structured result (e.g. { success, error }) or
// void — this package awaits but doesn't inspect the result, so the contract
// is widened to `unknown` to accept either shape. Callers that DO want to
// inspect the result can do so at their own type boundary.
type DispatchShiftRequestNotificationEvent = (
  actorUserId: string,
  event: ShiftRequestNotificationEvent,
) => Promise<unknown>;

export type MobileShiftRequestSettlement =
  | {
      autoApproved: false;
      reason: "skipped" | "not_pending" | "no_approver" | "error";
      error?: string;
    }
  | { autoApproved: true; approverUserId: string; adminNote: string };

/** `settleShiftRequestAfterTransition` from data-access, injected like the dispatcher. */
type SettleShiftRequest = (input: {
  userClient: SupabaseClient;
  serviceClient: SupabaseClient;
  requestId: string;
}) => Promise<MobileShiftRequestSettlement>;

type MobileShiftRequestTransitionDeps = {
  dispatchNotificationEvent: DispatchShiftRequestNotificationEvent;
  settleShiftRequestAfterTransition: SettleShiftRequest;
};

/**
 * After a request enters pending_approval: an approver party settles it on
 * the spot and the other party hears about the approval; otherwise the
 * transition event reaches the approvers as before. Mobile never
 * impersonates, so nothing is skipped here.
 */
async function settleOrNotify(
  auth: MobileShiftRequestsContext,
  requestId: string,
  requestType: "pickup" | "swap" | "calloff",
  transitionEvent: ShiftRequestNotificationEvent,
  deps: MobileShiftRequestTransitionDeps,
): Promise<{ autoApproved: boolean }> {
  const settlement = await deps.settleShiftRequestAfterTransition({
    userClient: auth.userClient,
    serviceClient: auth.serviceClient,
    requestId,
  });

  if (settlement.autoApproved) {
    await deps.dispatchNotificationEvent(auth.user.id, {
      action: "shift_request_resolved",
      orgId: auth.currentOrg.id,
      requestId,
      requestType,
      approved: true,
      adminNote: settlement.adminNote,
      autoApproved: true,
    });
    return { autoApproved: true };
  }

  await deps.dispatchNotificationEvent(auth.user.id, transitionEvent);
  return { autoApproved: false };
}

type MobileShiftRequestsResponse = {
  requests: MobileShiftRequest[];
  openShifts: MobileOpenShift[];
};

function resolveMobileShiftRequestRange(
  startDate?: string,
  endDate?: string,
): { startDate: string; endDate: string } {
  return normalizeMobileScheduleRange({
    ...(startDate ? { startDate } : {}),
    ...(endDate ? { endDate } : {}),
  } as MobileScheduleQuery);
}

function toTimeRange(
  start: string | null | undefined,
  end: string | null | undefined,
): TimeRange | null {
  const normalizedStart = start?.slice(0, 5) ?? null;
  const normalizedEnd = end?.slice(0, 5) ?? null;

  if (!normalizedStart || !normalizedEnd) {
    return null;
  }

  return {
    start: normalizedStart,
    end: normalizedEnd,
  };
}

function getScheduleEntryTimeRanges(entry: MobileScheduleEntry): TimeRange[] {
  if (entry.state.kind === "absence") {
    return [];
  }

  const segmentRanges = entry.presentation.segments.flatMap((segment) => {
    const range = toTimeRange(
      segment.startTime ?? segment.shiftStartTime ?? null,
      segment.endTime ?? segment.shiftEndTime ?? null,
    );
    return range ? [range] : [];
  });

  if (segmentRanges.length > 0) {
    return segmentRanges;
  }

  const presentationRange = toTimeRange(entry.presentation.startTime, entry.presentation.endTime);

  return presentationRange ? [presentationRange] : [];
}

function getRequestTimeRanges(request: MobileShiftRequest): TimeRange[] {
  const segments = request.requesterPresentation?.segments ?? [];
  const segmentRanges = segments.flatMap((segment) => {
    const range = toTimeRange(
      segment.startTime ?? segment.shiftStartTime ?? null,
      segment.endTime ?? segment.shiftEndTime ?? null,
    );
    return range ? [range] : [];
  });

  if (segmentRanges.length > 0) {
    return segmentRanges;
  }

  const presentationRange = toTimeRange(
    request.requesterPresentation?.startTime ?? null,
    request.requesterPresentation?.endTime ?? null,
  );

  if (presentationRange) {
    return [presentationRange];
  }

  const stateRange = toTimeRange(
    request.requesterState?.customStartTime ?? null,
    request.requesterState?.customEndTime ?? null,
  );

  return stateRange ? [stateRange] : [];
}

function buildScheduleRangesByDate(entries: MobileScheduleEntry[]): Map<string, TimeRange[]> {
  const rangesByDate = new Map<string, TimeRange[]>();

  for (const entry of entries) {
    const ranges = getScheduleEntryTimeRanges(entry);

    if (ranges.length === 0) {
      continue;
    }

    const currentRanges = rangesByDate.get(entry.date) ?? [];
    currentRanges.push(...ranges);
    rangesByDate.set(entry.date, currentRanges);
  }

  return rangesByDate;
}

function filterAvailableOpenPickupRequests(input: {
  linkedEmployeeId: string;
  requests: MobileShiftRequest[];
  scheduleEntries: MobileScheduleEntry[];
  timeZone?: string | null;
}): MobileShiftRequest[] {
  const scheduleRangesByDate = buildScheduleRangesByDate(input.scheduleEntries);
  const now = new Date();

  return input.requests.filter((request) => {
    if (
      request.type !== "pickup" ||
      request.status !== "open" ||
      request.requesterEmpId === input.linkedEmployeeId
    ) {
      return true;
    }

    if (request.targetEmpId != null && request.targetEmpId !== input.linkedEmployeeId) {
      return false;
    }

    if (hasShiftRequestStarted(request, now, input.timeZone)) {
      return false;
    }

    return !timesOverlap(
      scheduleRangesByDate.get(request.requesterShiftDate) ?? [],
      getRequestTimeRanges(request),
    );
  });
}

export async function loadMobileShiftRequestsPayload<TEmployee extends MobileShiftRequestEmployee>(
  auth: MobileShiftRequestsContext,
  input: { startDate?: string; endDate?: string },
  deps: {
    fetchLinkedEmployeeForUser: FetchLinkedEmployeeForUser<TEmployee>;
    fetchMobileOpenShifts: FetchMobileOpenShifts<TEmployee>;
    fetchMobileScheduleEntries: FetchMobileScheduleEntries;
    fetchMobileShiftRequests: FetchMobileShiftRequests;
    /** Who approving each request would put over a work limit (60c); absent leaves them unchecked. */
    loadRequestsWorkLimits?: LoadRequestsWorkLimits;
  },
): Promise<MobileShiftRequestsResponse> {
  const linkedEmployee = await deps.fetchLinkedEmployeeForUser(
    auth.serviceClient,
    auth.currentOrg.id,
    auth.user.id,
  );

  const canViewAllRequests =
    auth.permissions.canApproveShiftRequests ||
    auth.permissions.canEditShifts ||
    auth.permissions.canManageEmployees;

  if (!canViewAllRequests && !linkedEmployee) {
    return { requests: [], openShifts: [] };
  }

  const employeeId = canViewAllRequests ? undefined : linkedEmployee?.id;
  const requestRange = resolveMobileShiftRequestRange(input.startDate, input.endDate);

  // No end date: a request awaiting someone stays listed however far ahead
  // its day is, or it could be neither answered nor cancelled on the phone.
  // Only open pickups keep the range, below, which their availability check
  // covers.
  const [fetchedRequests, openShifts, availabilityEntries] = await Promise.all([
    deps.fetchMobileShiftRequests(auth.serviceClient, {
      orgId: auth.currentOrg.id,
      employeeId,
      includeOpenPickupRequests: !canViewAllRequests,
      ...(input.startDate ? { startDate: input.startDate } : {}),
    }),
    linkedEmployee || canViewAllRequests
      ? deps.fetchMobileOpenShifts(auth.serviceClient, {
          orgId: auth.currentOrg.id,
          ...(linkedEmployee ? { employee: linkedEmployee } : {}),
          showAll: canViewAllRequests,
          // Unpublished edits are the scheduler's, so only someone who can
          // edit shifts sees the gaps they leave.
          includeDrafts: auth.permissions.canEditShifts,
          timeZone: auth.currentOrg.timezone ?? null,
          ...(input.startDate ? { startDate: input.startDate } : {}),
          ...(input.endDate ? { endDate: input.endDate } : {}),
        })
      : Promise.resolve([]),
    employeeId
      ? deps.fetchMobileScheduleEntries(auth.serviceClient, {
          orgId: auth.currentOrg.id,
          employeeId,
          startDate: requestRange.startDate,
          endDate: requestRange.endDate,
        })
      : Promise.resolve([]),
  ]);

  // Settings can keep the shifts call-offs leave to whoever staffs the schedule.
  const hidesCalloffShifts =
    auth.currentOrg.openShiftVisibility?.calloff === "hidden" &&
    !auth.permissions.canEditShifts &&
    !auth.permissions.canManageEmployees;
  const requests = fetchedRequests.filter((request) => {
    if (hidesCalloffShifts && request.parentRequestId != null && request.status === "open") {
      return false;
    }
    return (
      !employeeId ||
      request.requesterEmpId === employeeId ||
      request.targetEmpId === employeeId ||
      request.requesterShiftDate <= requestRange.endDate
    );
  });

  return {
    requests:
      employeeId && !canViewAllRequests
        ? filterAvailableOpenPickupRequests({
            linkedEmployeeId: employeeId,
            requests,
            scheduleEntries: availabilityEntries,
            timeZone: auth.currentOrg.timezone ?? null,
          })
        : await withApprovalChecks(auth, requests, deps.loadRequestsWorkLimits),
    openShifts,
  };
}

type LoadRequestsWorkLimits = (
  serviceClient: SupabaseClient,
  orgId: string,
  requestIds: string[],
) => Promise<Map<string, NamedRequestWorkLimitPerson[]>>;

/**
 * Approving publishes at once and replaces the earlier drafts of the days it
 * publishes, and it may put the person who gets the shift over a work limit
 * (60c), so an approver is warned about both first. Only an approver can ask,
 * and only a request awaiting approval has anything to approve. A failed
 * work-limit check is null, which warns about nothing.
 */
async function withApprovalChecks(
  auth: MobileShiftRequestsContext,
  requests: MobileShiftRequest[],
  loadRequestsWorkLimits: LoadRequestsWorkLimits | undefined,
): Promise<MobileShiftRequest[]> {
  if (!auth.permissions.canApproveShiftRequests) return requests;
  const pendingIds = requests
    .filter((request) => request.status === "pending_approval")
    .map((request) => request.id);
  const workLimitsLookup =
    loadRequestsWorkLimits && pendingIds.length > 0
      ? loadRequestsWorkLimits(auth.serviceClient, auth.currentOrg.id, pendingIds).catch(() => null)
      : Promise.resolve(undefined);
  const [withCells, workLimits] = await Promise.all([
    Promise.all(
      requests.map(async (request) => {
        if (request.status !== "pending_approval") return request;
        const { data, error } = await auth.userClient.rpc("shift_request_draft_cells", {
          p_request_id: request.id,
        });
        const draftCells = error
          ? null
          : ((data ?? []) as ShiftRequestDraftCellRow[]).map(toShiftRequestDraftCell);
        return { ...request, draftCells };
      }),
    ),
    workLimitsLookup,
  ]);
  if (workLimits === undefined) return withCells;
  return withCells.map((request) =>
    request.status === "pending_approval"
      ? { ...request, workLimits: workLimits ? (workLimits.get(request.id) ?? []) : null }
      : request,
  );
}

export async function loadMobileShiftRequestHistoryPayload<
  TEmployee extends MobileShiftRequestEmployee,
>(
  auth: MobileShiftRequestsContext,
  input: {
    limit?: number;
    cursorCreatedAt?: string;
    cursorId?: string;
    search?: string;
    outcome?: "approved" | "not_approved";
    requestId?: string;
  },
  deps: {
    fetchLinkedEmployeeForUser: FetchLinkedEmployeeForUser<TEmployee>;
    fetchMobileShiftRequestHistory: FetchMobileShiftRequestHistory;
  },
): Promise<MobileShiftRequestHistoryResponse> {
  const linkedEmployee = await deps.fetchLinkedEmployeeForUser(
    auth.serviceClient,
    auth.currentOrg.id,
    auth.user.id,
  );
  const canViewAllRequests =
    auth.permissions.canApproveShiftRequests ||
    auth.permissions.canEditShifts ||
    auth.permissions.canManageEmployees;

  if (!canViewAllRequests && !linkedEmployee) {
    return { requests: [], nextCursor: null };
  }

  return deps.fetchMobileShiftRequestHistory(auth.serviceClient, {
    orgId: auth.currentOrg.id,
    ...(!canViewAllRequests && linkedEmployee ? { employeeId: linkedEmployee.id } : {}),
    limit: input.limit ?? 25,
    ...(input.search ? { search: input.search } : {}),
    ...(input.outcome ? { outcome: input.outcome } : {}),
    ...(input.requestId ? { requestId: input.requestId } : {}),
    ...(input.cursorCreatedAt && input.cursorId
      ? { cursor: { createdAt: input.cursorCreatedAt, id: input.cursorId } }
      : {}),
  });
}

export async function createMobileShiftRequest(
  auth: MobileShiftRequestsContext,
  data: MobileCreateShiftRequestBody,
  deps: MobileShiftRequestTransitionDeps,
): Promise<{ requestId: string; autoApproved: boolean }> {
  const { data: requestId, error } = await auth.userClient.rpc("create_shift_request", {
    p_org_id: auth.currentOrg.id,
    p_type: data.type,
    p_requester_emp_id: data.requesterEmpId,
    p_requester_shift_date: data.requesterShiftDate,
    p_target_emp_id: data.targetEmpId ?? null,
    p_target_shift_date: data.targetShiftDate ?? null,
    p_absence_type_id: data.absenceTypeId ?? null,
    p_requester_segment_index: data.requesterSegmentIndex ?? null,
    p_target_segment_index: data.targetSegmentIndex ?? null,
  });

  if (error || !requestId) {
    throw error ?? new Error("We couldn't send your request. Try again.");
  }

  const { autoApproved } = await settleOrNotify(
    auth,
    requestId as string,
    data.type,
    {
      action: "shift_request_created",
      orgId: auth.currentOrg.id,
      requestId: requestId as string,
      requestType: data.type,
    },
    deps,
  );

  return {
    requestId: requestId as string,
    autoApproved,
  };
}

export async function updateMobileShiftRequest(
  auth: MobileShiftRequestsContext,
  requestId: string,
  data: MobileUpdateShiftRequestBody,
  deps: MobileShiftRequestTransitionDeps,
): Promise<{ autoApproved: boolean }> {
  switch (data.action) {
    case "claim": {
      const { error } = await auth.userClient.rpc("claim_shift_request", {
        p_request_id: requestId,
        p_claimer_emp_id: data.claimerEmpId,
      });
      if (error) {
        throw error;
      }

      return settleOrNotify(
        auth,
        requestId,
        "pickup",
        {
          action: "shift_request_claimed",
          orgId: auth.currentOrg.id,
          requestId,
          requestType: "pickup",
        },
        deps,
      );
    }

    case "respond": {
      const { error } = await auth.userClient.rpc("respond_to_shift_request", {
        p_request_id: requestId,
        p_emp_id: data.empId,
        p_accept: data.accept,
      });
      if (error) {
        throw error;
      }

      const { data: requestRow } = await auth.serviceClient
        .from("shift_requests")
        .select("type")
        .eq("id", requestId)
        .single();

      const requestType = (requestRow?.type as "pickup" | "swap" | "calloff" | undefined) ?? "swap";
      const respondedEvent = {
        action: "shift_request_responded",
        orgId: auth.currentOrg.id,
        requestId,
        requestType,
        accepted: data.accept,
      } as const;
      if (!data.accept) {
        await deps.dispatchNotificationEvent(auth.user.id, respondedEvent);
        return { autoApproved: false };
      }

      return settleOrNotify(auth, requestId, requestType, respondedEvent, deps);
    }

    case "withdraw": {
      const { error } = await auth.userClient.rpc("withdraw_shift_request_answer", {
        p_request_id: requestId,
        p_emp_id: data.empId,
      });
      if (error) {
        throw error;
      }

      await deps.dispatchNotificationEvent(auth.user.id, {
        action: "shift_request_withdrawn",
        orgId: auth.currentOrg.id,
        requestId,
        withdrawnEmpId: data.empId,
      });
      return { autoApproved: false };
    }

    case "resolve": {
      // Declining a claim clears who made it, so they are read first: they
      // still have to hear about it.
      const { data: before } = await auth.serviceClient
        .from("shift_requests")
        .select("target_emp_id")
        .eq("id", requestId)
        .eq("org_id", auth.currentOrg.id)
        .maybeSingle();
      const { error } = await auth.userClient.rpc("resolve_shift_request", {
        p_request_id: requestId,
        p_approved: data.approved,
        p_note: data.note ?? null,
      });
      if (error) {
        throw error;
      }

      const { data: requestRow } = await auth.serviceClient
        .from("shift_requests")
        .select("type")
        .eq("id", requestId)
        .single();

      await deps.dispatchNotificationEvent(auth.user.id, {
        action: "shift_request_resolved",
        orgId: auth.currentOrg.id,
        requestId,
        requestType: (requestRow?.type as "pickup" | "swap" | "calloff" | undefined) ?? "pickup",
        approved: data.approved,
        previousTargetEmpId: (before?.target_emp_id as string | null | undefined) ?? null,
        ...(data.note !== undefined ? { adminNote: data.note } : {}),
      });
      return { autoApproved: false };
    }

    case "cancel": {
      const { error } = await auth.userClient.rpc("cancel_shift_request", {
        p_request_id: requestId,
        p_emp_id: data.empId,
        p_note: data.note || null,
      });
      if (error) {
        throw error;
      }

      await deps.dispatchNotificationEvent(auth.user.id, {
        action: "shift_request_cancelled",
        orgId: auth.currentOrg.id,
        requestId,
        ...(data.note ? { adminNote: data.note } : {}),
      });
      return { autoApproved: false };
    }

    case "volunteer_open_shift": {
      if (data.state.kind !== "worked" || data.state.segments.length === 0) {
        throw new Error("Open-shift volunteering requires a worked assignment");
      }

      const { data: createdRequestId, error } = await auth.userClient.rpc(
        "volunteer_for_open_shift",
        {
          p_org_id: auth.currentOrg.id,
          p_emp_id: data.empId,
          p_shift_date: data.shiftDate,
          p_shift_ids: data.state.segments.map((segment) => segment.shiftId),
          p_job_ids: data.state.segments.map((segment) => segment.jobId),
          p_is_mentored_flags: data.state.segments.map((segment) => segment.isMentored ?? false),
          p_focus_area_id: data.focusAreaId,
          p_custom_start_time: data.state.customStartTime ?? null,
          p_custom_end_time: data.state.customEndTime ?? null,
        },
      );
      if (error || !createdRequestId) {
        throw error ?? new Error("We couldn't sign you up for that shift. Try again.");
      }

      return settleOrNotify(
        auth,
        createdRequestId as string,
        "pickup",
        {
          action: "shift_request_created",
          orgId: auth.currentOrg.id,
          requestId: createdRequestId as string,
          requestType: "pickup",
        },
        deps,
      );
    }
  }
}
