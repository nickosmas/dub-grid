import { NextRequest, NextResponse, after } from "next/server";
import { z } from "zod";
import { API_ERRORS } from "@dubgrid/client-errors";
import { writeGridmasterAuditLogAfterCommit } from "@/app/api/gridmaster/_lib/audit";
import { MESSAGE_LIMIT, type MessageInput } from "@/features/gridmaster/messages";
import { listMessages, sendMessage } from "@/features/gridmaster/server/messages";
import { announcePlatformChange } from "@/lib/announce-platform-change";
import { requirePlatformPermission, requireSensitiveActionAuth } from "@/lib/api-auth";
import { validateCsrfOrigin } from "@/lib/csrf";
import logger from "@/lib/logger";
import { refuseActionBurst } from "@/lib/platform-impact";
import * as Sentry from "@/lib/sentry";
import { getServiceClient } from "@/lib/supabase-service";

export const dynamic = "force-dynamic";

const messageSchema = z.object({
  body: z.string().trim().min(1).max(MESSAGE_LIMIT),
  audience: z.enum(["everyone", "managers", "super_admins"]),
  orgIds: z.array(z.guid().toLowerCase()).min(1).max(1000).nullable(),
  endsAt: z.iso.datetime(),
}) satisfies z.ZodType<MessageInput>;

/** GET: every message sent, for the page that sends them. */
export async function GET(req: NextRequest) {
  const auth = await requirePlatformPermission(req, "messages.send");
  if ("response" in auth) return auth.response;
  try {
    return NextResponse.json({ messages: await listMessages(getServiceClient()) });
  } catch (error) {
    logger.error({ error }, "Failed to list messages to customers");
    return NextResponse.json(
      { error: "Couldn't load the messages. Refresh and try again." },
      { status: 500 },
    );
  }
}

/** POST: shows a message in chosen organizations or all of them. */
export async function POST(req: NextRequest) {
  const csrfError = validateCsrfOrigin(req);
  if (csrfError) return csrfError;
  const auth = await requirePlatformPermission(req, "messages.send");
  if ("response" in auth) return auth.response;
  const assurance = await requireSensitiveActionAuth(req);
  if ("response" in assurance) return assurance.response;
  const input = messageSchema.safeParse(await req.json().catch(() => null));
  if (!input.success) {
    return NextResponse.json({ error: API_ERRORS.INVALID_INPUT }, { status: 400 });
  }
  if (Date.parse(input.data.endsAt) <= Date.now()) {
    return NextResponse.json({ error: "Choose a day that hasn't ended." }, { status: 400 });
  }
  const burst = await refuseActionBurst(req, auth.user);
  if (burst) return burst;
  try {
    const db = getServiceClient();
    const { id, organizations } = await sendMessage(db, input.data, auth.user.id);
    after(() => announcePlatformChange(db, "platform_messages"));
    await writeGridmasterAuditLogAfterCommit({
      serviceClient: db,
      actor: auth.user,
      action: "platform_message.sent",
      resourceType: "platform_message",
      resourceId: id,
      details: {
        body: input.data.body,
        audience: input.data.audience,
        organizations,
        endsAt: input.data.endsAt,
      },
      request: req,
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    Sentry.captureException(error, { extra: { context: "platform-message-send" } });
    logger.error({ error }, "Failed to send a message to customers");
    return NextResponse.json({ error: "Couldn't send that message. Try again." }, { status: 500 });
  }
}
