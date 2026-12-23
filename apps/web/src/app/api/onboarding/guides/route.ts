import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { API_ERRORS } from "@dubgrid/client-errors";
import { requireOrgPermissions } from "@/app/api/shared/permissions";
import { GUIDE_IDS } from "@/features/guides/guides";
import { validateCsrfOrigin } from "@/lib/csrf";
import logger from "@/lib/logger";

const postSchema = z.object({ orgId: z.guid(), guide: z.enum(GUIDE_IDS) });

/** Records that the caller finished a guide. */
export async function POST(req: NextRequest) {
  const csrfError = validateCsrfOrigin(req);
  if (csrfError) return csrfError;

  const parsed = postSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: API_ERRORS.INVALID_INPUT }, { status: 400 });
  }

  try {
    const orgAuth = await requireOrgPermissions(req, parsed.data.orgId, () => true);
    if ("response" in orgAuth) return orgAuth.response;

    const { error } = await orgAuth.userClient.rpc("complete_tooltip_tour", {
      p_org_id: orgAuth.orgId,
      p_page_key: parsed.data.guide,
    });
    if (error) throw error;
    return NextResponse.json({ success: true });
  } catch (error) {
    logger.error({ error }, "onboarding guides POST failed");
    return NextResponse.json({ error: "We couldn't save that. Try again." }, { status: 500 });
  }
}
