import { NextRequest, NextResponse, after } from "next/server";
import { z } from "zod";
import { API_ERRORS } from "@dubgrid/client-errors";
import { writeGridmasterAuditLogAfterCommit } from "@/app/api/gridmaster/_lib/audit";
import { stopMessage } from "@/features/gridmaster/server/messages";
import { announcePlatformChange } from "@/lib/announce-platform-change";
import { requirePlatformPermission } from "@/lib/api-auth";
import { validateCsrfOrigin } from "@/lib/csrf";
import logger from "@/lib/logger";
import { getServiceClient } from "@/lib/supabase-service";

/** DELETE: takes a message down. It stays on the list of what was sent. */
export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ messageId: string }> },
) {
  const csrfError = validateCsrfOrigin(req);
  if (csrfError) return csrfError;
  const auth = await requirePlatformPermission(req, "messages.send");
  if ("response" in auth) return auth.response;
  const id = z.guid().safeParse((await context.params).messageId);
  if (!id.success) return NextResponse.json({ error: API_ERRORS.INVALID_INPUT }, { status: 400 });
  try {
    const db = getServiceClient();
    const stopped = await stopMessage(db, id.data, auth.user.id);
    if (stopped) {
      after(() => announcePlatformChange(db, "platform_messages"));
      await writeGridmasterAuditLogAfterCommit({
        serviceClient: db,
        actor: auth.user,
        action: "platform_message.stopped",
        resourceType: "platform_message",
        resourceId: id.data,
        details: stopped,
        request: req,
      });
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    logger.error({ error }, "Failed to stop a message to customers");
    return NextResponse.json({ error: "Couldn't stop that message. Try again." }, { status: 500 });
  }
}
