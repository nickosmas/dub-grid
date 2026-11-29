import { NextRequest, NextResponse } from "next/server";
import { API_ERRORS } from "@dubgrid/client-errors";
import { z } from "zod";
import { fetchSelfWorkProfileSnapshot } from "@/features/account/server";
import { requireAuthenticatedUser } from "@/lib/api-auth";
import { requireSelfServiceOrg } from "@/app/api/shared/permissions";
import logger from "@/lib/logger";

const querySchema = z.object({
  orgId: z.guid().optional(),
});

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuthenticatedUser(req);
    if ("response" in auth) {
      return auth.response;
    }

    const parsed = querySchema.safeParse({
      orgId: req.nextUrl.searchParams.get("orgId") ?? undefined,
    });
    if (!parsed.success) {
      return NextResponse.json({ error: API_ERRORS.INVALID_REQUEST }, { status: 400 });
    }

    let effectiveOrgId: string | null = null;
    if (parsed.data.orgId) {
      const orgAuth = await requireSelfServiceOrg(req, parsed.data.orgId);
      if ("response" in orgAuth) return orgAuth.response;
      effectiveOrgId = orgAuth.orgId;
    }

    return NextResponse.json(await fetchSelfWorkProfileSnapshot(auth.user.id, effectiveOrgId));
  } catch (error) {
    logger.error({ error }, "account self GET failed");
    return NextResponse.json(
      { error: "We couldn't load your profile. Refresh and try again." },
      { status: 500 },
    );
  }
}
