import { NextRequest, NextResponse } from "next/server";
import { readShownMessages } from "@/features/gridmaster/server/messages";
import { requireAuthenticatedUserWithClaims } from "@/lib/api-auth";
import logger from "@/lib/logger";
import { getServiceClient } from "@/lib/supabase-service";

export const dynamic = "force-dynamic";

/** GET: DubGrid's messages for the caller, by their own organization and role. */
export async function GET(req: NextRequest) {
  const auth = await requireAuthenticatedUserWithClaims(req);
  if ("response" in auth) return auth.response;
  const { org_id: orgId, org_role: orgRole } = auth.claims;
  if (typeof orgId !== "string" || !orgId) return NextResponse.json({ messages: [] });
  try {
    return NextResponse.json({
      messages: await readShownMessages(getServiceClient(), { orgId, orgRole }),
    });
  } catch (error) {
    logger.error({ error }, "Failed to load DubGrid's messages");
    return NextResponse.json({ error: "Couldn't load messages." }, { status: 500 });
  }
}
