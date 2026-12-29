import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { API_ERRORS } from "@dubgrid/client-errors";
import { EMAIL_RESULT_KEYS, type GridmasterEmailPage } from "@/features/gridmaster/emails";
import { listEmails } from "@/features/gridmaster/server/emails";
import { requirePlatformPermission } from "@/lib/api-auth";
import { serverEnv } from "@/lib/env.server";
import logger from "@/lib/logger";
import * as Sentry from "@/lib/sentry";
import { getServiceClient } from "@/lib/supabase-service";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 50;

const querySchema = z.object({
  orgId: z.string().uuid().optional(),
  noOrg: z.literal("true").optional(),
  result: z.enum(EMAIL_RESULT_KEYS).optional(),
  search: z.string().trim().min(1).max(254).optional(),
  userId: z.string().uuid().optional(),
  page: z.coerce.number().int().min(0).max(1000).default(0),
});

/** GET: the emails the app sent, newest first, and what became of each. */
export async function GET(req: NextRequest) {
  // The roles that send an invitation again are the ones who need to know it bounced.
  const auth = await requirePlatformPermission(req, "invitations.manage");
  if ("response" in auth) return auth.response;

  const parsed = querySchema.safeParse(Object.fromEntries(req.nextUrl.searchParams));
  if (!parsed.success) {
    return NextResponse.json({ error: API_ERRORS.INVALID_INPUT }, { status: 400 });
  }
  const { orgId, noOrg, result, search, userId, page } = parsed.data;

  try {
    const db = getServiceClient();
    const connected = Boolean(serverEnv?.RESEND_WEBHOOK_SECRET);
    let recipient: string | undefined;
    if (userId) {
      const { data, error } = await db.auth.admin.getUserById(userId);
      if (error) throw error;
      recipient = data.user?.email;
      if (!recipient) {
        return NextResponse.json({
          emails: [],
          hasNext: false,
          connected,
        } satisfies GridmasterEmailPage);
      }
    }
    const found = await listEmails(
      db,
      { orgId, noOrg: noOrg === "true", result, search, recipient },
      { limit: PAGE_SIZE, offset: page * PAGE_SIZE },
    );
    return NextResponse.json({ ...found, connected } satisfies GridmasterEmailPage);
  } catch (error) {
    Sentry.captureException(error, { extra: { context: "gridmaster-emails" } });
    logger.error({ error }, "Failed to load sent emails");
    return NextResponse.json(
      { error: "Couldn't load the emails. Refresh and try again." },
      { status: 500 },
    );
  }
}
