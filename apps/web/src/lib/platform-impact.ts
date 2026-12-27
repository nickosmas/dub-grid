import { NextResponse, type NextRequest } from "next/server";
import { writeGridmasterAuditLogAfterCommit } from "@/app/api/gridmaster/_lib/audit";
import {
  checkRateLimit,
  platformImpactAlertLimiter,
  platformImpactLimiter,
} from "@/lib/rate-limit";
import { getServiceClient } from "@/lib/supabase-service";

/**
 * Counts a high-impact change against its author's hour and refuses it past the
 * limit, so one account, mistaken or stolen, can't undo a business in minutes.
 * Call it once the caller has proven who they are and before anything changes.
 */
export async function refuseActionBurst(
  req: NextRequest,
  actor: { id: string; email?: string | null },
): Promise<NextResponse | null> {
  const { limited, reset, misconfigured } = await checkRateLimit(
    platformImpactLimiter,
    `platform-impact:${actor.id}`,
  );
  if (misconfigured) {
    return NextResponse.json(
      { error: "This is unavailable right now. Try again in a few minutes." },
      { status: 503 },
    );
  }
  if (!limited) return null;

  // One entry and one alert an hour, however often the refused person retries.
  const alert = await checkRateLimit(platformImpactAlertLimiter, `platform-impact:${actor.id}`);
  if (!alert.limited) {
    await writeGridmasterAuditLogAfterCommit({
      serviceClient: getServiceClient(),
      actor,
      action: "gridmaster_team.limit_reached",
      resourceType: "user",
      resourceId: actor.id,
      details: { targetUserId: actor.id, targetEmail: actor.email ?? null },
      request: req,
    });
  }
  return NextResponse.json(
    { error: "You reached the hourly limit for changes like this. Try again later." },
    {
      status: 429,
      headers: reset
        ? { "Retry-After": String(Math.max(1, Math.ceil((reset - Date.now()) / 1000))) }
        : undefined,
    },
  );
}
