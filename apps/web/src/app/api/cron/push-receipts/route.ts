import { NextRequest, NextResponse } from "next/server";
import { API_ERRORS } from "@dubgrid/client-errors";
import { type ExpoPushOutcome, readPushReceipts } from "@dubgrid/mobile-api-core";
import {
  deleteMobilePushTickets,
  disableMobilePushTokens,
  fetchDueMobilePushTickets,
} from "@dubgrid/data-access";
import { getServiceClient } from "@/lib/supabase-service";
import { fetchWithTimeout } from "@/lib/fetch-with-timeout";
import logger from "@/lib/logger";
import * as Sentry from "@/lib/sentry";
import { serverEnv } from "@/lib/env.server";
import { bearerMatchesSecret } from "@/lib/cron-auth";
import { recordedJob } from "@/features/gridmaster/server/job-runs";
import { expoHeaders } from "@/features/mobile/server/push";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MINUTE_MS = 60 * 1000;
/** Expo has a receipt ready within about 15 minutes and keeps it for a day. */
const RECEIPT_READY_MS = 15 * MINUTE_MS;
const RECEIPT_KEPT_MS = 24 * 60 * MINUTE_MS;
/** Expo reads at most 1,000 receipts per request. */
const BATCH_SIZE = 1000;
const MAX_BATCHES = 10;

async function fetchReceipts(ids: string[]): Promise<Record<string, ExpoPushOutcome>> {
  const response = await fetchWithTimeout("https://exp.host/--/api/v2/push/getReceipts", {
    method: "POST",
    headers: expoHeaders(),
    body: JSON.stringify({ ids }),
  });
  if (!response.ok) throw new Error(`Expo receipts failed (${response.status})`);
  const body = (await response.json()) as { data?: Record<string, ExpoPushOutcome> };
  return body.data ?? {};
}

/**
 * Hourly, from the cron-expire-requests workflow (F-273). Reads Expo's
 * receipt for each push ticket old enough to have one, stops sending to the
 * devices it says are gone, and drops tickets once read or past Expo's day.
 */
async function run(req: NextRequest) {
  const secret = serverEnv?.CRON_SECRET;
  if (!secret) {
    logger.error("CRON_SECRET not configured; refusing to run push-receipts");
    return NextResponse.json({ error: "Not configured" }, { status: 503 });
  }
  if (!bearerMatchesSecret(req.headers.get("authorization"), secret)) {
    return NextResponse.json({ error: API_ERRORS.UNAUTHORIZED }, { status: 401 });
  }

  const db = getServiceClient();
  const now = Date.now();
  const readyBefore = new Date(now - RECEIPT_READY_MS).toISOString();
  const expiredBefore = new Date(now - RECEIPT_KEPT_MS).toISOString();
  let read = 0;
  let disabled = 0;
  try {
    for (let batch = 0; batch < MAX_BATCHES; batch += 1) {
      const tickets = await fetchDueMobilePushTickets(db, readyBefore, BATCH_SIZE);
      if (tickets.length === 0) break;
      const receipts = await fetchReceipts(tickets.map((ticket) => ticket.ticketId));
      const outcome = readPushReceipts(tickets, receipts);
      await disableMobilePushTokens(db, outcome.unregisteredTokens);
      if (outcome.errors.length > 0) {
        logger.warn({ errors: outcome.errors }, "push-receipts: Expo reported failed deliveries");
      }
      const expired = tickets
        .filter((ticket) => ticket.createdAt < expiredBefore)
        .map((ticket) => ticket.ticketId);
      const done = [...new Set([...outcome.answeredTicketIds, ...expired])];
      await deleteMobilePushTickets(db, done);
      read += outcome.answeredTicketIds.length;
      disabled += outcome.unregisteredTokens.length;
      // Tickets with no receipt yet stay for the next run; stop rather than reread them.
      if (tickets.length < BATCH_SIZE || done.length < tickets.length) break;
    }
    return NextResponse.json({ ok: true, read, disabled });
  } catch (error) {
    Sentry.captureException(error, { extra: { context: "push-receipts" } });
    logger.error({ error }, "push-receipts: failed");
    return NextResponse.json({ error: API_ERRORS.UNEXPECTED }, { status: 500 });
  }
}

export const GET = recordedJob("push-receipts", run);
