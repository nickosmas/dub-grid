import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { API_ERRORS } from "@dubgrid/client-errors";
import {
  listAdminProfileChangeRequests,
  type ProfileChangeRequestStatus,
} from "@/features/account/server";
import { requireOrgPermissions } from "@/app/api/shared/permissions";

export async function GET(req: NextRequest) {
  const orgId = req.nextUrl.searchParams.get("orgId");
  if (!orgId) {
    return NextResponse.json({ error: "Missing orgId" }, { status: 400 });
  }

  const auth = await requireOrgPermissions(
    req,
    orgId,
    (permissions) =>
      permissions.isGridmaster || permissions.isSuperAdmin || permissions.canManageEmployees,
  );
  if ("response" in auth) return auth.response;

  // Validate the status param against the known enum (M-6) rather than blind-casting.
  type StatusFilter = ProfileChangeRequestStatus | "past";
  const VALID_STATUSES: StatusFilter[] = ["pending", "past", "approved", "rejected", "cancelled"];
  const rawStatus = req.nextUrl.searchParams.get("status");
  if (rawStatus !== null && !VALID_STATUSES.includes(rawStatus as StatusFilter)) {
    return NextResponse.json(
      { error: "That status isn't one we recognize. Refresh the page and try again." },
      { status: 400 },
    );
  }
  const status = (rawStatus as StatusFilter | null) ?? undefined;
  const rawEmployeeId = req.nextUrl.searchParams.get("employeeId");
  const employeeId = rawEmployeeId === null ? undefined : z.guid().safeParse(rawEmployeeId);
  if (employeeId && !employeeId.success) {
    return NextResponse.json({ error: API_ERRORS.INVALID_INPUT }, { status: 400 });
  }
  const requests = await listAdminProfileChangeRequests({
    serviceClient: auth.serviceClient,
    // Effective (sandbox-redirected) org, not the raw query param (M-1).
    orgId: auth.orgId,
    includeAccountDeletion: auth.permissions.isGridmaster || auth.permissions.isSuperAdmin,
    status,
    requesterEmployeeId: employeeId?.data,
  });

  return NextResponse.json({ requests });
}
