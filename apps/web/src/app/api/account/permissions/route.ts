import { orgDb } from "@/lib/db/org-db";
import { NextRequest, NextResponse } from "next/server";
import { Timer, withTiming } from "@/lib/server-timing";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isManagementUser, isOnSchedule } from "@dubgrid/domain";
import type { AdminPermissions, OrganizationRole } from "@/types";
import { buildPerms } from "@/features/permissions/shared";
import { getImpersonationFromCookie } from "@/lib/impersonation";
import { verifyImpersonationSession } from "@/lib/impersonation-server";
import { requireAuthenticatedUserWithClaims } from "@/lib/api-auth";
import { readOrganizationView } from "@/lib/organization-view-request";
import { getServiceClient } from "@/lib/supabase-service";
import { isCallerInactive } from "@/app/api/shared/permissions";
import logger from "@/lib/logger";
import { readPlatformLead } from "@/lib/platform-team";

export const dynamic = "force-dynamic";

function jsonError(message: string, status = 500) {
  return NextResponse.json({ error: message }, { status });
}

interface SelfEmploymentFlags {
  // True when the caller's own employees row (in the effective org) has a
  // scheduled focus area — i.e. they appear on the schedule grid.
  isOnSchedule: boolean;
  // True when the caller's own employees row has management department
  // access. Combined with isOnSchedule, this is how the web nav (Header.tsx)
  // detects "management-only, non-admin" accounts that should only see
  // Schedule + People, never Dashboard. Matches the naming already used by
  // ProfilePage.tsx's isOnSchedule and DirectoryPerson.isManagementUser.
  isManagementUser: boolean;
  // The caller's own avatar color in the effective org (155), so the header
  // avatar matches their row on People and in presence. Null without a row.
  ownAvatarColor: number | null;
}

const NO_SELF_EMPLOYMENT_FLAGS: SelfEmploymentFlags = {
  isOnSchedule: false,
  isManagementUser: false,
  ownAvatarColor: null,
};

async function getSelfEmploymentFlags(
  serviceClient: SupabaseClient,
  userId: string,
  orgId: string | null,
): Promise<SelfEmploymentFlags> {
  if (!orgId) return NO_SELF_EMPLOYMENT_FLAGS;
  const { data } = await orgDb(serviceClient, orgId)
    .query("employees", (rows) => rows.select("focus_area_ids, department_ids, avatar_color"))
    .eq("user_id", userId)
    .maybeSingle();
  const focusAreaIds = (data?.focus_area_ids as number[] | null) ?? [];
  const departmentIds = (data?.department_ids as number[] | null) ?? [];
  return {
    isOnSchedule: isOnSchedule(focusAreaIds),
    isManagementUser: isManagementUser(departmentIds),
    ownAvatarColor: (data?.avatar_color as number | null | undefined) ?? null,
  };
}

async function handleGET(req: NextRequest, timer: Timer) {
  try {
    const auth = await timer.time("auth", () => requireAuthenticatedUserWithClaims(req));
    if ("response" in auth) {
      return auth.response;
    }

    const serviceClient = getServiceClient();
    const impersonation = getImpersonationFromCookie(req.headers.get("cookie") ?? "");

    // effectiveRole/orgId reflect the actual authenticated caller, not an
    // impersonation target — an impersonating gridmaster should still get
    // nagged about their own MFA status, not the target user's.
    //
    // Derived from auth.claims (already sandbox-rewritten by
    // requireAuthenticatedUserWithClaims: org_id -> the sandbox) rather than re-decoding the raw access token — the raw
    // token never reflects sandbox mode, which previously caused this route
    // (and therefore usePermissions() everywhere it's consumed) to report the
    // real org while the user was banner-confirmed to be sandboxed.
    const claimOrgId = typeof auth.claims.org_id === "string" ? auth.claims.org_id : null;
    const claimOrgRole = (auth.claims.org_role as string) || "user";
    const effectiveRole = auth.claims.platform_role === "gridmaster" ? "gridmaster" : claimOrgRole;
    const orgId = claimOrgId;

    if (impersonation && auth.claims.platform_role === "gridmaster") {
      // The cookie is client-writable — cross-check its sessionId against
      // the authoritative impersonation_sessions row before trusting
      // targetOrgId/targetUserId, rather than the cookie's own copies.
      const verified = await verifyImpersonationSession(
        serviceClient,
        impersonation.sessionId,
        auth.user.id,
        auth.sessionId,
      );

      if (verified) {
        const { data: targetMembership } = await orgDb(serviceClient, verified.targetOrgId)
          .query("organization_memberships", (rows) => rows.select("org_role, admin_permissions"))
          .eq("user_id", verified.targetUserId)
          .is("archived_at", null)
          .single();
        const targetRole = verified.targetOrgRole as OrganizationRole;

        return NextResponse.json({
          permissions: buildPerms(
            targetRole,
            verified.targetOrgId,
            false,
            (targetMembership?.admin_permissions as AdminPermissions | null) ?? null,
            true,
          ),
        });
      }
      // No matching active session — fall through and report the caller's
      // own (real) permissions instead of trusting the stale/forged cookie.
    }

    const viewing = await readOrganizationView(req, auth.user.id, auth.sessionId);
    if (viewing) {
      if ("response" in viewing) return viewing.response;
      const { view } = viewing;
      const person = view.targetUserId
        ? await getSelfEmploymentFlags(serviceClient, view.targetUserId, view.orgId)
        : NO_SELF_EMPLOYMENT_FLAGS;
      return NextResponse.json({
        permissions: buildPerms(view.orgRole, view.orgId, false, view.adminPermissions, true),
        isOnSchedule: person.isOnSchedule,
        isManagementUser: person.isManagementUser,
      });
    }

    // Gridmasters always have full access — they don't have an employees row in
    // the org they're viewing.
    if (effectiveRole === "gridmaster") {
      return NextResponse.json({
        permissions: buildPerms(effectiveRole, orgId, false),
      });
    }

    const [inactive, employmentFlags, membershipResult] = await Promise.all([
      orgId ? isCallerInactive(serviceClient, auth.user.id, orgId) : Promise.resolve(false),
      getSelfEmploymentFlags(serviceClient, auth.user.id, orgId),
      orgId
        ? orgDb(serviceClient, orgId)
            .query("organization_memberships", (rows) => rows.select("org_role, admin_permissions"))
            .eq("user_id", auth.user.id)
            .is("archived_at", null)
            .maybeSingle()
        : Promise.resolve(null),
    ]);

    // The org_role claim trails the database after any role change, Super
    // Admin included: the membership row is written immediately, but an access
    // token that is already issued cannot be re-minted, so the claim can name
    // the old role for up to a refresh interval. Resolve the role from the
    // membership row for the effective org rather than trusting the claim, or
    // the client renders the wrong tier, including the wrong onboarding flow,
    // then the right one the moment the token catches up. A sandbox owner's
    // row in the sandbox matches their own role, so this holds there too.
    //
    // A missing row fails closed to "user": the JWT hook only issues an org
    // claim while the membership is valid, so no row here means it was archived
    // after the token was minted.
    if (orgId) {
      const data = membershipResult?.data;
      const dbRole = (data?.org_role as OrganizationRole | null) ?? "user";
      return NextResponse.json({
        permissions: buildPerms(
          dbRole,
          orgId,
          false,
          (data?.admin_permissions as AdminPermissions | null) ?? null,
          false,
          inactive,
        ),
        ...employmentFlags,
        ...(auth.claims.in_sample === true ? { inSample: true } : {}),
      });
    }

    const [{ data: profile }, lead] = await Promise.all([
      serviceClient.from("profiles").select("org_id").eq("id", auth.user.id).single(),
      readPlatformLead(serviceClient, auth.user.id),
    ]);

    if (lead) {
      return NextResponse.json({
        permissions: buildPerms("gridmaster", null, false),
      });
    }

    if (profile?.org_id) {
      const { data: membership } = await orgDb(serviceClient, profile.org_id)
        .query("organization_memberships", (rows) => rows.select("org_role, admin_permissions"))
        .eq("user_id", auth.user.id)
        .single();

      if (membership) {
        const [profileInactive, profileEmploymentFlags] =
          profile.org_id === orgId
            ? [inactive, employmentFlags]
            : await Promise.all([
                isCallerInactive(serviceClient, auth.user.id, profile.org_id),
                getSelfEmploymentFlags(serviceClient, auth.user.id, profile.org_id),
              ]);
        return NextResponse.json({
          permissions: buildPerms(
            membership.org_role as OrganizationRole,
            profile.org_id,
            false,
            (membership.admin_permissions as AdminPermissions | null) ?? null,
            false,
            profileInactive,
          ),
          ...profileEmploymentFlags,
        });
      }
    }

    return NextResponse.json({
      permissions: buildPerms(effectiveRole, orgId, false, null, false, inactive),
      ...employmentFlags,
    });
  } catch (error) {
    logger.error({ error }, "account permissions GET failed");
    return jsonError("We couldn't load your permissions. Refresh and try again.");
  }
}

export const GET = withTiming(handleGET);
