import { NextRequest, NextResponse } from "next/server";
import { API_ERRORS } from "@dubgrid/client-errors";
import { z } from "zod";
import { requirePlatformPermission } from "@/lib/api-auth";
import { getServiceClient } from "@/lib/supabase-service";
import { loadGridmasterOrgHealth } from "@/app/api/gridmaster/_lib/oversight";
import { platformRoleCan, type PlatformTeamRole } from "@dubgrid/authz";
import type { GridmasterOrgHealthSummary } from "@/types";
import logger from "@/lib/logger";

const querySchema = z.object({
  orgId: z.guid().optional(),
});

/** Billing details stay with the roles that work on billing. */
function orgHealthFor(
  role: PlatformTeamRole,
  summary: GridmasterOrgHealthSummary,
): GridmasterOrgHealthSummary {
  if (platformRoleCan(role, "billing.read")) return summary;
  return {
    ...summary,
    riskFlags: summary.riskFlags.filter((flag) => flag !== "billing_risk"),
    billing: {
      subscriptionStatus: null,
      trialStartedAt: null,
      trialEndsAt: null,
      subscriptionSeats: null,
      stripeCustomerId: null,
      trialGraceDays: 0,
    },
  };
}

export async function GET(req: NextRequest) {
  try {
    const auth = await requirePlatformPermission(req, "organizations.read");
    if ("response" in auth) {
      return auth.response;
    }

    const parsed = querySchema.safeParse({
      orgId: req.nextUrl.searchParams.get("orgId") ?? undefined,
    });
    if (!parsed.success) {
      return NextResponse.json({ error: API_ERRORS.INVALID_REQUEST }, { status: 400 });
    }

    const summaries = await loadGridmasterOrgHealth(getServiceClient(), parsed.data.orgId);
    return NextResponse.json({
      organizations: summaries.map((summary) => orgHealthFor(auth.role, summary)),
    });
  } catch (error) {
    logger.error(
      { err: error, path: "/api/gridmaster/org-health" },
      "gridmaster org-health GET failed",
    );
    return NextResponse.json(
      { error: "We couldn't load that organization's health. Refresh and try again." },
      { status: 500 },
    );
  }
}
