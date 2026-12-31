import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { API_ERRORS } from "@dubgrid/client-errors";
import {
  listDeletedOrganizations,
  readDeletedOrganization,
} from "@/features/gridmaster/server/deleted-organizations";
import { requirePlatformPermission } from "@/lib/api-auth";
import logger from "@/lib/logger";
import { getServiceClient } from "@/lib/supabase-service";

export const dynamic = "force-dynamic";

const querySchema = z.object({ orgId: z.guid().toLowerCase().optional() });

/** Organizations deleted for good, or with `orgId` what is kept of one. */
export async function GET(req: NextRequest) {
  const auth = await requirePlatformPermission(req, ["organizations.lookup", "billing.read"]);
  if ("response" in auth) return auth.response;
  const query = querySchema.safeParse({
    orgId: req.nextUrl.searchParams.get("orgId") ?? undefined,
  });
  if (!query.success) {
    return NextResponse.json({ error: API_ERRORS.INVALID_REQUEST }, { status: 400 });
  }
  try {
    const db = getServiceClient();
    if (!query.data.orgId) {
      return NextResponse.json({ organizations: await listDeletedOrganizations(db) });
    }
    const organization = await readDeletedOrganization(db, query.data.orgId, auth.access);
    return organization
      ? NextResponse.json({ organization })
      : NextResponse.json({ error: "Organization not found." }, { status: 404 });
  } catch (error) {
    logger.error({ error }, "gridmaster deleted organizations GET failed");
    return NextResponse.json(
      { error: "Couldn't load past organizations. Refresh and try again." },
      { status: 500 },
    );
  }
}
