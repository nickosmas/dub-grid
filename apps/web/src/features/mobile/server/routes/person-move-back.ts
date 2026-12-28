import { NextResponse, type NextRequest } from "next/server";
import {
  mobilePersonMoveBackBodySchema,
  mobilePersonMoveBackResponseSchema,
  mobilePersonMoveBackStateSchema,
} from "@dubgrid/contracts";
import { API_ERRORS } from "@dubgrid/client-errors";
import { requireMobileAuth, requireMobileSensitiveActionAuth } from "@/features/mobile/server";
import { loadMobilePersonWithAccess } from "@/features/mobile/server/person-access";
import { getRequestIp } from "@/features/mobile/server/management-roster";
import { moveStaffRecordBack, readMoveBackEmail } from "@/features/employees/server/move-back";
import logger from "@/lib/logger";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

/** The email a moved person can go back to, or null. */
export async function GET(req: NextRequest, context: RouteContext) {
  const auth = await requireMobileAuth(req);
  if ("response" in auth) return auth.response;
  if (!auth.permissions.canManageEmployees) {
    return NextResponse.json({ error: API_ERRORS.CANNOT_MANAGE_EMPLOYEES }, { status: 403 });
  }

  const { id } = await context.params;
  try {
    const email = await readMoveBackEmail({
      serviceClient: auth.serviceClient,
      orgId: auth.currentOrg.id,
      empId: id,
      canGrantElevatedRoles: async () =>
        auth.permissions.isSuperAdmin || auth.permissions.isGridmaster,
    });
    return NextResponse.json(mobilePersonMoveBackStateSchema.parse({ email }));
  } catch (error) {
    logger.error({ error, empId: id }, "reading whether a person can move back failed");
    return NextResponse.json({ error: API_ERRORS.SERVICE_UNAVAILABLE }, { status: 500 });
  }
}

/**
 * The app's Move back to old email. Fresh proof first, as on web, then the same
 * shared move back; the organization is the token's, never one the client names.
 */
export async function POST(req: NextRequest, context: RouteContext) {
  const auth = await requireMobileSensitiveActionAuth(req);
  if ("response" in auth) return auth.response;

  if (!auth.permissions.canManageEmployees) {
    return NextResponse.json({ error: API_ERRORS.CANNOT_MANAGE_EMPLOYEES }, { status: 403 });
  }

  const parsed = mobilePersonMoveBackBodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: API_ERRORS.INVALID_INPUT }, { status: 400 });
  }

  const { id } = await context.params;
  const orgId = auth.currentOrg.id;
  const result = await moveStaffRecordBack({
    serviceClient: auth.serviceClient,
    orgId,
    actor: { id: auth.user.id, email: auth.user.email ?? null },
    canGrantElevatedRoles: async () =>
      auth.permissions.isSuperAdmin || auth.permissions.isGridmaster,
    empId: id,
    expectedVersion: parsed.data.expectedVersion,
    requestContext: { ipAddress: getRequestIp(req), userAgent: req.headers.get("user-agent") },
  });
  if ("response" in result) return result.response;

  try {
    const loaded = await loadMobilePersonWithAccess(auth.serviceClient, orgId, id);
    if (!loaded) throw new Error("moved person not found");
    return NextResponse.json(
      mobilePersonMoveBackResponseSchema.parse({ success: true, person: loaded.person }),
    );
  } catch (error) {
    // The move back has committed; the app refetches the person when this fails.
    logger.error({ error, empId: id }, "reloading a person after a move back failed");
    return NextResponse.json(
      { error: "They were moved back, but we couldn't show it here. Open their page again." },
      { status: 500 },
    );
  }
}
