import { NextRequest, NextResponse } from "next/server";
import { requirePlatformPermission } from "@/lib/api-auth";
import { getServiceClient } from "@/lib/supabase-service";
import logger from "@/lib/logger";
import { listDeletedAccounts } from "@/features/gridmaster/server/deleted-accounts";

export async function GET(req: NextRequest) {
  try {
    const auth = await requirePlatformPermission(req, "people.lookup");
    if ("response" in auth) return auth.response;
    return NextResponse.json({ accounts: await listDeletedAccounts(getServiceClient()) });
  } catch (error) {
    logger.error({ error }, "gridmaster deleted accounts GET failed");
    return NextResponse.json(
      { error: "Couldn't load deleted accounts. Refresh and try again." },
      { status: 500 },
    );
  }
}
