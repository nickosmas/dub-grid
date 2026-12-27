import { NextRequest, NextResponse } from "next/server";
import {
  canManageProfileChangeRequests,
  updateSelfProfileDetails,
} from "@/features/account/server";
import { requireAuthenticatedUserWithClaims } from "@/lib/api-auth";
import { validateCsrfOrigin } from "@/lib/csrf";
import logger from "@/lib/logger";
import { requireSelfServiceOrg } from "@/app/api/shared/permissions";
import { getServiceClient } from "@/lib/supabase-service";
import {
  buildStaffValidationErrorResponse,
  getStaffFieldErrorsFromZod,
} from "@/lib/staff-validation";
import { platformAccessFromClaims } from "@dubgrid/authz";
import { staffNameSchema } from "@dubgrid/contracts";
import { z } from "zod";

const accountProfileUpdateSchema = z.object({
  firstName: staffNameSchema,
  lastName: staffNameSchema,
  orgId: z.guid().nullable(),
});

export async function PATCH(req: NextRequest) {
  const csrfError = validateCsrfOrigin(req);
  if (csrfError) return csrfError;

  try {
    const auth = await requireAuthenticatedUserWithClaims(req);
    if ("response" in auth) {
      return auth.response;
    }
    const parsed = accountProfileUpdateSchema.safeParse(await req.json());
    if (!parsed.success) {
      return buildStaffValidationErrorResponse(getStaffFieldErrorsFromZod(parsed.error));
    }

    const serviceClient = getServiceClient();
    // auth.claims is already sandbox-rewritten by requireAuthenticatedUserWithClaims
    // (org_id -> sandbox org, org_role -> their role in it) — derive from it directly
    // rather than re-decoding the raw access token, which would ignore sandbox mode.
    const claimOrgId = typeof auth.claims.org_id === "string" ? auth.claims.org_id : null;
    const claimOrgRole = (auth.claims.org_role as string) || "user";
    // A team account belongs to no organization, so nobody else keeps its name.
    const effectiveRole =
      platformAccessFromClaims(auth.claims).length > 0 ? "gridmaster" : claimOrgRole;
    const requestedOrgId = parsed.data.orgId ?? claimOrgId;
    // Whether a manager edits directly is their role in the session's
    // organization, not one the browser names (F-217).
    let targetOrgId: string | null = null;
    if (requestedOrgId) {
      const orgAuth = await requireSelfServiceOrg(req, requestedOrgId);
      if ("response" in orgAuth) return orgAuth.response;
      targetOrgId = orgAuth.orgId;
    }
    const canEditDirectly =
      effectiveRole === "gridmaster" ||
      (targetOrgId
        ? await canManageProfileChangeRequests({
            serviceClient,
            actorId: auth.user.id,
            orgId: targetOrgId,
          })
        : false);

    if (canEditDirectly) {
      const result = await updateSelfProfileDetails({
        userId: auth.user.id,
        firstName: parsed.data.firstName,
        lastName: parsed.data.lastName,
        orgId: targetOrgId,
      });
      return NextResponse.json(result);
    }

    return NextResponse.json(
      {
        error: "Only an admin can change these details. Ask for a change instead.",
      },
      { status: 403 },
    );
  } catch (error) {
    logger.error({ error }, "account profile PATCH failed");
    return NextResponse.json(
      { error: "We couldn't save your account details. Try again." },
      { status: 500 },
    );
  }
}
