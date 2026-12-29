import { NextRequest, NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { API_ERRORS } from "@dubgrid/client-errors";
import { deleteUserAccountWithCleanup } from "@/features/account/server/account-deletion";
import { ACCOUNTS_DELETED_A_DAY, type UnusedAccount } from "@/features/gridmaster/deleted-accounts";
import { readUnusedAccounts } from "@/features/gridmaster/server/deleted-accounts";
import { noteJobProblem, recordedJob } from "@/features/gridmaster/server/job-runs";
import { bearerMatchesSecret } from "@/lib/cron-auth";
import { serverEnv } from "@/lib/env.server";
import { readHeldAccounts } from "@/lib/db/legal-holds";
import { isSwitchedOn } from "@/lib/feature-flags";
import logger from "@/lib/logger";
import * as Sentry from "@/lib/sentry";
import { getServiceClient } from "@/lib/supabase-service";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** When a run starts no more deletions, which leaves the last one time to finish. */
const STOP_AFTER_MS = 40_000;

const isDue = ({ kind, dueOn }: UnusedAccount, now: number) =>
  kind !== "terminated" && dueOn !== null && Date.parse(dueOn) <= now;

/** People still waiting for a copy of their data, which goes with the account. */
async function readOpenRequests(db: SupabaseClient): Promise<Set<string>> {
  const { data, error } = await db.from("data_requests").select("user_id").eq("status", "open");
  if (error) throw error;
  return new Set((data ?? []).map((row) => row.user_id as string));
}

/**
 * Runs daily via the vercel.json crons block (item 73i), and does nothing until
 * someone turns it on. Deletes accounts nobody can use once they are due, and
 * keeps a record of each. Terminated accounts are never deleted here.
 */
async function run(req: NextRequest) {
  const secret = serverEnv?.CRON_SECRET;
  if (!secret) {
    logger.error("CRON_SECRET not configured; refusing to run delete-unused-accounts");
    return NextResponse.json({ error: "Not configured" }, { status: 503 });
  }
  if (!bearerMatchesSecret(req.headers.get("authorization"), secret)) {
    return NextResponse.json({ error: API_ERRORS.UNAUTHORIZED }, { status: 401 });
  }
  if (!(await isSwitchedOn("cron_unused_accounts"))) {
    return NextResponse.json({ ok: true, skipped: true, reason: "disabled" });
  }

  const started = Date.now();
  const db = getServiceClient();
  try {
    const [unused, waiting, held] = await Promise.all([
      readUnusedAccounts(db),
      readOpenRequests(db),
      readHeldAccounts(db),
    ]);
    const due = [...unused]
      .filter(([id, account]) => isDue(account, started) && !held.has(id))
      .map(([id]) => id);
    const ready = due.filter((id) => !waiting.has(id));

    let accountsDeleted = 0;
    let failed = 0;
    for (const userId of ready) {
      if (accountsDeleted === ACCOUNTS_DELETED_A_DAY) break;
      if (Date.now() - started > STOP_AFTER_MS) break;
      try {
        // Someone may have invited them since the list was read.
        const account = (await readUnusedAccounts(db, userId)).get(userId);
        if (!account || !isDue(account, started)) continue;
        await deleteUserAccountWithCleanup({
          serviceClient: db,
          userId,
          actorId: null,
          actorEmail: null,
          reason: "unused",
        });
        accountsDeleted += 1;
      } catch (error) {
        failed += 1;
        Sentry.captureException(error, { extra: { userId, context: "delete-unused-accounts" } });
        logger.error({ error, userId }, "delete-unused-accounts: deletion failed");
      }
    }
    if (failed > 0) {
      noteJobProblem(`Couldn't delete ${failed} ${failed === 1 ? "account" : "accounts"}.`);
    }
    return NextResponse.json({
      ok: failed === 0,
      accountsDeleted,
      waitingOnDataRequests: due.length - ready.length,
    });
  } catch (error) {
    Sentry.captureException(error, { extra: { context: "delete-unused-accounts" } });
    logger.error({ error }, "delete-unused-accounts: failed");
    return NextResponse.json({ error: API_ERRORS.UNEXPECTED }, { status: 500 });
  }
}

export const GET = recordedJob("delete-unused-accounts", run);
