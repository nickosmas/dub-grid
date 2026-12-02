import { after, NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { API_ERRORS } from "@dubgrid/client-errors";
import { validateCsrfOrigin } from "@/lib/csrf";
import { getServiceClient } from "@/lib/supabase-service";
import { apiLimiter, checkRateLimit } from "@/lib/rate-limit";
import { retryAfterSeconds } from "@/lib/retry-after";
import { apiErrorResponse } from "@/lib/error-handling";
import { dispatchNotificationEvent } from "@/features/notifications/server/events";
import { deadInvitationResponse, isDeadInvitationError } from "@/lib/auth/invitation-capability";

const bodySchema = z.object({
  token: z.string().trim().pipe(z.guid()),
});

/**
 * Accepts an invitation for someone the sign-in hook turns away because they
 * can't enter any organization they belong to (F-229). Unauthenticated by
 * design: they can't get a session, so the invitation token is the
 * credential, and `accept_invitation_while_locked_out` (152) refuses anyone
 * who could sign in and accept as usual.
 */
export async function POST(req: NextRequest) {
  const csrfError = validateCsrfOrigin(req);
  if (csrfError) return csrfError;

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "anonymous";
  const limit = await checkRateLimit(apiLimiter, `invite-accept-locked-out:${ip}`);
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
  if (!parsed.success) {
    return NextResponse.json({ error: API_ERRORS.INVALID_INPUT }, { status: 400 });
  }

  try {
    const { data, error } = await getServiceClient().rpc("accept_invitation_while_locked_out", {
      p_token: parsed.data.token,
    });
    if (error) {
      if (isDeadInvitationError(error)) return deadInvitationResponse();
      if (error.message?.includes("SIGN_IN_TO_ACCEPT")) {
        return NextResponse.json(
          { error: "Sign in to accept this invitation.", code: "SIGN_IN_TO_ACCEPT" },
          { status: 409 },
        );
      }
      throw error;
    }

    const orgId = data.org_id as string;
    const userId = data.user_id as string;
    const invitationId = (data.invitation_id as string | null | undefined) ?? null;
    // A bare promise could be cut off when the serverless function finishes.
    after(() =>
      dispatchNotificationEvent(userId, {
        action: "invitation_accepted",
        orgId,
        acceptedUserId: userId,
        invitationId,
      }),
    );

    return NextResponse.json({
      status: data.status as string,
      orgId,
      role: data.role as string,
      orgSlug: (data.org_slug as string | null) ?? null,
    });
  } catch (error) {
    if (isDeadInvitationError(error)) return deadInvitationResponse();
    return apiErrorResponse(error, "We couldn't accept your invitation. Try again.");
  }
}
