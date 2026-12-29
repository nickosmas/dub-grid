import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { API_ERRORS } from "@dubgrid/client-errors";
import { writeGridmasterAuditLog } from "@/app/api/gridmaster/_lib/audit";
import {
  erasePerson,
  readOpenDataRequest,
  refuseErasure,
} from "@/features/gridmaster/server/data-requests";
import { requirePlatformPermission, requireSensitiveActionAuth } from "@/lib/api-auth";
import { validateCsrfOrigin } from "@/lib/csrf";
import logger from "@/lib/logger";
import { refuseActionBurst } from "@/lib/platform-impact";
import * as Sentry from "@/lib/sentry";
import { getServiceClient } from "@/lib/supabase-service";

export const maxDuration = 60;

/** POST: erases the data of someone who asked, and deletes their account. */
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
    if (request?.kind !== "erase") {
      return NextResponse.json(
        { error: "That request is already closed. Refresh to see it." },
        { status: 409 },
      );
    }
    const refusal = await refuseErasure(db, request);
    if (refusal) return NextResponse.json({ error: refusal }, { status: 409 });

    const { incomplete } = await erasePerson(db, request, auth.user.id);
    if (incomplete) {
      return NextResponse.json(
        { error: "Some of their data is still here. Try again to finish." },
        { status: 500 },
      );
    }
    try {
      await writeGridmasterAuditLog({
        serviceClient: db,
        actor: auth.user,
        action: "gdpr.erased",
        resourceType: "user",
        resourceId: request.userId,
        details: { targetUserId: request.userId },
        request: req,
      });
    } catch (error) {
      // The data is gone and the request says who did it, so this isn't a failed erasure.
      Sentry.captureException(error, { extra: { context: "data-request-erasure-audit" } });
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    Sentry.captureException(error, { extra: { context: "data-request-erasure" } });
    logger.error({ error }, "Failed to erase someone's data");
    return NextResponse.json({ error: "Couldn't erase their data. Try again." }, { status: 500 });
  }
}
