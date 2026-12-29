import { NextRequest, NextResponse } from "next/server";
import { readProblems } from "@/features/gridmaster/server/problems";
import { refusePlatformAction, requirePlatformPermission } from "@/lib/api-auth";
import logger from "@/lib/logger";
import { getServiceClient } from "@/lib/supabase-service";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** GET: records that contradict each other, about people or billing as the caller's roles allow. */
export async function GET(req: NextRequest) {
  const auth = await requirePlatformPermission(req, ["people.lookup", "billing.read"]);
  if ("response" in auth) return auth.response;
  try {
    return NextResponse.json(
      await readProblems(getServiceClient(), {
        people: refusePlatformAction(auth, "people.lookup") === null,
        billing: refusePlatformAction(auth, "billing.read") === null,
      }),
    );
  } catch (error) {
    logger.error({ error }, "Failed to look for records that don't add up");
    return NextResponse.json(
      { error: "Couldn't check for problems. Refresh and try again." },
      { status: 500 },
    );
  }
}
