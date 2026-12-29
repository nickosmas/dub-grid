import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { API_ERRORS } from "@dubgrid/client-errors";
import { writeGridmasterAuditLog } from "@/app/api/gridmaster/_lib/audit";
import {
  listDataRequests,
  openDataRequest,
  readRequestSubject,
} from "@/features/gridmaster/server/data-requests";
import { requirePlatformPermission } from "@/lib/api-auth";
import { validateCsrfOrigin } from "@/lib/csrf";
import logger from "@/lib/logger";
import { getServiceClient } from "@/lib/supabase-service";

export const dynamic = "force-dynamic";

const querySchema = z.object({ userId: z.guid().toLowerCase().optional() });
const bodySchema = z.object({
  kind: z.enum(["copy", "erase"]),
  userId: z.guid().toLowerCase(),
  requestedOn: z.iso.date(),
});

/** GET: one person's data requests, or every open one. */
export async function GET(req: NextRequest) {
  const auth = await requirePlatformPermission(req, "people.data.manage");
  if ("response" in auth) return auth.response;
  const parsed = querySchema.safeParse(Object.fromEntries(req.nextUrl.searchParams));
  if (!parsed.success) {
    return NextResponse.json({ error: API_ERRORS.INVALID_INPUT }, { status: 400 });
  }
  try {
    return NextResponse.json({
      requests: await listDataRequests(getServiceClient(), parsed.data.userId),
    });
  } catch (error) {
    logger.error({ error }, "Failed to load data requests");
    return NextResponse.json(
      { error: "Couldn't load the data requests. Refresh and try again." },
      { status: 500 },
    );
  }
}

/** POST: records that someone asked, on the day they asked. */
export async function POST(req: NextRequest) {
  const csrfError = validateCsrfOrigin(req);
  if (csrfError) return csrfError;
  const auth = await requirePlatformPermission(req, "people.data.manage");
  if ("response" in auth) return auth.response;
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  // A day ahead of UTC is still today somewhere.
  const latest = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  if (!parsed.success || parsed.data.requestedOn > latest) {
    return NextResponse.json({ error: API_ERRORS.INVALID_INPUT }, { status: 400 });
  }
  try {
    const db = getServiceClient();
    const subject = await readRequestSubject(db, parsed.data.userId);
    if (!subject) {
      return NextResponse.json(
        { error: "Couldn't find that person. Refresh and try again." },
        { status: 404 },
      );
    }
    const request = await openDataRequest(db, {
      ...parsed.data,
      email: subject.email,
      name: subject.name,
      openedBy: auth.user.id,
    });
    if (!request) {
      return NextResponse.json(
        { error: "They already have an open request like this." },
        { status: 409 },
      );
    }
    await writeGridmasterAuditLog({
      serviceClient: db,
      actor: auth.user,
      action: "gdpr.request_opened",
      resourceType: "user",
      resourceId: request.userId,
      details: { targetUserId: request.userId, kind: request.kind, dueOn: request.dueOn },
      request: req,
    });
    return NextResponse.json({ request });
  } catch (error) {
    logger.error({ error }, "Failed to record a data request");
    return NextResponse.json(
      { error: "Couldn't record that request. Try again." },
      { status: 500 },
    );
  }
}
