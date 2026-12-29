import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { API_ERRORS } from "@dubgrid/client-errors";
import { writeGridmasterAuditLog } from "@/app/api/gridmaster/_lib/audit";
import { buildDataCopy, dataCopyResponse } from "@/features/account/server/data-copy";
import {
  markDataRequestCopied,
  readOpenDataRequest,
  readRequestSubject,
} from "@/features/gridmaster/server/data-requests";
import { requirePlatformPermission, requireSensitiveActionAuth } from "@/lib/api-auth";
import { validateCsrfOrigin } from "@/lib/csrf";
import logger from "@/lib/logger";
import { refuseActionBurst } from "@/lib/platform-impact";
import { getServiceClient } from "@/lib/supabase-service";

export const maxDuration = 60;

/** POST: the file to send someone who asked for a copy of their data. */
export async function POST(req: NextRequest, context: { params: Promise<{ requestId: string }> }) {
  const csrfError = validateCsrfOrigin(req);
  if (csrfError) return csrfError;
  const auth = await requirePlatformPermission(req, "people.data.manage");
  if ("response" in auth) return auth.response;
  const assurance = await requireSensitiveActionAuth(req);
  if ("response" in assurance) return assurance.response;
  const id = z.guid().safeParse((await context.params).requestId);
  if (!id.success) return NextResponse.json({ error: API_ERRORS.INVALID_INPUT }, { status: 400 });
  const burst = await refuseActionBurst(req, auth.user);
  if (burst) return burst;
  try {
    const db = getServiceClient();
    const request = await readOpenDataRequest(db, id.data);
    const subject = request?.kind === "copy" && (await readRequestSubject(db, request.userId));
    if (!request || !subject) {
      return NextResponse.json(
        { error: "That request is already closed. Refresh to see it." },
        { status: 409 },
      );
    }
    const copy = await buildDataCopy(db, { userId: request.userId, ...subject });
    // Recorded before the file leaves, so nobody downloads one without a trace.
    await writeGridmasterAuditLog({
      serviceClient: db,
      actor: auth.user,
      action: "gdpr.copy_downloaded",
      resourceType: "user",
      resourceId: request.userId,
      details: { targetUserId: request.userId },
      request: req,
    });
    await markDataRequestCopied(db, request.id);
    return dataCopyResponse(copy);
  } catch (error) {
    logger.error({ error }, "Failed to make a copy of someone's data");
    return NextResponse.json({ error: "Couldn't make that copy. Try again." }, { status: 500 });
  }
}
