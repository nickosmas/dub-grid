import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { scheduleViewerVisibility } from "@dubgrid/authz";
import { API_ERRORS } from "@dubgrid/client-errors";
import { scheduleChangesResponseSchema } from "@dubgrid/contracts";
import { requireMobileAuth, type MobileAuthContext } from "@/features/mobile/server";
import {
  loadScheduleChanges,
  markScheduleChangesSeen,
} from "@/features/schedule/server/schedule-changes";
import logger from "@/lib/logger";
import { createMobileOptionsHandler, withMobileCors } from "./cors";

export const dynamic = "force-dynamic";
const CORS_METHODS = ["GET", "POST", "OPTIONS"] as const;

export const OPTIONS = createMobileOptionsHandler(CORS_METHODS);

const markSeenSchema = z.object({ through: z.string().datetime({ offset: true }) });

function viewerOf(auth: MobileAuthContext) {
  return {
    orgId: auth.currentOrg.id,
    userId: auth.user.id,
    visibility: scheduleViewerVisibility(
      {
        canEditShifts: auth.permissions.canEditShifts,
        canPublishSchedule: auth.permissions.canPublishSchedule,
        isSuperAdmin: auth.permissions.level >= 3,
        isGridmaster: false,
      },
      auth.currentOrg,
    ),
  };
}

/** Your days whose change was published since you last looked (item 62). */
export async function GET(req: NextRequest) {
  const auth = await requireMobileAuth(req);
  if ("response" in auth) return withMobileCors(req, auth.response, CORS_METHODS);
  try {
    const payload = await loadScheduleChanges(auth.serviceClient, viewerOf(auth));
    return withMobileCors(
      req,
      NextResponse.json(scheduleChangesResponseSchema.parse(payload)),
      CORS_METHODS,
    );
  } catch (error) {
    logger.error({ err: error }, "[mobile/schedule-changes] load failed");
    return withMobileCors(
      req,
      NextResponse.json({ error: API_ERRORS.UNEXPECTED }, { status: 500 }),
      CORS_METHODS,
    );
  }
}

/** Marks what you were shown as seen, on every device. */
export async function POST(req: NextRequest) {
  const auth = await requireMobileAuth(req);
  if ("response" in auth) return withMobileCors(req, auth.response, CORS_METHODS);
  const body = markSeenSchema.safeParse(await req.json().catch(() => null));
  if (!body.success) {
    return withMobileCors(
      req,
      NextResponse.json({ error: API_ERRORS.INVALID_REQUEST }, { status: 400 }),
      CORS_METHODS,
    );
  }
  try {
    const seenAt = await markScheduleChangesSeen(
      auth.serviceClient,
      { orgId: auth.currentOrg.id, userId: auth.user.id },
      body.data.through,
    );
    return withMobileCors(req, NextResponse.json({ seenAt }), CORS_METHODS);
  } catch (error) {
    logger.error({ err: error }, "[mobile/schedule-changes] mark seen failed");
    return withMobileCors(
      req,
      NextResponse.json({ error: API_ERRORS.UNEXPECTED }, { status: 500 }),
      CORS_METHODS,
    );
  }
}
