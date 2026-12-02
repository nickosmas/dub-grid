import { after } from "next/server";
import { z } from "zod";
import { API_ERRORS } from "@dubgrid/client-errors";
import { createAnonClient } from "@/lib/api-auth";
import {
  apiLimiter,
  checkRateLimit,
  hashEmail,
  passwordResetLimiter,
  peekRateLimit,
  recoverySurgeLimiter,
} from "@/lib/rate-limit";
import { writeSecurityAuditEvent } from "@/lib/auth/security-audit";
import { clientEnv } from "@/lib/env";

const inputSchema = z.object({ email: z.string().trim().email() });

function response(body: unknown, status = 200, headers?: HeadersInit): Response {
  return Response.json(body, { status, headers });
}

/**
 * Where the reset link sends someone: the request's own origin when it is
 * DubGrid's domain or one of its organizations, else the configured site, so
 * a forged Host header can't aim the link elsewhere (F-209).
 */
export function resetLinkOrigin(request: Request): string {
  const url = new URL(request.url);
  const base = (clientEnv?.NEXT_PUBLIC_BASE_DOMAIN || "").toLowerCase();
  if (!base) return url.origin;
  const host = url.hostname.toLowerCase();
  if (host === base || host.endsWith(`.${base}`)) return url.origin;
  const site = clientEnv?.NEXT_PUBLIC_SITE_URL;
  return site ? new URL(site).origin : `https://${base}`;
}

function sourceKey(request: Request): string {
  return (
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip")?.trim() ||
    "unknown"
  );
}

export async function handleRecoveryRequest(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return response({ success: false, error: API_ERRORS.INVALID_BODY }, 400);
  }

  const parsed = inputSchema.safeParse(body);
  if (!parsed.success) {
    return response({ success: false, error: API_ERRORS.INVALID_INPUT }, 400);
  }

  const targetHash = hashEmail(parsed.data.email);
  const limits = await Promise.all([
    checkRateLimit(apiLimiter, `recovery:source:${sourceKey(request)}`),
    checkRateLimit(passwordResetLimiter, `recovery:target:${targetHash}`),
    peekRateLimit(recoverySurgeLimiter, "recovery:global"),
  ]);

  if (limits.some((limit) => limit.misconfigured)) {
    await writeSecurityAuditEvent({
      event: "security.auth.recovery",
      outcome: "failed",
      reason: "service_unavailable",
      metadata: { targetHash },
    });
    return response({ success: false, error: API_ERRORS.SERVICE_UNAVAILABLE }, 503);
  }

  const denied = limits.filter((limit) => limit.limited);
  if (denied.length > 0) {
    const retryAfter = Math.max(
      1,
      ...denied.map((limit) => (limit.reset ? Math.ceil((limit.reset - Date.now()) / 1000) : 60)),
    );
    await writeSecurityAuditEvent({
      event: "security.auth.recovery",
      outcome: "throttled",
      reason: "rate_limited",
      metadata: { targetHash },
    });
    return response(
      { success: false, error: "Too many requests. Wait a few minutes and try again." },
      429,
      { "Retry-After": String(retryAfter) },
    );
  }
  after(() => checkRateLimit(recoverySurgeLimiter, "recovery:global"));

  // Answered before Supabase Auth is asked. It returns at once for an unknown
  // address but sends mail for a real one, and only a real account can hit its
  // per-user send interval or a mail failure, so waiting for it, or passing its
  // 429 or 5xx through, would tell the caller the address has an account.
  const origin = resetLinkOrigin(request);
  after(() => sendRecoveryEmail(parsed.data.email, origin, targetHash));
  return response({ success: true });
}

async function sendRecoveryEmail(email: string, origin: string, targetHash: string): Promise<void> {
  const { error } = await createAnonClient().auth.resetPasswordForEmail(email, {
    redirectTo: `${origin}/reset-password`,
  });
  const status = error?.status ?? 0;
  await writeSecurityAuditEvent({
    event: "security.auth.recovery",
    ...(status === 429
      ? { outcome: "throttled" as const, reason: "rate_limited" as const }
      : status >= 500
        ? { outcome: "failed" as const, reason: "service_unavailable" as const }
        : { outcome: "succeeded" as const, reason: "accepted" as const }),
    metadata: { targetHash },
  });
}
