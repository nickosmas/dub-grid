import type { SupabaseClient } from "@supabase/supabase-js";
import type { PermissionContext } from "@dubgrid/authz";
import {
  fetchHiddenInternalUserIds,
  fetchMobileScheduleComparisonRows,
} from "@dubgrid/data-access";
import { countNeedsYou, isSwapAwaitingAnswer } from "@dubgrid/domain";
import { summarizeDashboardDraftComparisons } from "@dubgrid/mobile-api-core";
import {
  addDaysToIsoDate,
  getIsoDateInTimeZone,
  resolveActiveShiftRequests,
} from "@dubgrid/schedule-core";
import {
  fetchLinkedEmployeeForUser,
  fetchMobileCoverageSummary,
  fetchMobileShiftRequests,
} from "@/features/mobile/server";

/** How far ahead an unpublished change still counts: past every published period. */
const DRAFT_DAYS_AHEAD = 62;

export interface NeedsYouViewer {
  orgId: string;
  userId: string;
  permissions: Pick<
    PermissionContext,
    "level" | "isGridmaster" | "isSuperAdmin" | "canApproveShiftRequests" | "canEditShifts"
  >;
  /** A manager looking at the app as a user counts as staff, as their Dashboard does. */
  asStaff: boolean;
}

async function fetchOrgTimeZone(serviceClient: SupabaseClient, orgId: string) {
  const { data, error } = await serviceClient
    .from("organizations")
    .select("timezone")
    .eq("id", orgId)
    .maybeSingle();
  if (error) throw error;
  return (data?.timezone as string | null | undefined) ?? null;
}

/** Whether an added open shift from today on waits to be published (item 64b). */
async function hasUnpublishedOpenShifts(
  serviceClient: SupabaseClient,
  orgId: string,
  today: string,
): Promise<boolean> {
  const { data, error } = await serviceClient
    .from("day_staffing_needs")
    .select("needed, draft_needed")
    .eq("org_id", orgId)
    .gte("date", today)
    .lte("date", addDaysToIsoDate(today, DRAFT_DAYS_AHEAD))
    .not("draft_needed", "is", null);
  if (error) throw error;
  return (data ?? []).some(
    (row: { needed: number | null; draft_needed: number }) =>
      row.draft_needed !== (row.needed ?? 0),
  );
}

/**
 * The count beside Dashboard (item 63c): requests to approve, unpublished
 * changes and today's or tomorrow's short shifts for a manager, swaps waiting
 * on the answer for staff. Read with the loaders the phone's Home uses, so the
 * same rules decide what is active, hidden and short.
 */
export async function loadNeedsYouCount(
  serviceClient: SupabaseClient,
  viewer: NeedsYouViewer,
): Promise<number> {
  const { orgId, userId, permissions } = viewer;
  const [timeZone, hiddenUserIds] = await Promise.all([
    fetchOrgTimeZone(serviceClient, orgId),
    fetchHiddenInternalUserIds(serviceClient, { userId, isGridmaster: permissions.isGridmaster }),
  ]);
  const now = new Date();

  if (viewer.asStaff || permissions.level < 2) {
    const employee = await fetchLinkedEmployeeForUser(serviceClient, orgId, userId);
    if (!employee) return 0;
    const requests = await fetchMobileShiftRequests(serviceClient, {
      orgId,
      employeeId: employee.id,
      includeOpenPickupRequests: false,
      hiddenUserIds,
    });
    const swapsAwaitingYou = resolveActiveShiftRequests(requests, now, timeZone).filter((request) =>
      isSwapAwaitingAnswer(request, employee.id),
    ).length;
    return countNeedsYou({ kind: "staff", swapsAwaitingYou });
  }

  const canApprove = permissions.isSuperAdmin || permissions.canApproveShiftRequests;
  const canEdit = permissions.isSuperAdmin || permissions.canEditShifts;
  const today = getIsoDateInTimeZone(now, timeZone);

  const [approvals, hasDraftChanges, hasUrgentOpenShifts] = await Promise.all([
    canApprove
      ? fetchMobileShiftRequests(serviceClient, {
          orgId,
          includeOpenPickupRequests: false,
          hiddenUserIds,
        }).then(
          (requests) =>
            resolveActiveShiftRequests(requests, now, timeZone).filter(
              (request) => request.status === "pending_approval",
            ).length,
        )
      : Promise.resolve(0),
    canEdit
      ? fetchMobileScheduleComparisonRows(serviceClient, {
          orgId,
          startDate: today,
          endDate: addDaysToIsoDate(today, DRAFT_DAYS_AHEAD),
          hiddenUserIds,
        }).then(async (rows) =>
          (summarizeDashboardDraftComparisons(rows, true)?.total ?? 0) > 0
            ? true
            : hasUnpublishedOpenShifts(serviceClient, orgId, today),
        )
      : Promise.resolve(false),
    fetchMobileCoverageSummary(serviceClient, {
      orgId,
      showAll: true,
      timeZone,
      startDate: today,
      endDate: addDaysToIsoDate(today, 1),
      includeDrafts: canEdit,
      hiddenUserIds,
    }).then((summary) => summary.openShifts.some((shift) => shift.urgency === "high")),
  ]);

  return countNeedsYou({ kind: "manager", approvals, hasDraftChanges, hasUrgentOpenShifts });
}
