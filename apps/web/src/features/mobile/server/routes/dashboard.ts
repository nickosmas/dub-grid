import { mobileAbsenceViewer } from "@/features/mobile/server/absence-viewer";
import { scheduleViewerVisibility } from "@dubgrid/authz";
import { NextResponse, type NextRequest } from "next/server";
import { API_ERRORS } from "@dubgrid/client-errors";
import { mobileDashboardResponseSchema, mobileScheduleQuerySchema } from "@dubgrid/contracts";
import {
  getEffectiveMobileRole,
  loadMobileDashboardPayload,
  MobileApiAuthorizationError,
} from "@dubgrid/mobile-api-core";
import {
  fetchMobileAcceptedInvitationRows,
  fetchMobilePublishHistoryRows,
  fetchProfileNameRowsByIds,
  fetchMobileScheduleComparisonRows,
  fetchHiddenEmployeeIds,
} from "@dubgrid/data-access";
import {
  fetchMobileCoverageSummary,
  fetchMobileHiddenPeople,
  fetchMobileOpenShiftContext,
  fetchMobileShiftRequests,
  requireMobileAuth,
  resolveMobileDateRange,
} from "@/features/mobile/server";
import { fetchOwnEmployeeForRead } from "@/features/mobile/server/own-employee";
import { formatLocalDateKey } from "@dubgrid/schedule-core";
import { createMobileOptionsHandler, withMobileCors } from "./cors";

export const dynamic = "force-dynamic";
const CORS_METHODS = ["GET", "OPTIONS"] as const;

export const OPTIONS = createMobileOptionsHandler(CORS_METHODS);

// Sunday-start current week — same alignment as web's dashboard default
// (apps/web/src/lib/dashboard-stats.ts getWeekStart + DashboardView.tsx's
// initial `viewMode: "week"`). This route's other range-consuming siblings
// (org-schedule, me-schedule, shift-requests) intentionally default to a
// forward-looking "today + 13 days" window via resolveMobileDateRange, which
// is right for browsing upcoming shifts but wrong here: coverage/open-shift
// counts and the overtime watch are "this week, so far" snapshots and must
// match what an admin sees on the web dashboard for the same org right now.
function getDefaultDashboardRange(): { startDate: string; endDate: string } {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - start.getDay());
  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  // formatLocalDateKey, not `.toISOString()` — the latter silently shifts
  // the date back one day on any server timezone ahead of UTC (see
  // parseLocalDateKey's doc comment in @dubgrid/schedule-core).
  return {
    startDate: formatLocalDateKey(start),
    endDate: formatLocalDateKey(end),
  };
}

export async function GET(req: NextRequest) {
  const json = (body: unknown, init?: ResponseInit) =>
    withMobileCors(req, NextResponse.json(body, init), CORS_METHODS);
  const auth = await requireMobileAuth(req);
  if ("response" in auth) return withMobileCors(req, auth.response, CORS_METHODS);

  const queryResult = mobileScheduleQuerySchema.safeParse(
    Object.fromEntries(req.nextUrl.searchParams.entries()),
  );
  if (!queryResult.success) {
    return json({ error: API_ERRORS.INVALID_REQUEST }, { status: 400 });
  }

  let range: ReturnType<typeof resolveMobileDateRange>;
  try {
    range = queryResult.data.startDate
      ? resolveMobileDateRange(queryResult.data)
      : getDefaultDashboardRange();
  } catch {
    return json({ error: API_ERRORS.INVALID_REQUEST }, { status: 400 });
  }

  try {
    // Looked up once, and only when a loader the viewer may run needs it.
    let hiddenLookup: Promise<string[]> | undefined;
    const hiddenUserIds = () => (hiddenLookup ??= fetchMobileHiddenPeople(auth));
    const payload = await loadMobileDashboardPayload(
      {
        currentOrg: { id: auth.currentOrg.id, timezone: auth.currentOrg.timezone },
        userId: auth.user.id,
        effectiveRole: getEffectiveMobileRole(auth.permissions.role),
        permissions: auth.permissions,
        canSeePublisher: scheduleViewerVisibility(
          {
            canEditShifts: auth.permissions.canEditShifts,
            canPublishSchedule: auth.permissions.canPublishSchedule,
            isSuperAdmin: auth.permissions.level >= 3,
            isGridmaster: false,
          },
          auth.currentOrg,
        ).showPublisher,
        serviceClient: auth.serviceClient,
      },
      range,
      {
        fetchMobileCoverageSummary: async (serviceClient, input) =>
          fetchMobileCoverageSummary(serviceClient, {
            ...input,
            hiddenUserIds: await hiddenUserIds(),
          }),
        fetchMobileShiftRequests: async (serviceClient, input) =>
          fetchMobileShiftRequests(serviceClient, {
            ...input,
            hiddenUserIds: await hiddenUserIds(),
            absenceViewer: mobileAbsenceViewer(auth),
          }),
        fetchMobileDashboardDraftComparisons: async (serviceClient, input) =>
          fetchMobileScheduleComparisonRows(serviceClient, {
            ...input,
            hiddenUserIds: await hiddenUserIds(),
          }),
        fetchMobileOpenShiftContext: async (serviceClient, orgId) => {
          const context = await fetchMobileOpenShiftContext(
            serviceClient,
            orgId,
            await hiddenUserIds(),
          );
          // Staff hours read these; shifts archived since still count.
          return {
            ...context,
            assignments: context.hoursAssignments,
            shiftCategories: context.hoursShiftCategories,
            focusAreas: context.hoursFocusAreas,
          };
        },
        fetchMobilePublishHistoryRows: async (serviceClient, orgId, input) => {
          const [rows, hiddenStaffIds] = await Promise.all([
            fetchMobilePublishHistoryRows(serviceClient, orgId, input),
            hiddenUserIds().then(
              async (ids) => new Set(await fetchHiddenEmployeeIds(serviceClient, orgId, ids)),
            ),
          ]);
          return rows.map((row) => {
            const changes = row.changes.filter((change) => !hiddenStaffIds.has(change.empId));
            const removed = row.changes.length - changes.length;
            return removed === 0
              ? row
              : { ...row, changes, change_count: row.change_count - removed };
          });
        },
        fetchMobileAcceptedInvitationRows,
        fetchProfileNameRowsByIds,
        fetchLinkedEmployeeForUser: fetchOwnEmployeeForRead,
      },
    );
    return json(mobileDashboardResponseSchema.parse(payload));
  } catch (error) {
    if (error instanceof MobileApiAuthorizationError) {
      return json(
        { error: "You don't have permission to view the admin dashboard." },
        { status: 403 },
      );
    }

    throw error;
  }
}
