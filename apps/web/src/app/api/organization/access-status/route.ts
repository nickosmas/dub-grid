import { orgDb } from "@/lib/db/org-db";
import { NextResponse, type NextRequest } from "next/server";
import { evaluateOrgBillingAccess, ORG_ACCESS_SELECT } from "@/lib/billing-policy";
import { requireAuthenticatedUserWithClaims } from "@/lib/api-auth";
import { getServiceClient } from "@/lib/supabase-service";
import { CacheKey, cacheDel } from "@/lib/cache";
import * as Sentry from "@/lib/sentry";
import { readPlatformLead } from "@/lib/platform-team";

export const dynamic = "force-dynamic";

// Same columns as the org-access read in proxy.ts, which reads the database
// behind a 10-second memo. This recovery check reads the source of truth too.
// The organization row is also cached inside the bootstrap, whose billing lock
// sends a super admin to billing recovery, so that copy is dropped: otherwise a
// cleared hold kept redirecting them for up to its TTL.
type OrgAccessRow = {
  suspended_at: string | null;
  archived_at: string | null;
  subscription_status: string | null;
  trial_ends_at: string | null;
  /** The billing policy override columns (see ORG_ACCESS_SELECT). */
  [column: string]: unknown;
} | null;

/**
 * Reports whether the organization gate would still hold this caller.
 *
 * Deliberately outside requireOrgPermissions: that helper answers a locked
 * organization with a canned 403 and nothing else, which is exactly the state
 * this route exists to describe. It returns no organization data beyond the
 * gate the caller is already looking at.
 */
export async function GET(req: NextRequest) {
  const auth = await requireAuthenticatedUserWithClaims(req);
  if ("response" in auth) return auth.response;

  const orgId = typeof auth.claims.org_id === "string" ? auth.claims.org_id : null;
  // No org claim means the proxy skips the gate entirely for this caller.
  if (!orgId) return NextResponse.json({ available: true, state: "active" });

  let org: OrgAccessRow;
  let canViewAccessDetails = false;
  try {
    const serviceClient = getServiceClient();
    const [membershipResult, profileResult, lead] = await Promise.all([
      orgDb(serviceClient, orgId)
        .query("organization_memberships", (rows) => rows.select("org_role"))
        .eq("user_id", auth.user.id)
        .is("archived_at", null)
        .maybeSingle(),
      serviceClient
        .from("profiles")
        .select("deactivated_at, scheduled_deletion_at")
        .eq("id", auth.user.id)
        .maybeSingle(),
      readPlatformLead(serviceClient, auth.user.id),
    ]);
    if (membershipResult.error) throw membershipResult.error;
    if (profileResult.error) throw profileResult.error;

    const liveGridmaster =
      lead !== null &&
      profileResult.data != null &&
      profileResult.data.deactivated_at == null &&
      profileResult.data.scheduled_deletion_at == null;
    if (!liveGridmaster && !membershipResult.data) {
      return NextResponse.json({ available: false, state: "unavailable" });
    }
    canViewAccessDetails = liveGridmaster || membershipResult.data?.org_role === "super_admin";

    const { data, error } = await serviceClient
      .from("organizations")
      .select(ORG_ACCESS_SELECT)
      .eq("id", orgId)
      .maybeSingle();
    if (error) throw error;
    org = (data as OrgAccessRow) ?? null;
    await cacheDel(CacheKey.organization(orgId));
  } catch (error) {
    Sentry.captureException(error, { extra: { context: "organization-access-status" } });
    // A cache or database blip must never read as "your organization is open" —
    // that would send the caller into a reload the gate immediately undoes.
    return NextResponse.json({
      available: false,
      state: canViewAccessDetails ? "unknown" : "unavailable",
    });
  }

  if (org?.archived_at) {
    return NextResponse.json({
      available: false,
      state: canViewAccessDetails ? "archived" : "unavailable",
    });
  }

  const billingAccess = await evaluateOrgBillingAccess(getServiceClient(), org);

  // Mirrors the proxy: a super admin can recover billing themselves, so it
  // never parks them on the gate page while the trial clock is unstarted.
  const canRecoverBilling = canViewAccessDetails;
  const available =
    !billingAccess.isLocked && (billingAccess.state !== "trial_pending" || canRecoverBilling);

  return NextResponse.json({
    available,
    state: canViewAccessDetails ? billingAccess.state : available ? "active" : "unavailable",
  });
}
