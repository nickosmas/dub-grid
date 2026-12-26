import type { SupabaseClient } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { API_ERRORS } from "@dubgrid/client-errors";
import { PLATFORM_STAFF_ROLES, type PlatformStaffRole } from "@dubgrid/authz";
import { writeGridmasterAuditLog } from "@/app/api/gridmaster/_lib/audit";
import type { PlatformTeamAction, PlatformTeamMember } from "@/features/gridmaster/team";
import {
  createAnonClient,
  createRequestSupabaseClient,
  requirePlatformPermission,
  requireSensitiveActionAuth,
  stepUpResponseForRefusal,
} from "@/lib/api-auth";
import { endUserSessions } from "@/lib/auth/revocation";
import { validateCsrfOrigin } from "@/lib/csrf";
import logger from "@/lib/logger";
import { findAuthUserByEmail } from "@/lib/supabase-admin-users";
import { getServiceClient } from "@/lib/supabase-service";

const role = z.enum(PLATFORM_STAFF_ROLES);
const name = z.string().trim().min(1).max(100);

const teamActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("add"),
    email: z.email().trim().toLowerCase(),
    firstName: name,
    lastName: name,
    role,
  }),
  z.object({ action: z.literal("changeRole"), userId: z.guid(), role }),
  z.object({ action: z.literal("setActive"), userId: z.guid(), active: z.boolean() }),
  z.object({ action: z.literal("remove"), userId: z.guid() }),
]) satisfies z.ZodType<PlatformTeamAction>;

const REFUSALS: Record<string, { error: string; status: number }> = {
  TEAM_ACCOUNT_NOT_FOUND: {
    error: "We couldn't find that team member. Refresh and try again.",
    status: 404,
  },
  TEAM_ACCOUNT_IS_OWNER: { error: "That account is an Owner already.", status: 409 },
  TEAM_ACCOUNT_IN_ORGANIZATION: {
    error: "That account belongs to an organization. Use a different email.",
    status: 409,
  },
};

type RpcError = { message?: string; code?: string };

async function refusalResponse(req: NextRequest, error: RpcError): Promise<NextResponse | null> {
  const stepUp = await stepUpResponseForRefusal(req, error);
  if (stepUp) return stepUp;
  const refusal = REFUSALS[error.message ?? ""];
  return refusal ? NextResponse.json({ error: refusal.error }, { status: refusal.status }) : null;
}

async function loadTeam(client: SupabaseClient): Promise<PlatformTeamMember[]> {
  const [owners, assignments] = await Promise.all([
    client.from("profiles").select("id").eq("platform_role", "gridmaster"),
    client.from("platform_role_assignments").select("user_id, role").is("revoked_at", null),
  ]);
  if (owners.error) throw owners.error;
  if (assignments.error) throw assignments.error;

  const roles = new Map<string, PlatformTeamMember["role"]>();
  for (const row of assignments.data ?? []) roles.set(row.user_id, row.role as PlatformStaffRole);
  for (const row of owners.data ?? []) roles.set(row.id, "owner");
  const ids = [...roles.keys()];
  if (ids.length === 0) return [];

  const profiles = await client
    .from("profiles")
    .select("id, first_name, last_name, deactivated_at")
    .in("id", ids);
  if (profiles.error) throw profiles.error;

  const members = await Promise.all(
    (profiles.data ?? []).map(async (profile): Promise<PlatformTeamMember> => {
      const { data, error } = await client.auth.admin.getUserById(profile.id);
      if (error) throw error;
      return {
        id: profile.id,
        email: data.user?.email ?? null,
        firstName: profile.first_name ?? null,
        lastName: profile.last_name ?? null,
        role: roles.get(profile.id)!,
        createdAt: data.user?.created_at ?? null,
        lastSignInAt: data.user?.last_sign_in_at ?? null,
        deactivatedAt: profile.deactivated_at ?? null,
      };
    }),
  );
  const order: PlatformTeamMember["role"][] = ["owner", ...PLATFORM_STAFF_ROLES];
  return members.sort(
    (left, right) =>
      order.indexOf(left.role) - order.indexOf(right.role) ||
      (left.email ?? "").localeCompare(right.email ?? ""),
  );
}

/** Someone holding one of the five roles now; an Owner is changed through the accounts route. */
async function findStaffMember(client: SupabaseClient, userId: string) {
  const { data, error } = await client
    .from("platform_role_assignments")
    .select("role")
    .eq("user_id", userId)
    .is("revoked_at", null)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const account = await client.auth.admin.getUserById(userId);
  if (account.error) throw account.error;
  return { role: data.role as PlatformStaffRole, email: account.data.user?.email ?? null };
}

export async function GET(req: NextRequest) {
  try {
    const auth = await requirePlatformPermission(req, "team.manage");
    if ("response" in auth) return auth.response;
    return NextResponse.json({ members: await loadTeam(getServiceClient()) });
  } catch (error) {
    logger.error({ err: error, path: "/api/gridmaster/team" }, "gridmaster team GET failed");
    return NextResponse.json(
      { error: "We couldn't load the team. Refresh and try again." },
      { status: 500 },
    );
  }
}

export async function POST(req: NextRequest) {
  const csrfError = validateCsrfOrigin(req);
  if (csrfError) return csrfError;

  try {
    const auth = await requirePlatformPermission(req, "team.manage");
    if ("response" in auth) return auth.response;
    const assurance = await requireSensitiveActionAuth(req);
    if ("response" in assurance) return assurance.response;

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: API_ERRORS.INVALID_BODY }, { status: 400 });
    }
    const parsed = teamActionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: API_ERRORS.INVALID_INPUT }, { status: 400 });
    }

    const input = parsed.data;
    const client = getServiceClient();
    const audit = (action: string, resourceId: string, details: Record<string, unknown>) =>
      writeGridmasterAuditLog({
        serviceClient: client,
        actor: auth.user,
        action,
        resourceType: "user",
        resourceId,
        details: { targetUserId: resourceId, ...details },
        request: req,
      });

    if (input.action === "add") {
      const added = await addMember(req, client, input);
      if ("response" in added) return added.response;
      await audit("gridmaster_team.added", added.userId, {
        targetEmail: input.email,
        toRole: input.role,
      });
      return NextResponse.json({
        success: true,
        userId: added.userId,
        accountCreated: added.accountCreated,
        emailSent: added.emailSent,
      });
    }

    if (input.userId.toLowerCase() === auth.user.id.toLowerCase()) {
      return NextResponse.json(
        { error: "You can't change your own team access." },
        { status: 400 },
      );
    }
    const member = await findStaffMember(client, input.userId);
    if (!member?.email) {
      const { error, status } = REFUSALS.TEAM_ACCOUNT_NOT_FOUND;
      return NextResponse.json({ error }, { status });
    }

    if (input.action === "setActive") {
      const { error } = await client
        .from("profiles")
        .update({
          deactivated_at: input.active ? null : new Date().toISOString(),
          deactivated_by: input.active ? null : auth.user.id,
        })
        .eq("id", input.userId);
      if (error) throw error;
      if (!input.active) await endUserSessions(input.userId);
      await audit(
        input.active ? "gridmaster_team.reactivated" : "gridmaster_team.deactivated",
        input.userId,
        { targetEmail: member.email },
      );
      return NextResponse.json({ success: true });
    }

    const requestClient = createRequestSupabaseClient(req);
    const { error } =
      input.action === "changeRole"
        ? await requestClient.rpc("assign_platform_role", {
            p_email: member.email,
            p_role: input.role,
          })
        : await requestClient.rpc("revoke_platform_role", { p_user_id: input.userId });
    if (error) {
      const refusal = await refusalResponse(req, error);
      if (refusal) return refusal;
      throw error;
    }
    // The database blocks refresh for five minutes; this ends the sign-ins themselves.
    await endUserSessions(input.userId);
    await audit(
      input.action === "changeRole" ? "gridmaster_team.role_changed" : "gridmaster_team.removed",
      input.userId,
      {
        targetEmail: member.email,
        fromRole: member.role,
        ...(input.action === "changeRole" ? { toRole: input.role } : {}),
      },
    );
    return NextResponse.json({ success: true });
  } catch (error) {
    logger.error({ err: error, path: "/api/gridmaster/team" }, "gridmaster team POST failed");
    return NextResponse.json({ error: "We couldn't change the team. Try again." }, { status: 500 });
  }
}

/**
 * Gives an email a role, creating its account when there is none: DubGrid
 * accounts otherwise start from an organization's invitation, and a team
 * account belongs to no organization. A new account sets its password from the
 * emailed link.
 */
async function addMember(
  req: NextRequest,
  client: SupabaseClient,
  input: Extract<PlatformTeamAction, { action: "add" }>,
): Promise<
  { response: NextResponse } | { userId: string; accountCreated: boolean; emailSent: boolean }
> {
  let createdId: string | null = null;
  if (!(await findAuthUserByEmail(input.email))) {
    const created = await client.auth.admin.createUser({
      email: input.email,
      email_confirm: true,
      user_metadata: { first_name: input.firstName, last_name: input.lastName },
    });
    // The lookup also answers null when it fails, so an account may exist after all.
    if (created.error && created.error.code !== "email_exists") throw created.error;
    createdId = created.data.user?.id ?? null;
  }

  const { data, error } = await createRequestSupabaseClient(req).rpc("assign_platform_role", {
    p_email: input.email,
    p_role: input.role,
  });
  if (error) {
    if (createdId) await client.auth.admin.deleteUser(createdId);
    const refusal = await refusalResponse(req, error);
    if (refusal) return { response: refusal };
    throw error;
  }
  const userId = (data as { user_id: string }).user_id;
  if (!createdId) {
    await endUserSessions(userId);
    return { userId, accountCreated: false, emailSent: false };
  }

  // A new account has no earlier session to shut out, and the lock that does it
  // would refuse their first sign-in for five minutes.
  const unlocked = await client.from("jwt_refresh_locks").delete().eq("user_id", createdId);
  if (unlocked.error) {
    logger.error({ err: unlocked.error }, "team add: sign-in lock was not cleared");
  }
  const reset = await createAnonClient().auth.resetPasswordForEmail(input.email, {
    redirectTo: `${new URL(req.url).origin}/reset-password`,
  });
  if (reset.error) logger.error({ err: reset.error }, "team add: password email failed");
  return { userId, accountCreated: true, emailSent: !reset.error };
}
