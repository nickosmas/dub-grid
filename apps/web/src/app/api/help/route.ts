import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { buildPermissionContext } from "@dubgrid/authz";
import { API_ERRORS } from "@dubgrid/client-errors";
import { requireSelfServiceOrg } from "@/app/api/shared/permissions";
import { helpFor } from "@/features/help/server/content";
import logger from "@/lib/logger";

const querySchema = z.object({
  orgId: z.guid(),
  /** "View as a User" is on, which can only narrow what is returned. */
  view: z.literal("user").optional(),
});

/** The help pages this member's access lets them read, and nothing about the rest. */
export async function GET(req: NextRequest) {
  try {
    const parsed = querySchema.safeParse(Object.fromEntries(req.nextUrl.searchParams.entries()));
    if (!parsed.success) {
      return NextResponse.json({ error: API_ERRORS.INVALID_INPUT }, { status: 400 });
    }
    const auth = await requireSelfServiceOrg(req, parsed.data.orgId);
    if ("response" in auth) return auth.response;

    const person = parsed.data.view ? buildPermissionContext("user", auth.orgId) : auth.permissions;
    return NextResponse.json(
      { groups: await helpFor(person) },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    logger.error({ error }, "GET /api/help failed");
    return NextResponse.json({ error: API_ERRORS.SERVICE_UNAVAILABLE }, { status: 503 });
  }
}
