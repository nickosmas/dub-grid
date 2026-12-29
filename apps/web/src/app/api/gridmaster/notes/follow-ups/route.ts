import { NextRequest, NextResponse } from "next/server";
import { listFollowUps } from "@/features/gridmaster/server/notes";
import { requirePlatformPermission } from "@/lib/api-auth";
import logger from "@/lib/logger";
import { getServiceClient } from "@/lib/supabase-service";

export const dynamic = "force-dynamic";

/** GET: what the caller has to follow up. */
export async function GET(req: NextRequest) {
  const auth = await requirePlatformPermission(req, "notes.use");
  if ("response" in auth) return auth.response;
  try {
    return NextResponse.json({
      followUps: await listFollowUps(getServiceClient(), {
        id: auth.user.id,
        access: auth.access,
      }),
    });
  } catch (error) {
    logger.error({ error }, "Failed to load follow-ups");
    return NextResponse.json(
      { error: "Couldn't load your follow-ups. Refresh and try again." },
      { status: 500 },
    );
  }
}
