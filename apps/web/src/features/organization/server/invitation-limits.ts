import { NextResponse } from "next/server";
import { API_ERRORS } from "@dubgrid/client-errors";
import {
  apiLimiter,
  checkRateLimit,
  emailTargetLimiter,
  hashEmail,
  inviteLimiter,
} from "@/lib/rate-limit";
import { retryAfterSeconds } from "@/lib/retry-after";

type Limiter = Parameters<typeof checkRateLimit>[0];

async function refuseOverLimit(
  limits: ReadonlyArray<readonly [Limiter, string]>,
): Promise<NextResponse | null> {
  for (const [limiter, key] of limits) {
    const limit = await checkRateLimit(limiter, key);
    if (limit.misconfigured) {
      return NextResponse.json({ error: API_ERRORS.SERVICE_UNAVAILABLE }, { status: 503 });
    }
    if (limit.limited) {
      return NextResponse.json(
        { error: API_ERRORS.RATE_LIMITED },
        { status: 429, headers: { "Retry-After": String(retryAfterSeconds(limit.reset)) } },
      );
    }
  }
  return null;
}

/** Per sender, and per recipient so one inbox can't be flooded. Web and the app share both. */
export function refuseInvitationOverLimit(
  actorId: string,
  email: string,
): Promise<NextResponse | null> {
  return refuseOverLimit([
    [inviteLimiter, actorId],
    [emailTargetLimiter, `invite-email:${hashEmail(email.trim().toLowerCase())}`],
  ]);
}

export function refuseContactCheckOverLimit(actorId: string): Promise<NextResponse | null> {
  return refuseOverLimit([[apiLimiter, actorId]]);
}
