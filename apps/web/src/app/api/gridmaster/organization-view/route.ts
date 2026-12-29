import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { API_ERRORS } from "@dubgrid/client-errors";
import { scheduleImpersonationNotice } from "@/app/api/gridmaster/_lib/impersonation-notice";
import { endOpenOrganizationViews } from "@/app/api/gridmaster/_lib/organization-view";
import { resolveActors } from "@/features/gridmaster/server/person-record";
import { requirePlatformPermission, requireSensitiveActionAuth } from "@/lib/api-auth";
import { auditOrigin } from "@/lib/audit/origin";
import { formatOrganizationRoleLabel } from "@/lib/client-facing";
import { validateCsrfOrigin } from "@/lib/csrf";
import { orgDb } from "@/lib/db/org-db";
import { UNNAMED_TEAM_MEMBER } from "@/features/gridmaster/team";
import logger from "@/lib/logger";
import { endOrganizationView } from "@/lib/organization-view";
import {
  ORGANIZATION_VIEW_COOKIE_MAX_AGE_SECONDS,
  ORGANIZATION_VIEW_COOKIE_NAME,
  type OrganizationViewCookie,
  type OrganizationViewRole,
} from "@/lib/organization-view-cookie";
import { clearOrganizationView } from "@/lib/organization-view-request";
import { getServiceClient } from "@/lib/supabase-service";

const startSchema = z
  .object({
    action: z.literal("start"),
    orgId: z.guid(),
    role: z.enum(["super_admin", "admin", "user"]).optional(),
    targetUserId: z.guid().optional(),
    reason: z.string().trim().min(10).max(500),
  })
  .refine((value) => Boolean(value.role) !== Boolean(value.targetUserId));

const requestSchema = z.union([startSchema, z.object({ action: z.literal("end") })]);

const historySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
  orgId: z.guid().optional(),
});

type ServiceClient = ReturnType<typeof getServiceClient>;

const refuse = (error: string, status: number) => NextResponse.json({ error }, { status });

/** Who the view follows: a role anyone could have, or one member's own access. */
async function readSubject(
  client: ServiceClient,
  input: z.infer<typeof startSchema>,
): Promise<{ role: OrganizationViewRole; personName: string | null } | null> {
  if (input.role) return { role: input.role, personName: null };
  const targetUserId = input.targetUserId as string;
  const [membership, profile] = await Promise.all([
    orgDb(client, input.orgId)
      .query("organization_memberships", (rows) => rows.select("org_role"))
      .eq("user_id", targetUserId)
      .is("archived_at", null)
      .maybeSingle(),
    client.from("profiles").select("first_name, last_name").eq("id", targetUserId).maybeSingle(),
  ]);
  if (membership.error) throw membership.error;
  if (profile.error) throw profile.error;
  if (!membership.data) return null;
  const name = [profile.data?.first_name, profile.data?.last_name].filter(Boolean).join(" ");
  return {
    role: membership.data.org_role as OrganizationViewRole,
    personName: name || "a team member",
  };
}

export async function POST(req: NextRequest) {
  const csrfError = validateCsrfOrigin(req);
  if (csrfError) return csrfError;

  try {
    const auth = await requirePlatformPermission(req, "impersonation.view");
    if ("response" in auth) return auth.response;

    const parsed = requestSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return refuse(API_ERRORS.INVALID_INPUT, 400);
    const input = parsed.data;
    const client = getServiceClient();

    if (input.action === "end") {
      await endOpenOrganizationViews(client, {
        req,
        viewer: auth.user,
        authSessionId: auth.sessionId,
      });
      const response = NextResponse.json({ success: true });
      clearOrganizationView(response);
      return response;
    }

    const assurance = await requireSensitiveActionAuth(req);
    if ("response" in assurance) return assurance.response;

    const { data: organization, error: organizationError } = await client
      .from("organizations")
      .select("name, workspace_kind, archived_at")
      .eq("id", input.orgId)
      .maybeSingle();
    if (organizationError) throw organizationError;
    if (!organization || organization.workspace_kind === "sandbox") {
      return refuse("Couldn't find that organization. Refresh and try again.", 404);
    }
    if (organization.archived_at) {
      return refuse("This organization is archived. Restore it to view it.", 409);
    }
    const subject = await readSubject(client, input);
    if (!subject) return refuse("That person is no longer in this organization.", 409);

    // One view for each sign-in: starting another leaves the last one.
    await endOpenOrganizationViews(client, {
      req,
      viewer: auth.user,
      authSessionId: auth.sessionId,
    });

    const origin = await auditOrigin();
    const { data: created, error: createError } = await client
      .from("organization_view_sessions")
      .insert({
        viewer_id: auth.user.id,
        auth_session_id: auth.sessionId,
        org_id: input.orgId,
        org_role: subject.role,
        target_user_id: input.targetUserId ?? null,
        reason: input.reason,
        ip_address: origin.ip_address ?? null,
        user_agent: origin.user_agent ?? null,
      })
      .select("session_id, expires_at")
      .single();
    if (createError) throw createError;

    // Looking without a record of it isn't allowed, so a failed entry ends it.
    const { error: auditError } = await client.from("audit_log").insert({
      ...origin,
      org_id: input.orgId,
      actor_id: auth.user.id,
      actor_email: auth.user.email ?? null,
      action: "impersonation.view_started",
      resource_type: "organization_view_session",
      resource_id: created.session_id,
      details: {
        initiated_by: "gridmaster",
        role: subject.role,
        reason: input.reason,
        ...(input.targetUserId ? { targetUserId: input.targetUserId } : {}),
      },
    });
    if (auditError) {
      await endOrganizationView(client, created.session_id as string);
      throw auditError;
    }
    if (input.targetUserId) {
      scheduleImpersonationNotice({
        kind: "start",
        targetUserId: input.targetUserId,
        targetOrgId: input.orgId,
        expiresAt: created.expires_at as string,
      });
    }

    const cookie: OrganizationViewCookie = {
      sessionId: created.session_id as string,
      organizationName: organization.name as string,
      role: subject.role,
      personName: subject.personName,
      personId: input.targetUserId ?? null,
      expiresAt: created.expires_at as string,
    };
    const response = NextResponse.json({ expiresAt: cookie.expiresAt });
    response.cookies.set(ORGANIZATION_VIEW_COOKIE_NAME, JSON.stringify(cookie), {
      path: "/",
      sameSite: "lax",
      secure: req.nextUrl.protocol === "https:",
      maxAge: ORGANIZATION_VIEW_COOKIE_MAX_AGE_SECONDS,
    });
    return response;
  } catch (error) {
    logger.error(
      { err: error, path: "/api/gridmaster/organization-view" },
      "organization view POST failed",
    );
    return refuse("Couldn't start the session. Try again.", 500);
  }
}

/** Every view-only look, newest first, in the shape impersonation history has. */
export async function GET(req: NextRequest) {
  try {
    const auth = await requirePlatformPermission(req, "impersonation.history");
    if ("response" in auth) return auth.response;
    const parsed = historySchema.safeParse({
      limit: req.nextUrl.searchParams.get("limit") ?? undefined,
      offset: req.nextUrl.searchParams.get("offset") ?? undefined,
      orgId: req.nextUrl.searchParams.get("orgId") ?? undefined,
    });
    if (!parsed.success) return refuse(API_ERRORS.INVALID_REQUEST, 400);
    const { limit, offset, orgId } = parsed.data;

    const client = getServiceClient();
    const views = client
      .from("organization_view_sessions")
      .select(
        "session_id, viewer_id, org_id, org_role, target_user_id, reason, ip_address, user_agent, created_at, expires_at, ended_at, organizations(name)",
      );
    const { data, error } = await (orgId ? views.eq("org_id", orgId) : views)
      .order("created_at", { ascending: false })
      .order("session_id")
      .range(offset, offset + limit - 1);
    if (error) throw error;
    const sessions = data ?? [];
    const emails = await resolveActors(
      client,
      sessions.flatMap((row) => [row.viewer_id, row.target_user_id]).filter(Boolean) as string[],
    );

    return NextResponse.json({
      entries: sessions.map((row) => {
        const organization = row.organizations as unknown as { name: string } | null;
        const ranOut = row.ended_at && row.ended_at > row.expires_at;
        return {
          sessionId: row.session_id,
          gridmasterId: row.viewer_id,
          gridmasterEmail: row.viewer_id
            ? (emails[row.viewer_id] ?? "Unknown account")
            : UNNAMED_TEAM_MEMBER,
          targetUserId: row.target_user_id,
          targetEmail: row.target_user_id
            ? (emails[row.target_user_id] ?? "Unknown account")
            : formatOrganizationRoleLabel(row.org_role),
          targetOrgId: row.org_id,
          targetOrgName: organization?.name ?? null,
          justification: row.reason ?? "",
          ipAddress: row.ip_address,
          userAgent: row.user_agent,
          createdAt: row.created_at,
          endedAt: ranOut ? row.expires_at : row.ended_at,
          endReason: row.ended_at ? (ranOut ? "expired" : "manual") : null,
          expiresAt: row.expires_at,
        };
      }),
    });
  } catch (error) {
    logger.error(
      { err: error, path: "/api/gridmaster/organization-view" },
      "organization view GET failed",
    );
    return refuse("Couldn't load the viewing history. Refresh and try again.", 500);
  }
}
