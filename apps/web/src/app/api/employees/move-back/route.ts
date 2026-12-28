import { NextRequest, NextResponse } from "next/server";
import { API_ERRORS } from "@dubgrid/client-errors";
import { z } from "zod";
import {
  forbidIfSandboxCookie,
  requireAuthenticatedUser,
  requireSensitiveActionAuth,
} from "@/lib/api-auth";
import { validateCsrfOrigin } from "@/lib/csrf";
import logger from "@/lib/logger";
import { getServiceClient } from "@/lib/supabase-service";
import { resolveEffectiveOrgId } from "@/app/api/shared/permissions";
import { canManageEmployees, isOrgSuperAdminOrGridmaster } from "@/app/api/employees/shared";
import { moveStaffRecordBack, readMoveBackEmail } from "@/features/employees/server/move-back";
import { getRequestIp } from "@/features/mobile/server/management-roster";

export const dynamic = "force-dynamic";

const personSchema = z.object({ orgId: z.guid(), empId: z.guid() });
const bodySchema = personSchema.extend({ expectedVersion: z.number().int().min(0) });

function refuse(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

/**
 * GET /api/employees/move-back?orgId=&empId=
 * The email a moved person can go back to, or null.
 */
export async function GET(req: NextRequest) {
  const auth = await requireAuthenticatedUser(req);
  if ("response" in auth) return auth.response;
  const { user } = auth;

  const parsed = personSchema.safeParse({
    orgId: req.nextUrl.searchParams.get("orgId"),
    empId: req.nextUrl.searchParams.get("empId"),
  });
  if (!parsed.success) return refuse(API_ERRORS.INVALID_INPUT, 400);

  try {
    const orgId = await resolveEffectiveOrgId(req, user.id, parsed.data.orgId);
    const serviceClient = getServiceClient();
    if (!(await canManageEmployees(req, serviceClient, user.id, orgId))) {
      return refuse(API_ERRORS.CANNOT_MANAGE_EMPLOYEES, 403);
    }
    const email = await readMoveBackEmail({
      serviceClient,
      orgId,
      empId: parsed.data.empId,
      canGrantElevatedRoles: () => isOrgSuperAdminOrGridmaster(serviceClient, user.id, orgId),
    });
    return NextResponse.json({ email });
  } catch (error) {
    logger.error({ error }, "reading whether a person can move back failed");
    return refuse(API_ERRORS.SERVICE_UNAVAILABLE, 500);
  }
}

/**
 * POST /api/employees/move-back
 * Undoes Move to a new email before the person joins with the new address. The
 * rules live in `moveStaffRecordBack`, which the app's route shares.
 */
export async function POST(req: NextRequest) {
  const csrfError = validateCsrfOrigin(req);
  if (csrfError) return csrfError;
  const sandboxBlock = forbidIfSandboxCookie(req);
  if (sandboxBlock) return sandboxBlock;

  const auth = await requireSensitiveActionAuth(req);
  if ("response" in auth) return auth.response;
  const { user } = auth;

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return refuse(API_ERRORS.INVALID_INPUT, 400);
  const { empId, expectedVersion } = parsed.data;

  let orgId: string;
  const serviceClient = getServiceClient();
  try {
    orgId = await resolveEffectiveOrgId(req, user.id, parsed.data.orgId);
    if (!(await canManageEmployees(req, serviceClient, user.id, orgId))) {
      return refuse(API_ERRORS.CANNOT_MANAGE_EMPLOYEES, 403);
    }
  } catch (error) {
    logger.error({ error, empId }, "moving a staff record back to its old email failed");
    return refuse("Couldn't move them back. Try again.", 500);
  }

  const result = await moveStaffRecordBack({
    serviceClient,
    orgId,
    actor: { id: user.id, email: user.email ?? null },
    canGrantElevatedRoles: () => isOrgSuperAdminOrGridmaster(serviceClient, user.id, orgId),
    empId,
    expectedVersion,
    requestContext: { ipAddress: getRequestIp(req), userAgent: req.headers.get("user-agent") },
  });
  if ("response" in result) return result.response;
  return NextResponse.json(result);
}
