import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { API_ERRORS } from "@dubgrid/client-errors";
import { logLegalHold } from "@/app/api/gridmaster/_lib/legal-holds";
import {
  endLegalHold,
  mayHandleHold,
  readOpenLegalHold,
} from "@/features/gridmaster/server/legal-holds";
import { requirePlatformPermission, requireSensitiveActionAuth } from "@/lib/api-auth";
import { validateCsrfOrigin } from "@/lib/csrf";
import logger from "@/lib/logger";
import { getServiceClient } from "@/lib/supabase-service";

const refuse = (error: string, status: number) => NextResponse.json({ error }, { status });

/** DELETE: ends a legal hold, so what it kept is removed when it is due. The hold stays on record. */
export async function DELETE(req: NextRequest, context: { params: Promise<{ holdId: string }> }) {
  const csrfError = validateCsrfOrigin(req);
  if (csrfError) return csrfError;
  const auth = await requirePlatformPermission(req, "people.data.manage");
  if ("response" in auth) return auth.response;
  const assurance = await requireSensitiveActionAuth(req);
  if ("response" in assurance) return assurance.response;
  const id = z.guid().safeParse((await context.params).holdId);
  if (!id.success) return refuse(API_ERRORS.INVALID_INPUT, 400);
  try {
    const db = getServiceClient();
    const subject = await readOpenLegalHold(db, id.data);
    // One the caller may not handle reads as gone, so it isn't given away.
    if (
      !subject ||
      !(await mayHandleHold(db, { id: auth.user.id, access: auth.access }, subject)) ||
      !(await endLegalHold(db, id.data, auth.user.id))
    ) {
      return refuse("That legal hold has already ended. Refresh to see it.", 409);
    }
    await logLegalHold(req, auth.user, db, "ended", subject);
    return NextResponse.json({ success: true });
  } catch (error) {
    logger.error({ error }, "Failed to end a legal hold");
    return refuse("Couldn't end that legal hold. Try again.", 500);
  }
}
