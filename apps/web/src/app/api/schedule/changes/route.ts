import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { API_ERRORS } from "@dubgrid/client-errors";
import { scheduleChangesResponseSchema } from "@dubgrid/contracts";
import { requireOrgPermissions } from "@/app/api/shared/permissions";
import {
  loadScheduleChanges,
  markScheduleChangesSeen,
} from "@/features/schedule/server/schedule-changes";
import { validateCsrfOrigin } from "@/lib/csrf";
import logger from "@/lib/logger";

export const dynamic = "force-dynamic";

const querySchema = z.object({ orgId: z.guid() });
const markSeenSchema = z.object({
  orgId: z.guid(),
  through: z.string().datetime({ offset: true }),
});

const canSeeOwnSchedule = () => true;

/** Your days whose change was published since you last looked (item 62). */
export async function GET(req: NextRequest) {
  const parsed = querySchema.safeParse(Object.fromEntries(req.nextUrl.searchParams.entries()));
  if (!parsed.success) {
    return NextResponse.json({ error: API_ERRORS.INVALID_REQUEST }, { status: 400 });
  }
  const auth = await requireOrgPermissions(req, parsed.data.orgId, canSeeOwnSchedule);
  if ("response" in auth) return auth.response;
  try {
    const payload = await loadScheduleChanges(auth.serviceClient, {
      orgId: auth.orgId,
      userId: auth.actor.id,
      visibility: auth.scheduleVisibility,
      readOnly: Boolean(auth.viewing),
    });
    return NextResponse.json(scheduleChangesResponseSchema.parse(payload));
  } catch (error) {
    logger.error({ err: error }, "[schedule/changes] load failed");
    return NextResponse.json({ error: API_ERRORS.UNEXPECTED }, { status: 500 });
  }
}

/** Marks what you were shown as seen, on every device. */
export async function POST(req: NextRequest) {
  const csrfError = validateCsrfOrigin(req);
  if (csrfError) return csrfError;
  const body = markSeenSchema.safeParse(await req.json().catch(() => null));
  if (!body.success) {
    return NextResponse.json({ error: API_ERRORS.INVALID_REQUEST }, { status: 400 });
  }
  const auth = await requireOrgPermissions(req, body.data.orgId, canSeeOwnSchedule);
  if ("response" in auth) return auth.response;
  try {
    const seenAt = await markScheduleChangesSeen(
      auth.serviceClient,
      { orgId: auth.orgId, userId: auth.actor.id },
      body.data.through,
    );
    return NextResponse.json({ seenAt });
  } catch (error) {
    logger.error({ err: error }, "[schedule/changes] mark seen failed");
    return NextResponse.json({ error: API_ERRORS.UNEXPECTED }, { status: 500 });
  }
}
