import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { API_ERRORS } from "@dubgrid/client-errors";
import { requireOrgPermissions } from "@/app/api/shared/permissions";
import { loadNeedsYouCount } from "@/features/dashboard/server/needs-you";
import logger from "@/lib/logger";

export const dynamic = "force-dynamic";

const querySchema = z.object({
  orgId: z.guid(),
  /** A manager looking at the app as a user. */
  as: z.literal("user").optional(),
});

const anyMember = () => true;

/** How much work waits on you, for the count beside Dashboard (item 63c). */
export async function GET(req: NextRequest) {
  const parsed = querySchema.safeParse(Object.fromEntries(req.nextUrl.searchParams.entries()));
  if (!parsed.success) {
    return NextResponse.json({ error: API_ERRORS.INVALID_REQUEST }, { status: 400 });
  }
  const auth = await requireOrgPermissions(req, parsed.data.orgId, anyMember);
  if ("response" in auth) return auth.response;
  try {
    const count = await loadNeedsYouCount(auth.serviceClient, {
      orgId: auth.orgId,
      userId: auth.actor.id,
      permissions: auth.permissions,
      asStaff: parsed.data.as === "user",
    });
    return NextResponse.json({ count });
  } catch (error) {
    logger.error({ err: error }, "[needs-you] count failed");
    return NextResponse.json({ error: API_ERRORS.UNEXPECTED }, { status: 500 });
  }
}
