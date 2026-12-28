import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { API_ERRORS } from "@dubgrid/client-errors";
import { isPasswordAcceptable } from "@dubgrid/domain";
import { writeGridmasterAuditLog } from "@/app/api/gridmaster/_lib/audit";
import {
  acceptTeamInvitation,
  findTeamInvitation,
} from "@/features/gridmaster/server/team-invitations";
import { deadInvitationResponse } from "@/lib/auth/invitation-capability";
import { validateCsrfOrigin } from "@/lib/csrf";
import logger from "@/lib/logger";
import { apiLimiter, checkRateLimit } from "@/lib/rate-limit";
import { retryAfterSeconds } from "@/lib/retry-after";
import * as Sentry from "@/lib/sentry";
import { getServiceClient } from "@/lib/supabase-service";

const bodySchema = z.object({
  token: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  password: z.string().min(1).max(200).optional(),
});

/**
 * An invitation to the DubGrid team. The emailed token is the credential:
 * alone it says whose invitation it is, and with a password it sets that
 * account's first one. A POST both times, so the token stays out of addresses.
 */
export async function POST(req: NextRequest) {
  const csrfError = validateCsrfOrigin(req);
  if (csrfError) return csrfError;

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "anonymous";
  const limit = await checkRateLimit(apiLimiter, `team-invitation:${ip}`);
  if (limit.misconfigured) {
    return NextResponse.json({ error: API_ERRORS.SERVICE_UNAVAILABLE }, { status: 503 });
  }
  if (limit.limited) {
    return NextResponse.json(
      { error: API_ERRORS.RATE_LIMITED },
      { status: 429, headers: { "Retry-After": String(retryAfterSeconds(limit.reset)) } },
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: API_ERRORS.INVALID_BODY }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(body);
  // A cut-off link reads as a dead one, not as a mistake in the form.
  if (!parsed.success) return deadInvitationResponse();
  const { token, password } = parsed.data;

  try {
    const db = getServiceClient();
    if (password === undefined) {
      const invitation = await findTeamInvitation(db, token);
      return invitation ? NextResponse.json({ email: invitation.email }) : deadInvitationResponse();
    }

    if (!isPasswordAcceptable(password)) {
      return NextResponse.json({ error: "Choose a stronger password." }, { status: 400 });
    }
    const joined = await acceptTeamInvitation(db, token, password);
    if (!joined) return deadInvitationResponse();
    try {
      await writeGridmasterAuditLog({
        serviceClient: db,
        actor: { id: joined.userId, email: joined.email },
        action: "gridmaster_team.joined",
        resourceType: "user",
        resourceId: joined.userId,
        details: { targetUserId: joined.userId, targetEmail: joined.email },
        request: req,
      });
    } catch (auditError) {
      // The password is set, and saying otherwise would send them back to a used link.
      logger.error({ err: auditError }, "team invitation: joining was not logged");
    }
    return NextResponse.json({ email: joined.email });
  } catch (error) {
    Sentry.captureException(error, { extra: { context: "team-invitation" } });
    logger.error({ err: error, path: "/api/team-invitation" }, "team invitation failed");
    return NextResponse.json({ error: "Something went wrong. Try again." }, { status: 500 });
  }
}
