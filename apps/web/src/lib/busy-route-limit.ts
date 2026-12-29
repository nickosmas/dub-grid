import { NextResponse } from "next/server";
import { API_ERRORS } from "@dubgrid/client-errors";
import { busyRouteLimiter, checkRateLimit } from "@/lib/rate-limit";
import { retryAfterSeconds } from "@/lib/retry-after";

/** After Redis fails to answer, saves stop waiting on it for this long. */
const REDIS_PAUSE_MS = 30_000;
let pausedUntil = 0;

/**
 * Stops one signed-in person, or a client stuck in a loop, from repeating a
 * busy route without end. A guard against runaway use, not a security check,
 * so when Redis can't answer the request goes through.
 */
export async function refuseRunawayUse(
  route: "schedule-manage" | "schedule-requests" | "settings-config" | "employees-manage",
  userId: string,
): Promise<NextResponse | null> {
  if (Date.now() < pausedUntil) return null;
  const { limited, reset, misconfigured } = await checkRateLimit(
    busyRouteLimiter,
    `${route}:${userId}`,
  );
  if (misconfigured) {
    pausedUntil = Date.now() + REDIS_PAUSE_MS;
    return null;
  }
  if (!limited) return null;
  return NextResponse.json(
    { error: API_ERRORS.RATE_LIMITED },
    { status: 429, headers: { "Retry-After": String(retryAfterSeconds(reset)) } },
  );
}
