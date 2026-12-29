import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { API_ERRORS } from "@dubgrid/client-errors";
import { logLegalHold } from "@/app/api/gridmaster/_lib/legal-holds";
import { HOLD_REASON_LIMIT, type HoldSubject } from "@/features/gridmaster/legal-holds";
import { readRequestSubject } from "@/features/gridmaster/server/data-requests";
import {
  listLegalHolds,
  mayHandleHold,
  startLegalHold,
} from "@/features/gridmaster/server/legal-holds";
import { requirePlatformPermission, requireSensitiveActionAuth } from "@/lib/api-auth";
import { validateCsrfOrigin } from "@/lib/csrf";
import logger from "@/lib/logger";
import { getServiceClient } from "@/lib/supabase-service";

export const dynamic = "force-dynamic";

const id = z.guid().toLowerCase();
const subjectSchema = z.union([z.strictObject({ userId: id }), z.strictObject({ orgId: id })]);
const reasonSchema = z.string().trim().min(1).max(HOLD_REASON_LIMIT);

const refuse = (error: string, status: number) => NextResponse.json({ error }, { status });

/** GET: one person's or organization's legal holds, or every open one. */
export async function GET(req: NextRequest) {
  const auth = await requirePlatformPermission(req, "people.data.manage");
  if ("response" in auth) return auth.response;
  const query = Object.fromEntries(req.nextUrl.searchParams);
  const subject = subjectSchema.safeParse(query);
  if (Object.keys(query).length > 0 && !subject.success) {
    return refuse(API_ERRORS.INVALID_INPUT, 400);
  }
  try {
    return NextResponse.json({
      holds: await listLegalHolds(
        getServiceClient(),
        { id: auth.user.id, access: auth.access },
        subject.data,
      ),
    });
  } catch (error) {
    logger.error({ error }, "Failed to load legal holds");
    return refuse("Couldn't load the legal holds. Refresh and try again.", 500);
  }
}

async function exists(
  db: ReturnType<typeof getServiceClient>,
  subject: HoldSubject,
): Promise<boolean> {
  if ("userId" in subject) return (await readRequestSubject(db, subject.userId)) !== null;
  const { data, error } = await db
    .from("organizations")
    .select("id")
    .eq("id", subject.orgId)
    .eq("workspace_kind", "real")
    .maybeSingle();
  if (error) throw error;
  return data !== null;
}

/** POST: keeps someone's records until the hold is ended. */
export async function POST(req: NextRequest) {
  const csrfError = validateCsrfOrigin(req);
  if (csrfError) return csrfError;
  const auth = await requirePlatformPermission(req, "people.data.manage");
  if ("response" in auth) return auth.response;
  const assurance = await requireSensitiveActionAuth(req);
  if ("response" in assurance) return assurance.response;
  const { reason: typed, ...rest } = (await req.json().catch(() => null)) ?? {};
  const subject = subjectSchema.safeParse(rest);
  const reason = reasonSchema.safeParse(typed);
  if (!subject.success || !reason.success) return refuse(API_ERRORS.INVALID_INPUT, 400);
  try {
    const db = getServiceClient();
    const caller = { id: auth.user.id, access: auth.access };
    if (!(await mayHandleHold(db, caller, subject.data))) {
      return refuse("Only someone above them on the team can do that.", 403);
    }
    if (!(await exists(db, subject.data))) {
      return refuse("Couldn't find them. Refresh and try again.", 404);
    }
    if (
      !(await startLegalHold(db, subject.data, { reason: reason.data, startedBy: auth.user.id }))
    ) {
      return refuse("They already have a legal hold. Refresh to see it.", 409);
    }
    await logLegalHold(req, auth.user, db, "started", subject.data);
    return NextResponse.json({ success: true });
  } catch (error) {
    logger.error({ error }, "Failed to start a legal hold");
    return refuse("Couldn't start that legal hold. Try again.", 500);
  }
}
