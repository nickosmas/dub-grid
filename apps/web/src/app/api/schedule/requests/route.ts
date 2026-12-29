import { redirectBodyOrgIds } from "@/app/api/shared/redirect-org-ids";
import { getIsoDateInTimeZone } from "@dubgrid/schedule-core";
import { orgDb } from "@/lib/db/org-db";
import { resolveAbsenceNameMask } from "@/lib/server/absence-visibility";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { DbShiftRequest } from "@dubgrid/db-types";
import { scheduleCellStateSchema } from "@dubgrid/contracts";
import {
  maskCellStateAbsence,
  normalizeOpenShiftVisibility,
  toShiftRequestDraftCell,
  type ShiftRequestDraftCellRow,
} from "@dubgrid/domain";
import {
  fetchHiddenStaffIds,
  requireOrgPermissions,
  resolveEffectiveOrgId,
  type AuthorizedOrgRequest,
} from "@/app/api/shared/permissions";
import {
  applyRequestSearch,
  buildRequestSearchFilter,
  fetchRequestSearchNames,
  withLapsedRequestsExpired,
  withoutHiddenRequests,
} from "@dubgrid/data-access";
import { requireAuthenticatedUser } from "@/lib/api-auth";
import { refuseRunawayUse } from "@/lib/busy-route-limit";
import { validateCsrfOrigin } from "@/lib/csrf";
import { fetchSegmentResolutionMaps } from "@/app/api/shared/schedule";
import {
  fetchRequestDeciderNames,
  fetchShiftRequestEvents,
} from "@/features/schedule/server/request-results";
import {
  dispatchNotificationEventAfterResponse,
  type NotificationEvent,
} from "@/features/notifications/server";
import { fetchWaitingRequestDays } from "@/lib/server/waiting-request-days";
import { rowToShiftRequest } from "@/lib/db/mappers";
import {
  settleShiftRequest,
  waitReasonForStaff,
  type ShiftRequestOutcome,
} from "@/features/schedule/server/settle-shift-request";
import { loadRequestWorkLimits } from "@/features/schedule/server/request-work-limits";
import { assertSafeFilterValue, fetchAllRows } from "@/lib/db/shared";
import { apiErrorResponse } from "@/lib/error-handling";
import logger from "@/lib/logger";
import { readJsonBody } from "@/lib/request-body";
import { canReviewEveryRequest, canSeeAllOpenShifts } from "@/lib/open-shift-visibility";
import type { ShiftRequestStatus, ShiftRequestType } from "@/types";
import { API_ERRORS } from "@dubgrid/client-errors";
import {
  DECIDED_STATUSES,
  HISTORY_PAGE_SIZE,
  HISTORY_SORTS,
  hiddenStaffList,
  historyCursorClause,
  historyMonthKey,
  historyMonthRange,
  isValidTimeZone,
  outcomeClause,
  resolvedWithinClause,
  type DecidedStatus,
} from "./history";

export const dynamic = "force-dynamic";

const mapEntrySchema = z.array(z.tuple([z.number().int(), z.string()]));
const shiftRequestTypeSchema = z.enum(["pickup", "swap", "calloff"]);
const shiftRequestStatusSchema = z.enum([
  "open",
  "pending_approval",
  "approved",
  "rejected",
  "expired",
  "cancelled",
]);

const requestSchema = z
  .discriminatedUnion("action", [
    z.object({
      action: z.literal("fetchShiftRequests"),
      orgId: z.guid(),
      assignmentLabels: mapEntrySchema,
      status: z.array(shiftRequestStatusSchema).optional(),
      type: shiftRequestTypeSchema.optional(),
      empId: z.guid().optional(),
      startDate: z.string().date().optional(),
      endDate: z.string().date().optional(),
    }),
    z.object({ action: z.literal("fetchWaitingRequestDays"), orgId: z.guid() }),
    z.object({
      action: z.literal("fetchShiftRequestHistory"),
      orgId: z.guid(),
      assignmentLabels: mapEntrySchema,
      outcome: z.enum(DECIDED_STATUSES).optional(),
      type: shiftRequestTypeSchema.optional(),
      people: z.array(z.guid()).max(200).optional(),
      /** One request, as an alert about it opens it. */
      requestId: z.guid().optional(),
      /** Anything about a request: a person, a day, a kind, a shift. */
      search: z.string().trim().max(100).optional(),
      startDate: z.string().date().optional(),
      endDate: z.string().date().optional(),
      timeZone: z.string().min(1).max(64).refine(isValidTimeZone),
      sort: z.enum(HISTORY_SORTS).optional(),
      cursor: z
        .object({ resolvedAt: z.string().max(40).nullable(), id: z.guid() })
        .nullable()
        .optional(),
    }),
    z.object({
      action: z.literal("createShiftRequest"),
      orgId: z.guid(),
      type: shiftRequestTypeSchema,
      requesterEmpId: z.guid(),
      requesterShiftDate: z.string().date(),
      requesterSegmentIndex: z.number().int().nonnegative().optional(),
      targetEmpId: z.guid().optional(),
      targetShiftDate: z.string().date().optional(),
      targetSegmentIndex: z.number().int().nonnegative().optional(),
      absenceTypeId: z.number().int().optional(),
    }),
    z.object({
      action: z.literal("claimShiftRequest"),
      orgId: z.guid(),
      requestId: z.guid(),
      claimerEmpId: z.guid(),
    }),
    z.object({
      action: z.literal("volunteerForOpenShift"),
      orgId: z.guid(),
      empId: z.guid(),
      shiftDate: z.string().date(),
      input: scheduleCellStateSchema,
      focusAreaId: z.number().int(),
    }),
    z.object({
      action: z.literal("respondToShiftRequest"),
      orgId: z.guid(),
      requestId: z.guid(),
      empId: z.guid(),
      accept: z.boolean(),
    }),
    z.object({
      action: z.literal("resolveShiftRequest"),
      orgId: z.guid(),
      requestId: z.guid(),
      approved: z.boolean(),
      note: z.string().trim().max(1000).optional(),
    }),
    z.object({
      action: z.literal("fetchShiftRequestDraftCells"),
      orgId: z.guid(),
      requestId: z.guid(),
    }),
    z.object({
      action: z.literal("fetchShiftRequestWorkLimits"),
      orgId: z.guid(),
      requestId: z.guid(),
    }),
    z.object({
      action: z.literal("cancelShiftRequest"),
      orgId: z.guid(),
      requestId: z.guid(),
      empId: z.guid(),
      /** A manager's word to both people when withdrawing over the recipient's head. */
      note: z.string().trim().max(1000).optional(),
    }),
  ])
  .superRefine((value, ctx) => {
    if (value.action !== "createShiftRequest") {
      return;
    }

    const isTargetedPickup = value.type === "pickup" && value.targetEmpId && value.targetShiftDate;
    const hasTargetedPickupField =
      value.type === "pickup" &&
      (value.targetEmpId != null || value.targetShiftDate != null || value.absenceTypeId != null);

    if (value.absenceTypeId != null && value.type !== "calloff" && value.type !== "pickup") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Only calloff and targeted pickup requests can include an absence type",
        path: ["absenceTypeId"],
      });
    }

    if (hasTargetedPickupField && !isTargetedPickup) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          "Targeted pickup requests require a target employee, target shift date, and absence type",
        path: ["targetEmpId"],
      });
    }

    if (isTargetedPickup && value.absenceTypeId == null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Targeted pickup requests require an absence type",
        path: ["absenceTypeId"],
      });
    }

    if (isTargetedPickup && value.targetShiftDate !== value.requesterShiftDate) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Targeted pickup requests must target the requester shift date",
        path: ["targetShiftDate"],
      });
    }
  });

async function fetchActorEmployeeId(
  serviceClient: SupabaseClient,
  actorId: string,
  orgId: string,
): Promise<string | null> {
  const { data, error } = await orgDb(serviceClient, orgId)
    .query("employees", (rows) => rows.select("id"))
    .eq("user_id", actorId)
    .is("archived_at", null)
    .maybeSingle();
  if (error) {
    throw error;
  }
  return (data?.id as string | undefined) ?? null;
}

const REQUEST_SELECT = `*,
  requester:employees!shift_requests_requester_emp_id_fkey(first_name, last_name),
  target:employees!shift_requests_target_emp_id_fkey(first_name, last_name)`;

type RequestRow = Record<string, unknown> & {
  requester_emp_id: string;
  target_emp_id: string | null;
  status: string;
  expires_at: string;
  resolved_at?: string | null;
};

/**
 * Requests that ran out read as expired. An open one still keeps the note left
 * on it to itself, as it did while it was open.
 */
function expireLapsed(rows: RequestRow[]): RequestRow[] {
  return withLapsedRequestsExpired(
    rows.map((row) => (row.status === "open" ? { ...row, admin_note: null } : row)),
  );
}

type ReaderAuth = AuthorizedOrgRequest;

function canReadRequests(permissions: AuthorizedOrgRequest["permissions"]): boolean {
  return permissions.isGridmaster || permissions.isSuperAdmin || permissions.canViewSchedule;
}

/**
 * Reviewing requests across the org is a management capability. Everyone else
 * is scoped server-side rather than trusting the caller to pass `empId`, which
 * no client actually did: a staff session was receiving every pending call-off
 * in the organisation, absence type included, and only the board's tab gating
 * kept it off screen.
 */
async function resolveRequestScope(auth: ReaderAuth) {
  const reviewsEveryRequest = canReviewEveryRequest(auth.permissions);
  const actorEmployeeId = reviewsEveryRequest
    ? null
    : await fetchActorEmployeeId(auth.serviceClient, auth.actor.id, auth.orgId);
  return { canReviewEveryRequest: reviewsEveryRequest, actorEmployeeId };
}

/** Whether Settings hides the open shifts call-offs leave from this reader. */
async function fetchHidesCalloffShifts(auth: ReaderAuth): Promise<boolean> {
  if (canSeeAllOpenShifts(auth.permissions)) return false;
  const { data, error } = await auth.serviceClient
    .from("organizations")
    .select("open_shift_visibility")
    .eq("id", auth.orgId)
    .maybeSingle();
  if (error) throw error;
  return normalizeOpenShiftVisibility(data?.open_shift_visibility).calloff === "hidden";
}

/**
 * Requests whose requester or target shift date falls in the range, with the
 * same semantics as mobile's fetchMobileShiftRequestRows date filter
 * (packages/data-access/src/mobile.ts), so a caller that scopes by date (the
 * dashboard) gets the same request set on both platforms.
 */
function shiftDateRangeClause(startDate?: string, endDate?: string): string {
  const forColumn = (column: "requester_shift_date" | "target_shift_date") => {
    const clauses: string[] = [];
    if (startDate) {
      assertSafeFilterValue(startDate, "startDate");
      clauses.push(`${column}.gte.${startDate}`);
    }
    if (endDate) {
      assertSafeFilterValue(endDate, "endDate");
      clauses.push(`${column}.lte.${endDate}`);
    }
    return clauses.length === 1 ? clauses[0] : `and(${clauses.join(",")})`;
  };
  return [forColumn("requester_shift_date"), forColumn("target_shift_date")].join(",");
}

function emptyOutcomeCounts(): Record<DecidedStatus | "all", number> {
  return { all: 0, approved: 0, rejected: 0, cancelled: 0, expired: 0 };
}

const loadAbsenceMask = (auth: ReaderAuth) =>
  resolveAbsenceNameMask(auth.serviceClient, auth.orgId, {
    showAbsenceNames: auth.scheduleVisibility.showAbsenceNames,
    userId: auth.actor.id,
  });

async function loadRequestSearch(
  auth: ReaderAuth,
  input: { search?: string; timeZone: string; employeeId: string | null },
) {
  if (!input.search) return null;
  const [names, mask] = await Promise.all([
    fetchRequestSearchNames(auth.serviceClient, auth.orgId),
    loadAbsenceMask(auth),
  ]);
  return buildRequestSearchFilter({
    search: input.search,
    today: getIsoDateInTimeZone(new Date(), input.timeZone),
    names,
    absenceNames: mask && { mask, employeeId: input.employeeId },
  });
}

async function loadRequestMapping(auth: ReaderAuth, assignmentLabels: Array<[number, string]>) {
  const [{ assignmentIdByPair, segmentCompatibility }, absenceMask] = await Promise.all([
    fetchSegmentResolutionMaps(auth.serviceClient, auth.orgId),
    loadAbsenceMask(auth),
  ]);
  return {
    assignmentLabelMap: new Map<number, string>(assignmentLabels),
    assignmentIdByPair,
    segmentCompatibility,
    absenceMask,
  };
}

function toShiftRequest(row: RequestRow, mapping: Awaited<ReturnType<typeof loadRequestMapping>>) {
  const { absenceMask } = mapping;
  const requester = row.requester as { first_name: string; last_name: string } | null;
  const target = row.target as { first_name: string; last_name: string } | null;
  const mapped: DbShiftRequest = {
    id: row.id as string,
    org_id: row.org_id as string,
    type: row.type as ShiftRequestType,
    status: row.status as ShiftRequestStatus,
    requester_emp_id: row.requester_emp_id,
    requester_shift_date: row.requester_shift_date as string,
    requester_state: maskCellStateAbsence(
      absenceMask,
      row.requester_emp_id,
      row.requester_state as DbShiftRequest["requester_state"],
    ),
    target_emp_id: row.target_emp_id ?? null,
    target_shift_date: (row.target_shift_date as string | null) ?? null,
    target_state:
      maskCellStateAbsence(
        absenceMask,
        row.target_emp_id,
        row.target_state as DbShiftRequest["target_state"] | null,
      ) ?? null,
    // A call-off's absence is the requester's.
    absence_type_id:
      absenceMask?.absenceTypeId(row.requester_emp_id, row.absence_type_id as number | null) ??
      (row.absence_type_id as number | null) ??
      null,
    parent_request_id: (row.parent_request_id as string | null) ?? null,
    volunteered: row.volunteered as boolean | undefined,
    admin_user_id: (row.admin_user_id as string | null) ?? null,
    // An open request's note is left from rejecting an earlier claim, and was
    // only for whoever claimed it.
    admin_note: row.status === "open" ? null : ((row.admin_note as string | null) ?? null),
    expires_at: row.expires_at as string,
    resolved_at: (row.resolved_at as string | null) ?? null,
    created_at: row.created_at as string,
    updated_at: row.updated_at as string,
    requester_first_name: requester?.first_name,
    requester_last_name: requester?.last_name,
    target_first_name: target?.first_name ?? null,
    target_last_name: target?.last_name ?? null,
  };
  return rowToShiftRequest(
    mapped,
    mapping.assignmentLabelMap,
    mapping.segmentCompatibility,
    mapping.assignmentIdByPair,
  );
}

async function requireEmployeeAction(
  req: NextRequest,
  orgId: string,
  employeeId: string,
  options: {
    /**
     * Whether an approver may act for another employee. Withdrawing a
     * request its recipient has not answered is an approver's call, on
     * mobile and in the RPC alike, so the web route must not demand
     * edit-shifts for it.
     */
    allowApprovers?: boolean;
  } = {},
) {
  const auth = await requireOrgPermissions(
    req,
    orgId,
    (permissions) =>
      permissions.isGridmaster ||
      permissions.isSuperAdmin ||
      permissions.canManageEmployees ||
      permissions.canEditShifts ||
      permissions.canViewSchedule,
    { gridmasterNeedsImpersonation: true },
  );
  if ("response" in auth) {
    return auth;
  }

  const actorEmployeeId = await fetchActorEmployeeId(auth.serviceClient, auth.actor.id, auth.orgId);
  const canActForOthers =
    auth.permissions.isGridmaster ||
    auth.permissions.isSuperAdmin ||
    auth.permissions.canManageEmployees ||
    auth.permissions.canEditShifts ||
    (options.allowApprovers === true && auth.permissions.canApproveShiftRequests);

  if (!canActForOthers && actorEmployeeId !== employeeId) {
    return {
      response: NextResponse.json({ error: API_ERRORS.CANNOT_ACT_FOR_OTHERS }, { status: 403 }),
    } as const;
  }

  return auth;
}

type EmployeeActionAuth = Exclude<
  Awaited<ReturnType<typeof requireEmployeeAction>>,
  { response: NextResponse }
>;

/** Tells approvers why this one is theirs where approval isn't required. */
function approvalReasonOf(outcome: ShiftRequestOutcome) {
  return !outcome.autoApproved &&
    (outcome.reason === "work_limits" || outcome.reason === "unpublished_changes")
    ? { approvalReason: outcome.reason }
    : {};
}

/**
 * After a request enters pending_approval: it settles right away when an
 * approver is party to it or the organization doesn't require approval,
 * otherwise the ordinary approver notifications go out. A gridmaster impersonating a member never settles anything. The
 * settlement is awaited because the response reports it; the alert it picks
 * is sent after the response.
 */
async function settleOrNotify(
  auth: EmployeeActionAuth,
  requestId: string,
  requestType: ShiftRequestType,
  transitionEvent: NotificationEvent & { orgId: string },
): Promise<ShiftRequestOutcome> {
  const settlement = await settleShiftRequest({
    userClient: auth.userClient,
    serviceClient: auth.serviceClient,
    requestId,
    orgId: auth.orgId,
    impersonating: auth.permissions.isGridmaster,
  });

  if (settlement.autoApproved) {
    dispatchNotificationEventAfterResponse(auth.actor.id, {
      action: "shift_request_resolved",
      orgId: transitionEvent.orgId,
      requestId,
      requestType,
      approved: true,
      adminNote: settlement.adminNote,
      autoApproved: true,
    });
    return settlement;
  }

  if (settlement.reason === "error") {
    logger.warn(
      { requestId, error: settlement.error },
      "Shift request auto-approval failed; left in the approval queue",
    );
  }
  dispatchNotificationEventAfterResponse(auth.actor.id, {
    ...transitionEvent,
    ...approvalReasonOf(settlement),
  });
  return settlement;
}

export async function POST(req: NextRequest) {
  const csrfError = validateCsrfOrigin(req);
  if (csrfError) return csrfError;

  let body: unknown;
  try {
    body = await readJsonBody(req);
  } catch {
    return NextResponse.json({ error: API_ERRORS.INVALID_BODY }, { status: 400 });
  }

  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: API_ERRORS.INVALID_INPUT }, { status: 400 });
  }

  const data = parsed.data;

  // Sandbox redirect: route body.orgId to the user's sandbox when in
  // sandbox mode, so all downstream queries scope to the right org.
  {
    const auth = await requireAuthenticatedUser(req);
    if (!("response" in auth)) {
      const refusal = await refuseRunawayUse("schedule-requests", auth.user.id);
      if (refusal) return refusal;
      redirectBodyOrgIds(data, await resolveEffectiveOrgId(req, auth.user.id, data.orgId));
    }
  }

  try {
    switch (data.action) {
      case "fetchShiftRequests": {
        const auth = await requireOrgPermissions(req, data.orgId, canReadRequests);
        if ("response" in auth) {
          return auth.response;
        }

        const [{ canReviewEveryRequest, actorEmployeeId }, hidesCalloffShifts] = await Promise.all([
          resolveRequestScope(auth),
          fetchHidesCalloffShifts(auth),
        ]);

        const buildQuery = () => {
          let query = orgDb(auth.serviceClient, auth.orgId)
            .query("shift_requests", (rows) => rows.select(REQUEST_SELECT))
            .order("created_at", { ascending: false })
            .order("id", { ascending: false });
          if (!canReviewEveryRequest) {
            // The untargeted open pickups are the volunteer pool the Available
            // Shifts tab is built from, so scoping to "mine" alone would empty it.
            const visibleClauses = ["and(type.eq.pickup,status.eq.open,target_emp_id.is.null)"];
            if (actorEmployeeId) {
              assertSafeFilterValue(actorEmployeeId, "actorEmployeeId");
              visibleClauses.unshift(
                `requester_emp_id.eq.${actorEmployeeId}`,
                `target_emp_id.eq.${actorEmployeeId}`,
              );
            }
            query = query.or(visibleClauses.join(","));
          }
          if (hidesCalloffShifts) {
            query = query.or("parent_request_id.is.null,status.neq.open");
          }

          if (data.status?.length) {
            query = query.in("status", data.status as ShiftRequestStatus[]);
          }
          if (data.type) {
            query = query.eq("type", data.type as ShiftRequestType);
          }
          if (data.empId) {
            assertSafeFilterValue(data.empId, "empId");
            query = query.or(`requester_emp_id.eq.${data.empId},target_emp_id.eq.${data.empId}`);
          }
          if (data.startDate || data.endDate) {
            query = query.or(shiftDateRangeClause(data.startDate, data.endDate));
          }

          return query;
        };

        // PostgREST stops at its row cap without an error, so a long history
        // came back cut short; paging reads all of it.
        const [rows, hiddenStaffIds, mapping] = await Promise.all([
          fetchAllRows((from, to) => buildQuery().range(from, to)),
          fetchHiddenStaffIds(auth),
          loadRequestMapping(auth, data.assignmentLabels),
        ]);
        const visibleRows = expireLapsed(
          withoutHiddenRequests((rows ?? []) as RequestRow[], hiddenStaffIds),
        ).filter((row) => !data.status?.length || (data.status as string[]).includes(row.status));

        return NextResponse.json({
          requests: visibleRows.map((row) => toShiftRequest(row, mapping)),
        });
      }

      case "fetchWaitingRequestDays": {
        const auth = await requireOrgPermissions(req, data.orgId, canReadRequests);
        if ("response" in auth) {
          return auth.response;
        }
        const [days, hiddenStaffIds] = await Promise.all([
          fetchWaitingRequestDays(auth.serviceClient, auth.orgId),
          fetchHiddenStaffIds(auth),
        ]);
        return NextResponse.json({
          days: [...days].filter((day) => !hiddenStaffIds.has(day.slice(0, day.indexOf("_")))),
        });
      }

      case "fetchShiftRequestHistory": {
        const auth = await requireOrgPermissions(req, data.orgId, canReadRequests);
        if ("response" in auth) {
          return auth.response;
        }

        const { canReviewEveryRequest, actorEmployeeId } = await resolveRequestScope(auth);
        // Someone who can't review the organization's requests and has no
        // employee record here has no history of their own to read.
        const nothing = () =>
          NextResponse.json({
            requests: [],
            nextCursor: null,
            counts: data.cursor ? null : emptyOutcomeCounts(),
            monthCounts: {},
          });
        if (!canReviewEveryRequest && !actorEmployeeId) return nothing();

        const [hiddenStaffIds, search] = await Promise.all([
          fetchHiddenStaffIds(auth),
          loadRequestSearch(auth, {
            search: data.search,
            timeZone: data.timeZone,
            employeeId: actorEmployeeId,
          }),
        ]);
        if (search === false) return nothing();
        const hidden = hiddenStaffList(hiddenStaffIds);

        const db = orgDb(auth.serviceClient, auth.orgId);
        // The embeds are mapped by hand, so neither builder needs to parse its
        // select, and both share one type the filters below can take.
        const withMatch = (select: string) => `${select}${search?.select ?? ""}`;
        const pageRows = () =>
          db.query("shift_requests", (rows) => rows.select(withMatch(REQUEST_SELECT)));
        const countRows = () =>
          db.query("shift_requests", (rows) =>
            rows.select(withMatch("id"), { count: "exact", head: true }),
          );
        type HistoryQuery = ReturnType<typeof pageRows>;

        // Every filter is in the query, so a page, the outcome counts and the
        // month counts all describe the same set of requests.
        const filtered = (query: HistoryQuery): HistoryQuery => {
          let next = query;
          if (actorEmployeeId && !canReviewEveryRequest) {
            assertSafeFilterValue(actorEmployeeId, "actorEmployeeId");
            next = next.or(
              `requester_emp_id.eq.${actorEmployeeId},target_emp_id.eq.${actorEmployeeId}`,
            );
          }
          if (hidden) {
            next = next.not("requester_emp_id", "in", hidden);
            next = next.or(`target_emp_id.is.null,target_emp_id.not.in.${hidden}`);
          }
          if (data.requestId) next = next.eq("id", data.requestId);
          if (data.type) next = next.eq("type", data.type);
          if (data.people?.length) {
            const people = `(${data.people.join(",")})`;
            next = next.or(`requester_emp_id.in.${people},target_emp_id.in.${people}`);
          }
          if (data.startDate || data.endDate) {
            next = next.or(shiftDateRangeClause(data.startDate, data.endDate));
          }
          return applyRequestSearch(next, search);
        };
        const now = new Date().toISOString();
        const withOutcome = (query: HistoryQuery): HistoryQuery =>
          query.or(outcomeClause(data.outcome, now));

        const sort = data.sort ?? "newest";
        const ascending = sort === "oldest";
        let pageQuery = withOutcome(filtered(pageRows()))
          .order("resolved_at", { ascending, nullsFirst: !ascending })
          .order("id", { ascending });
        if (data.cursor) pageQuery = pageQuery.or(historyCursorClause(data.cursor, sort));

        // The outcome counts belong to the filters, not the page, so only the
        // first page reads them.
        const countOutcome = async (status: DecidedStatus) => {
          const { count, error } = await filtered(countRows()).or(outcomeClause(status, now));
          if (error) throw error;
          return [status, count ?? 0] as const;
        };
        const [pageResult, outcomeCounts, mapping] = await Promise.all([
          pageQuery.range(0, HISTORY_PAGE_SIZE),
          data.cursor ? Promise.resolve(null) : Promise.all(DECIDED_STATUSES.map(countOutcome)),
          loadRequestMapping(auth, data.assignmentLabels),
        ]);
        if (pageResult.error) throw pageResult.error;

        const fetched = (pageResult.data ?? []) as unknown as RequestRow[];
        const shown = expireLapsed(fetched.slice(0, HISTORY_PAGE_SIZE));
        const last = fetched[shown.length - 1];
        const nextCursor =
          fetched.length > HISTORY_PAGE_SIZE && last
            ? { resolvedAt: (last.resolved_at as string | null) ?? null, id: last.id as string }
            : null;

        // A month header counts the whole month, however much of it has loaded.
        const months = [
          ...new Set(
            shown.flatMap((row) =>
              row.resolved_at ? [historyMonthKey(row.resolved_at as string, data.timeZone)] : [],
            ),
          ),
        ];
        const monthCounts = Object.fromEntries(
          await Promise.all(
            months.map(async (month) => {
              const { start, end } = historyMonthRange(month, data.timeZone);
              const { count, error } = await withOutcome(filtered(countRows())).or(
                resolvedWithinClause(start, end),
              );
              if (error) throw error;
              return [month, count ?? 0] as const;
            }),
          ),
        );

        let counts: Record<DecidedStatus | "all", number> | null = null;
        if (outcomeCounts) {
          const byStatus = Object.fromEntries(outcomeCounts) as Record<DecidedStatus, number>;
          counts = {
            ...byStatus,
            all: DECIDED_STATUSES.reduce((sum, status) => sum + byStatus[status], 0),
          };
        }

        const events = await fetchShiftRequestEvents(
          auth.serviceClient,
          auth.orgId,
          shown.map((row) => row.id as string),
        );
        const managers = [...events.values()].flatMap((steps) =>
          steps.flatMap((step) => (step.by === "manager" ? [step.actorUserId] : [])),
        );
        const deciders = await fetchRequestDeciderNames(
          auth.serviceClient,
          auth.orgId,
          [...shown.map((row) => row.admin_user_id as string | null), ...managers],
          auth.scheduleVisibility.showPublisher,
          auth.actor.id,
        );
        return NextResponse.json({
          requests: shown.map((row) => ({
            ...toShiftRequest(row, mapping),
            adminName: deciders.get(row.admin_user_id as string) ?? null,
            history: (events.get(row.id as string) ?? []).map(
              ({ kind, at, by, actorUserId, teammate }) => ({
                kind,
                at,
                by,
                // Only a manager's name can be hidden; the people on it are named already.
                name: by === "manager" && actorUserId ? (deciders.get(actorUserId) ?? null) : null,
                teammate,
              }),
            ),
          })),
          nextCursor,
          counts,
          monthCounts,
        });
      }

      case "createShiftRequest": {
        const auth = await requireEmployeeAction(req, data.orgId, data.requesterEmpId);
        if ("response" in auth) {
          return auth.response;
        }

        const { data: requestId, error } = await auth.userClient.rpc("create_shift_request", {
          p_org_id: data.orgId,
          p_type: data.type,
          p_requester_emp_id: data.requesterEmpId,
          p_requester_shift_date: data.requesterShiftDate,
          p_target_emp_id: data.targetEmpId ?? null,
          p_target_shift_date: data.targetShiftDate ?? null,
          p_absence_type_id: data.absenceTypeId ?? null,
          p_requester_segment_index: data.requesterSegmentIndex ?? null,
          p_target_segment_index: data.targetSegmentIndex ?? null,
        });
        if (error) {
          throw error;
        }

        const settlement = await settleOrNotify(auth, requestId as string, data.type, {
          action: "shift_request_created",
          orgId: data.orgId,
          requestId: requestId as string,
          requestType: data.type,
        });

        return NextResponse.json({
          requestId: requestId as string,
          autoApproved: settlement.autoApproved,
          waitingBecause: waitReasonForStaff(settlement),
        });
      }

      case "claimShiftRequest": {
        const auth = await requireEmployeeAction(req, data.orgId, data.claimerEmpId);
        if ("response" in auth) {
          return auth.response;
        }

        const { error } = await auth.userClient.rpc("claim_shift_request", {
          p_request_id: data.requestId,
          p_claimer_emp_id: data.claimerEmpId,
        });
        if (error) {
          throw error;
        }

        const settlement = await settleOrNotify(auth, data.requestId, "pickup", {
          action: "shift_request_claimed",
          orgId: data.orgId,
          requestId: data.requestId,
          requestType: "pickup",
        });

        return NextResponse.json({
          success: true,
          autoApproved: settlement.autoApproved,
          waitingBecause: waitReasonForStaff(settlement),
        });
      }

      case "volunteerForOpenShift": {
        const auth = await requireEmployeeAction(req, data.orgId, data.empId);
        if ("response" in auth) {
          return auth.response;
        }

        if (data.input.kind !== "worked" || data.input.segments.length === 0) {
          return NextResponse.json(
            { error: "You can only volunteer for a shift." },
            { status: 400 },
          );
        }

        const { data: requestId, error } = await auth.userClient.rpc("volunteer_for_open_shift", {
          p_org_id: data.orgId,
          p_emp_id: data.empId,
          p_shift_date: data.shiftDate,
          p_shift_ids: data.input.segments.map((segment) => segment.shiftId),
          p_job_ids: data.input.segments.map((segment) => segment.jobId),
          p_is_mentored_flags: data.input.segments.map((segment) => segment.isMentored ?? false),
          p_focus_area_id: data.focusAreaId,
          p_custom_start_time: data.input.customStartTime ?? null,
          p_custom_end_time: data.input.customEndTime ?? null,
        });
        if (error) {
          throw error;
        }

        const settlement = await settleOrNotify(auth, requestId as string, "pickup", {
          action: "shift_request_created",
          orgId: data.orgId,
          requestId: requestId as string,
          requestType: "pickup",
        });

        return NextResponse.json({
          requestId: requestId as string,
          autoApproved: settlement.autoApproved,
          waitingBecause: waitReasonForStaff(settlement),
        });
      }

      case "respondToShiftRequest": {
        const auth = await requireEmployeeAction(req, data.orgId, data.empId);
        if ("response" in auth) {
          return auth.response;
        }

        const { error } = await auth.userClient.rpc("respond_to_shift_request", {
          p_request_id: data.requestId,
          p_emp_id: data.empId,
          p_accept: data.accept,
        });
        if (error) {
          throw error;
        }

        const respondedEvent = {
          action: "shift_request_responded",
          orgId: data.orgId,
          requestId: data.requestId,
          requestType: "swap",
          accepted: data.accept,
        } as const;
        if (!data.accept) {
          dispatchNotificationEventAfterResponse(auth.actor.id, respondedEvent);
          return NextResponse.json({ success: true, autoApproved: false });
        }

        // A declined request never reaches the queue; only an acceptance can settle.
        const settlement = await settleOrNotify(auth, data.requestId, "swap", respondedEvent);

        return NextResponse.json({
          success: true,
          autoApproved: settlement.autoApproved,
          waitingBecause: waitReasonForStaff(settlement),
        });
      }

      case "resolveShiftRequest": {
        const auth = await requireOrgPermissions(
          req,
          data.orgId,
          (permissions) =>
            permissions.isGridmaster ||
            permissions.isSuperAdmin ||
            permissions.canApproveShiftRequests,
          { gridmasterNeedsImpersonation: true },
        );
        if ("response" in auth) {
          return auth.response;
        }

        // Rejecting a claimed pickup clears target_emp_id on the row (it
        // reopens for another claimant), so the claimant is unreadable from
        // the request after the RPC runs. Capture it first so the
        // notification can still reach them.
        const { data: preResolveRequest } = await orgDb(auth.serviceClient, auth.orgId)
          .query("shift_requests", (rows) => rows.select("target_emp_id"))
          .eq("id", data.requestId)
          .maybeSingle();
        const previousTargetEmpId = preResolveRequest?.target_emp_id ?? null;

        const { error } = await auth.userClient.rpc("resolve_shift_request", {
          p_request_id: data.requestId,
          p_approved: data.approved,
          p_note: data.note ?? null,
        });
        if (error) {
          throw error;
        }

        dispatchNotificationEventAfterResponse(auth.actor.id, {
          action: "shift_request_resolved",
          orgId: data.orgId,
          requestId: data.requestId,
          requestType: "pickup",
          approved: data.approved,
          previousTargetEmpId,
          ...(data.note !== undefined ? { adminNote: data.note } : {}),
        });

        return NextResponse.json({ success: true });
      }

      case "fetchShiftRequestDraftCells": {
        const auth = await requireOrgPermissions(
          req,
          data.orgId,
          (permissions) =>
            permissions.isGridmaster ||
            permissions.isSuperAdmin ||
            permissions.canApproveShiftRequests,
          { gridmasterNeedsImpersonation: true },
        );
        if ("response" in auth) {
          return auth.response;
        }

        // Answered only to an approver by name; the approval it warns about can't happen here.
        if (auth.viewing) return NextResponse.json({ success: true, draftCells: [] });
        const { data: rows, error } = await auth.userClient.rpc("shift_request_draft_cells", {
          p_request_id: data.requestId,
        });
        if (error) {
          throw error;
        }

        const draftCells = ((rows ?? []) as ShiftRequestDraftCellRow[]).map(
          toShiftRequestDraftCell,
        );
        return NextResponse.json({ success: true, draftCells });
      }

      case "fetchShiftRequestWorkLimits": {
        const auth = await requireOrgPermissions(
          req,
          data.orgId,
          (permissions) =>
            permissions.isGridmaster ||
            permissions.isSuperAdmin ||
            permissions.canApproveShiftRequests,
          { gridmasterNeedsImpersonation: true },
        );
        if ("response" in auth) {
          return auth.response;
        }

        const workLimits = await loadRequestWorkLimits(
          auth.serviceClient,
          data.orgId,
          data.requestId,
        );
        return NextResponse.json({ success: true, workLimits });
      }

      case "cancelShiftRequest": {
        const auth = await requireEmployeeAction(req, data.orgId, data.empId, {
          allowApprovers: true,
        });
        if ("response" in auth) {
          return auth.response;
        }

        const { error } = await auth.userClient.rpc("cancel_shift_request", {
          p_request_id: data.requestId,
          p_emp_id: data.empId,
          p_note: data.note || null,
        });
        if (error) {
          throw error;
        }

        dispatchNotificationEventAfterResponse(auth.actor.id, {
          action: "shift_request_cancelled",
          orgId: data.orgId,
          requestId: data.requestId,
          ...(data.note ? { adminNote: data.note } : {}),
        });

        return NextResponse.json({ success: true });
      }
    }
  } catch (error) {
    // 129: an open shift without a job, while the organization has them off.
    const message = error && typeof error === "object" && "message" in error ? error.message : null;
    if (
      typeof message === "string" &&
      message.includes("Shifts without a job are off for this organization")
    ) {
      return NextResponse.json(
        { error: "This shift isn't open anymore.", code: "SHIFT_WITHOUT_JOB_OFF" },
        { status: 422 },
      );
    }
    return apiErrorResponse(error, "Couldn't update that request. Try again.");
  }
}
