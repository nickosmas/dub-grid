import { NextRequest, NextResponse } from "next/server";
import { countUndeliveredInvitations } from "@/features/gridmaster/server/emails";
import { requirePlatformPermission } from "@/lib/api-auth";
import logger from "@/lib/logger";
import * as Sentry from "@/lib/sentry";
import { getServiceClient } from "@/lib/supabase-service";

export const dynamic = "force-dynamic";

/** GET: how many open invitations never reached the person they are for. */
export async function GET(req: NextRequest) {
  const auth = await requirePlatformPermission(req, "invitations.manage");
  if ("response" in auth) return auth.response;
  try {
    return NextResponse.json({ count: await countUndeliveredInvitations(getServiceClient()) });
  } catch (error) {
    Sentry.captureException(error, { extra: { context: "gridmaster-undelivered-invitations" } });
    logger.error({ error }, "Failed to count undelivered invitations");
    return NextResponse.json(
      { error: "Couldn't check the invitations. Refresh and try again." },
      { status: 500 },
    );
  }
}
