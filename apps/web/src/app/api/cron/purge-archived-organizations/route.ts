import { NextRequest, NextResponse } from "next/server";
import { API_ERRORS } from "@dubgrid/client-errors";
import { isLiveSubscriptionStatus } from "@dubgrid/domain";
import { getServiceClient } from "@/lib/supabase-service";
import logger from "@/lib/logger";
import * as Sentry from "@/lib/sentry";
import { isAccountHeld, readHeldOrganizations } from "@/lib/db/legal-holds";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { serverEnv } from "@/lib/env.server";
import { bearerMatchesSecret } from "@/lib/cron-auth";
import { noteJobProblem, recordedJob } from "@/features/gridmaster/server/job-runs";
import { deleteUserAccountWithCleanup } from "@/features/account/server/account-deletion";
import { isPlatformTeamAccount, readPlatformLead } from "@/lib/platform-team";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const RETENTION_DAYS = 90;
/** A run's share of work, so one run stays well inside its time limit. */
const ORGANIZATIONS_PER_RUN = 5;
const ACCOUNTS_PER_RUN = 100;
/** No account is started after this, so the run ends by itself and the rest wait for tomorrow. */
const ACCOUNTS_UNTIL_MS = 45_000;

/** Organizations due to go whose subscription never ended: deleting one would lose the only link to it. */
async function readStillBilled(
  db: ReturnType<typeof getServiceClient>,
  cutoff: string,
): Promise<string[]> {
  const { data, error } = await db
    .from("subscriptions")
    .select("org_id, status, organizations!inner(archived_at)")
    .not("stripe_subscription_id", "is", null)
    .lte("organizations.archived_at", cutoff);
  if (error) throw error;
  return (data ?? [])
    .filter((row) => isLiveSubscriptionStatus(row.status as string))
    .map((row) => row.org_id as string);
}

/**
 * Whether deleting `userId` loses nothing: no membership in any other
 * organization (an offboarded one can still be restored), and not a
 * Gridmaster or an internal account.
 */
async function isOrphanAccount(
  db: ReturnType<typeof getServiceClient>,
  userId: string,
): Promise<boolean> {
  const [{ count, error }, { data: profile, error: profileError }, lead, onTeam] =
    await Promise.all([
      db
        .from("organization_memberships")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId),
      db.from("profiles").select("is_internal").eq("id", userId).maybeSingle(),
      readPlatformLead(db, userId),
      isPlatformTeamAccount(db, userId),
    ]);
  if (error || profileError) throw error ?? profileError;
  if ((count ?? 0) > 0 || onTeam) return false;
  return lead === null && profile?.is_internal !== true;
}

/**
 * Runs daily via the vercel.json crons block (F-203). An organization deleted
 * more than 90 days ago is deleted for good with its staff data, and each
 * account that belonged to it and to no other organization goes with it.
 */
async function run(req: NextRequest) {
  const secret = serverEnv?.CRON_SECRET;
  if (!secret) {
    logger.error("CRON_SECRET not configured; refusing to run purge-archived-organizations");
    return NextResponse.json({ error: "Not configured" }, { status: 503 });
  }
  if (!bearerMatchesSecret(req.headers.get("authorization"), secret)) {
    return NextResponse.json({ error: API_ERRORS.UNAUTHORIZED }, { status: 401 });
  }
  if (!(await isFeatureEnabled("cron_purge_archived_orgs"))) {
    return NextResponse.json({ ok: true, skipped: true, reason: "disabled" });
  }

  const startedAt = Date.now();
  const db = getServiceClient();
  const cutoff = new Date(Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000).toISOString();
  let kept: string[];
  try {
    const [held, billed] = await Promise.all([
      readHeldOrganizations(db),
      readStillBilled(db, cutoff),
    ]);
    if (billed.length > 0) {
      noteJobProblem(
        `Kept ${billed.length} archived ${billed.length === 1 ? "organization" : "organizations"} still subscribed in Stripe.`,
      );
    }
    kept = [...new Set([...held, ...billed])];
  } catch (error) {
    logger.error({ error }, "purge-archived-organizations: reading what to keep failed");
    return NextResponse.json({ error: API_ERRORS.UNEXPECTED }, { status: 500 });
  }
  const archived = db
    .from("organizations")
    .select("id")
    .eq("workspace_kind", "real")
    .not("archived_at", "is", null)
    .lte("archived_at", cutoff);
  const { data: due, error } = await (
    kept.length > 0 ? archived.not("id", "in", `(${kept.join(",")})`) : archived
  )
    .order("archived_at", { ascending: true })
    .limit(ORGANIZATIONS_PER_RUN);
  if (error) {
    logger.error({ error }, "purge-archived-organizations: query failed");
    return NextResponse.json({ error: API_ERRORS.UNEXPECTED }, { status: 500 });
  }

  let purged = 0;
  const failures: string[] = [];
  for (const org of due ?? []) {
    const orgId = org.id as string;
    const { error: purgeError } = await db.rpc("purge_archived_organization", {
      p_org_id: orgId,
    });
    if (purgeError) {
      failures.push(orgId);
      Sentry.captureException(purgeError, { extra: { orgId, context: "org-purge" } });
      logger.error({ error: purgeError, orgId }, "purge-archived-organizations: purge failed");
      continue;
    }
    purged += 1;
  }

  // A purge lists its accounts, and each stays listed until it's settled, so
  // one a stopped or failed run left behind is taken up again here.
  const { data: waiting, error: waitingError } = await db
    .from("accounts_of_purged_organizations")
    .select("user_id")
    .order("queued_at", { ascending: true })
    .limit(ACCOUNTS_PER_RUN);
  if (waitingError) {
    logger.error({ error: waitingError }, "purge-archived-organizations: reading accounts failed");
    return NextResponse.json({ error: API_ERRORS.UNEXPECTED }, { status: 500 });
  }

  let accountsDeleted = 0;
  let accountsFailed = 0;
  for (const { user_id: userId } of (waiting ?? []) as { user_id: string }[]) {
    if (Date.now() - startedAt > ACCOUNTS_UNTIL_MS) break;
    try {
      if (await isAccountHeld(db, userId)) continue;
      if (await isOrphanAccount(db, userId)) {
        await deleteUserAccountWithCleanup({
          serviceClient: db,
          userId,
          actorId: null,
          actorEmail: null,
          reason: "organization_purged",
        });
        accountsDeleted += 1;
      }
      const { error: settledError } = await db
        .from("accounts_of_purged_organizations")
        .delete()
        .eq("user_id", userId);
      if (settledError) throw settledError;
    } catch (accountError) {
      accountsFailed += 1;
      Sentry.captureException(accountError, { extra: { userId, context: "org-purge" } });
      logger.error(
        { error: accountError, userId },
        "purge-archived-organizations: account deletion failed",
      );
    }
  }
  if (accountsFailed > 0) {
    noteJobProblem(
      `Couldn't delete ${accountsFailed} ${accountsFailed === 1 ? "account" : "accounts"} of deleted organizations. The next run tries again.`,
    );
  }

  return NextResponse.json(
    { ok: failures.length === 0, purged, accountsDeleted, failed: failures.length },
    { status: failures.length === 0 ? 200 : 500 },
  );
}

export const GET = recordedJob("purge-archived-organizations", run);
