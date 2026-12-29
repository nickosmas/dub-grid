import { getServiceClient } from "@/lib/supabase-service";
import { API_ERRORS } from "@dubgrid/client-errors";
import { getRateLimitConfigStatus } from "@/lib/rate-limit";
import { serverEnv } from "@/lib/env.server";
import { fetchWithTimeout, isRequestTimeout } from "@/lib/fetch-with-timeout";

export const dynamic = "force-dynamic";

// Well inside the uptime monitor's 10s request timeout, so a hung Upstash call
// is reported as a degraded 503 rather than a probe that never answers.
const REDIS_PING_TIMEOUT_MS = 3_000;

/**
 * GET /api/health
 * Public health check endpoint for uptime monitors.
 * Checks DB and Redis connectivity.
 */
export async function GET() {
  const checks: Record<string, { status: string; latencyMs?: number; error?: string }> = {};

  // Check Supabase DB connectivity
  const dbStart = Date.now();
  try {
    const client = getServiceClient();
    const { error } = await client.from("organizations").select("id").limit(1);
    checks.db = error
      ? { status: "error", error: API_ERRORS.UNEXPECTED, latencyMs: Date.now() - dbStart }
      : { status: "ok", latencyMs: Date.now() - dbStart };
  } catch {
    checks.db = { status: "error", error: "connection failed", latencyMs: Date.now() - dbStart };
  }

  // Check Redis connectivity
  const redisStart = Date.now();
  try {
    const rateLimitConfig = getRateLimitConfigStatus();
    const redisUrl = serverEnv?.UPSTASH_REDIS_REST_URL;
    const redisToken = serverEnv?.UPSTASH_REDIS_REST_TOKEN;
    if (!redisUrl || !redisToken) {
      checks.redis = rateLimitConfig.productionReady
        ? { status: "unconfigured" }
        : { status: "error", error: rateLimitConfig.message ?? "Redis env vars are missing" };
    } else {
      const res = await fetchWithTimeout(
        `${redisUrl}/ping`,
        { headers: { Authorization: `Bearer ${redisToken}` } },
        REDIS_PING_TIMEOUT_MS,
      );
      checks.redis = res.ok
        ? { status: "ok", latencyMs: Date.now() - redisStart }
        : { status: "error", error: `HTTP ${res.status}`, latencyMs: Date.now() - redisStart };
    }
  } catch (err) {
    checks.redis = {
      status: "error",
      error: isRequestTimeout(err) ? "timed out" : "connection failed",
      latencyMs: Date.now() - redisStart,
    };
  }

  const allHealthy = Object.values(checks).every(
    (c) => c.status === "ok" || c.status === "unconfigured",
  );

  return Response.json(
    {
      status: allHealthy ? "ok" : "degraded",
      timestamp: new Date().toISOString(),
      version: process.env.npm_package_version || "unknown",
      checks,
      // Every scheduled job refuses to run without its secret. Reported here
      // rather than as unhealthy: the app itself still works.
      scheduledJobs: serverEnv?.CRON_SECRET ? "configured" : "not configured",
    },
    { status: allHealthy ? 200 : 503 },
  );
}
