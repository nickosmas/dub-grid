import type { SupabaseClient } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { API_ERRORS } from "@dubgrid/client-errors";
import { platformRoleCan } from "@dubgrid/authz";
import { writeGridmasterAuditLog } from "@/app/api/gridmaster/_lib/audit";
import { formatOwnerMoment } from "@/features/gridmaster/server/owner-alerts";
import { successionFrom, type SuccessionAction } from "@/features/gridmaster/succession";
import { requirePlatformPermission, requireSensitiveActionAuth } from "@/lib/api-auth";
import { endUserSessions } from "@/lib/auth/revocation";
import { validateCsrfOrigin } from "@/lib/csrf";
import logger from "@/lib/logger";
import { refuseActionBurst } from "@/lib/platform-impact";
import { getServiceClient } from "@/lib/supabase-service";

const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("name"), userId: z.guid().nullable() }),
  z.object({ action: z.literal("refuse") }),
  z.object({ action: z.literal("request") }),
  z.object({ action: z.literal("withdraw") }),
  z.object({ action: z.literal("complete") }),
]) satisfies z.ZodType<SuccessionAction>;

const REFUSALS: Record<string, { error: string; status: number }> = {
  SUCCESSION_NOT_OWNER: { error: "Only an Owner can make this change.", status: 403 },
  SUCCESSION_NOT_SUCCESSOR: { error: "You are not the successor.", status: 403 },
  SUCCESSION_NEEDS_ADMINISTRATOR: {
    error: "The successor must be an active Administrator.",
    status: 409,
  },
  SUCCESSION_ALREADY_REQUESTED: { error: "You already asked. Refresh the page.", status: 409 },
  SUCCESSION_NOT_REQUESTED: { error: "There is no request waiting.", status: 409 },
  SUCCESSION_TOO_EARLY: { error: "The seven days have not passed yet.", status: 409 },
};

const AUDIT_ACTIONS: Record<SuccessionAction["action"], string> = {
  name: "gridmaster_succession.named",
  refuse: "gridmaster_succession.refused",
  request: "gridmaster_succession.requested",
  withdraw: "gridmaster_succession.withdrawn",
  complete: "gridmaster_succession.completed",
};

async function readRow(client: SupabaseClient) {
  const { data, error } = await client
    .from("platform_succession")
    .select("successor_id, requested_at")
    .maybeSingle();
  if (error) throw error;
  return data;
}

async function emailOf(client: SupabaseClient, userId: string): Promise<string | null> {
  const { data, error } = await client.auth.admin.getUserById(userId);
  if (error) throw error;
  return data.user?.email ?? null;
}

/** An Owner sees the arrangement; an Administrator sees it only when it is theirs. */
export async function GET(req: NextRequest) {
  try {
    const auth = await requirePlatformPermission(req, "team.manage");
    if ("response" in auth) return auth.response;
    const succession = successionFrom(await readRow(getServiceClient()));
    const visible =
      platformRoleCan(auth.access, "team.owners") || succession?.successorId === auth.user.id;
    return NextResponse.json({ succession: visible ? succession : null });
  } catch (error) {
    logger.error({ err: error }, "gridmaster succession GET failed");
    return NextResponse.json(
      { error: "We couldn't load the successor. Refresh and try again." },
      { status: 500 },
    );
  }
}

/**
 * Names a successor, refuses their request, or takes the successor's own steps.
 * The database runs these for the server only, so every one of them is recorded
 * and every Owner is told.
 */
export async function POST(req: NextRequest) {
  const csrfError = validateCsrfOrigin(req);
  if (csrfError) return csrfError;

  try {
    const auth = await requirePlatformPermission(req, "team.manage");
    if ("response" in auth) return auth.response;
    const assurance = await requireSensitiveActionAuth(req);
    if ("response" in assurance) return assurance.response;
    const burst = await refuseActionBurst(req, auth.user);
    if (burst) return burst;

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: API_ERRORS.INVALID_BODY }, { status: 400 });
    }
    const parsed = actionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: API_ERRORS.INVALID_INPUT }, { status: 400 });
    }

    const input = parsed.data;
    const client = getServiceClient();
    const caller = auth.user.id;
    const before = await readRow(client);
    const { data, error } =
      input.action === "name"
        ? await client.rpc("name_platform_successor", {
            p_actor_id: caller,
            p_successor_id: input.userId,
          })
        : input.action === "refuse"
          ? await client.rpc("refuse_platform_succession", { p_actor_id: caller })
          : await client.rpc("advance_platform_succession", {
              p_actor_id: caller,
              p_step: input.action,
            });
    if (error) {
      const refusal = REFUSALS[error.message];
      if (refusal) return NextResponse.json({ error: refusal.error }, { status: refusal.status });
      throw error;
    }

    const successorId =
      input.action === "name"
        ? (input.userId ?? before?.successor_id ?? null)
        : input.action === "refuse"
          ? (data as string)
          : caller;
    // Nobody was named and nobody is: nothing happened.
    if (successorId) {
      await writeGridmasterAuditLog({
        serviceClient: client,
        actor: auth.user,
        action:
          input.action === "name" && !input.userId
            ? "gridmaster_succession.cleared"
            : AUDIT_ACTIONS[input.action],
        resourceType: "user",
        resourceId: successorId,
        details: {
          targetUserId: successorId,
          targetEmail: await emailOf(client, successorId),
          ...(input.action === "request" ? { availableAt: formatOwnerMoment(data as string) } : {}),
        },
        request: req,
      });
    }
    // Their next sign-in is as an Owner.
    if (input.action === "complete") await endUserSessions(caller);
    return NextResponse.json({ success: true });
  } catch (error) {
    logger.error({ err: error }, "gridmaster succession POST failed");
    return NextResponse.json({ error: "We couldn't save this. Try again." }, { status: 500 });
  }
}
