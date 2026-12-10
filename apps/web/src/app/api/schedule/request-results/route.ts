import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { API_ERRORS } from "@dubgrid/client-errors";
import { shiftRequestResultsResponseSchema } from "@dubgrid/contracts";
import { fetchHiddenStaffIds, requireOrgPermissions } from "@/app/api/shared/permissions";
import { fetchLinkedEmployeeForUser } from "@/features/mobile/server";
import { fetchShiftRequestStories } from "@/features/schedule/server/request-results";
import logger from "@/lib/logger";

export const dynamic = "force-dynamic";

/** The Month view's six weeks, with room to spare. */
const MAX_RANGE_DAYS = 62;

const querySchema = z
  .object({
    orgId: z.guid(),
    startDate: z.string().date(),
    endDate: z.string().date(),
  })
  .refine(({ startDate, endDate }) => {
    const days = (Date.parse(endDate) - Date.parse(startDate)) / 86_400_000;
    return days >= 0 && days <= MAX_RANGE_DAYS;
  });

const canSeeOwnSchedule = () => true;

/** How each shift on these days came to its person, and which shifts left someone. */
export async function GET(req: NextRequest) {
  const parsed = querySchema.safeParse(Object.fromEntries(req.nextUrl.searchParams.entries()));
  if (!parsed.success) {
    return NextResponse.json({ error: API_ERRORS.INVALID_REQUEST }, { status: 400 });
  }
  const auth = await requireOrgPermissions(req, parsed.data.orgId, canSeeOwnSchedule);
  if ("response" in auth) return auth.response;

  const { permissions } = auth;
  // Whoever runs the schedule or answers requests sees every shift's story;
  // everyone else only their own.
  const seesEveryone =
    permissions.isGridmaster ||
    permissions.isSuperAdmin ||
    permissions.canEditShifts ||
    permissions.canPublishSchedule ||
    permissions.canApproveShiftRequests;
  try {
    let employeeId: string | null = null;
    if (!seesEveryone) {
      const employee = await fetchLinkedEmployeeForUser(
        auth.serviceClient,
        auth.orgId,
        auth.actor.id,
      );
      if (!employee) return NextResponse.json({ results: [], departed: [] });
      employeeId = employee.id;
    }
    const hiddenEmployeeIds = await fetchHiddenStaffIds(auth);
    const stories = await fetchShiftRequestStories(
      auth.serviceClient,
      {
        orgId: auth.orgId,
        employeeId,
        showApprover: auth.scheduleVisibility.showPublisher,
        hiddenEmployeeIds: [...hiddenEmployeeIds],
        viewerUserId: auth.actor.id,
      },
      { startDate: parsed.data.startDate, endDate: parsed.data.endDate },
    );
    return NextResponse.json(shiftRequestResultsResponseSchema.parse(stories));
  } catch (error) {
    logger.error({ err: error }, "[schedule/request-results] load failed");
    return NextResponse.json({ error: API_ERRORS.UNEXPECTED }, { status: 500 });
  }
}
