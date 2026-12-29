import { chunkIds } from "@/features/notifications/server/contact-eligibility";
import { fetchAllRowsResult } from "@/lib/db/shared";
import { NextRequest, NextResponse } from "next/server";
import { API_ERRORS } from "@dubgrid/client-errors";
import { getServiceClient } from "@/lib/supabase-service";
import logger from "@/lib/logger";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { serverEnv } from "@/lib/env.server";
import { bearerMatchesSecret } from "@/lib/cron-auth";
import { recordedJob } from "@/features/gridmaster/server/job-runs";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Runs daily via the vercel.json crons block. Garbage-collects abandoned Test
// Sandbox organizations. The sandbox cookie's maxAge is 7 days
// (SANDBOX_COOKIE_MAX_AGE_SECONDS in api/test-sandbox/route.ts), so any
// sandbox whose cookie has expired with no re-entry is abandoned — re-entry
// reuses the existing row via findActiveSandboxForUser but does not bump
// created_at, so age-based deletion won't reap an actively-reused sandbox.
// 14 days (roughly 2x the cookie lifetime) gives slack for a re-entry right
// at cookie expiry without leaving orphans around indefinitely.
//
// Auth: Vercel cron sends `Authorization: Bearer ${CRON_SECRET}`. Reject any
// request that doesn't carry it; the route is otherwise unauthenticated.
const STALE_AFTER_MS = 14 * 24 * 60 * 60 * 1000;

async function run(req: NextRequest) {
  const secret = serverEnv?.CRON_SECRET;
  if (!secret) {
    logger.error("CRON_SECRET not configured — refusing to run sandbox-cleanup");
    return NextResponse.json({ error: "Not configured" }, { status: 503 });
  }
  if (!bearerMatchesSecret(req.headers.get("authorization"), secret)) {
    return NextResponse.json({ error: API_ERRORS.UNAUTHORIZED }, { status: 401 });
  }
  if (!(await isFeatureEnabled("cron_sandbox_cleanup"))) {
    // 200, not 503 — this is an intentional gridmaster kill-switch flip, not a
    // misconfiguration, and a status-code-only monitor shouldn't treat it as one.
    return NextResponse.json({ ok: true, skipped: true, reason: "disabled" });
  }

  const db = getServiceClient();
  const cutoff = new Date(Date.now() - STALE_AFTER_MS).toISOString();

  const { data: stale, error } = await fetchAllRowsResult<{ id: string }>((from, to) =>
    db
      .from("organizations")
      .select("id")
      .eq("workspace_kind", "sandbox")
      // Defense in depth: no code path creates a sandbox row without an owner
      // today, but this cron is unattended and has no per-user scoping, so
      // require it explicitly rather than relying solely on workspace_kind.
      .not("sandbox_owner_user_id", "is", null)
      .lt("created_at", cutoff)
      .order("id")
      .range(from, to),
  );
  if (error) {
    logger.error({ error }, "sandbox-cleanup: query failed");
    return NextResponse.json({ error: API_ERRORS.UNEXPECTED }, { status: 500 });
  }
  if (!stale?.length) {
    return NextResponse.json({ ok: true, deleted: 0 });
  }

  // FK cascades (organization_memberships, employees, departments, etc.) take
  // care of child rows — same reliance as deleteSandboxForUser.
  for (const ids of chunkIds(stale.map((org) => org.id))) {
    const { error: delErr } = await db.from("organizations").delete().in("id", ids);
    if (delErr) {
      logger.error({ delErr }, "sandbox-cleanup: delete failed");
      return NextResponse.json({ error: "Delete failed" }, { status: 500 });
    }
  }

  return NextResponse.json({ ok: true, deleted: stale.length });
}

export const GET = recordedJob("sandbox-cleanup", run);
