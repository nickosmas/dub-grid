import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { API_ERRORS } from "@dubgrid/client-errors";
import { writeGridmasterAuditLog } from "@/app/api/gridmaster/_lib/audit";
import { closeDataRequest, readOpenDataRequest } from "@/features/gridmaster/server/data-requests";
import { requirePlatformPermission } from "@/lib/api-auth";
import { validateCsrfOrigin } from "@/lib/csrf";
import logger from "@/lib/logger";
import { getServiceClient } from "@/lib/supabase-service";

const bodySchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("done") }),
  z.object({ status: z.literal("refused"), note: z.string().trim().min(1).max(500) }),
]);

/** PATCH: closes a request once the copy is sent, or without doing it, with a reason. */
export async function PATCH(req: NextRequest, context: { params: Promise<{ requestId: string }> }) {
  const csrfError = validateCsrfOrigin(req);
  if (csrfError) return csrfError;
  const auth = await requirePlatformPermission(req, "people.data.manage");
  if ("response" in auth) return auth.response;
  const id = z.guid().safeParse((await context.params).requestId);
  const body = bodySchema.safeParse(await req.json().catch(() => null));
  if (!id.success || !body.success) {
    return NextResponse.json({ error: API_ERRORS.INVALID_INPUT }, { status: 400 });
  }
  try {
    const db = getServiceClient();
    const request = await readOpenDataRequest(db, id.data);
    const { status } = body.data;
    // Only erasing closes a deletion as done, and only a downloaded copy can have been sent.
    if (request && status === "done" && (request.kind === "erase" || !request.copiedAt)) {
      return NextResponse.json({ error: "Download the copy and send it first." }, { status: 409 });
    }
    const note = body.data.status === "refused" ? body.data.note : null;
    if (
      !request ||
      !(await closeDataRequest(db, request.id, { status, closedBy: auth.user.id, note }))
    ) {
      return NextResponse.json(
        { error: "That request is already closed. Refresh to see it." },
        { status: 409 },
      );
    }
    await writeGridmasterAuditLog({
      serviceClient: db,
      actor: auth.user,
      action: "gdpr.request_closed",
      resourceType: "user",
      resourceId: request.userId,
      details: { targetUserId: request.userId, kind: request.kind, status, explanation: note },
      request: req,
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    logger.error({ error }, "Failed to close a data request");
    return NextResponse.json({ error: "Couldn't close that request. Try again." }, { status: 500 });
  }
}
