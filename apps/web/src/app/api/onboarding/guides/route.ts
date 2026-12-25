import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { API_ERRORS } from "@dubgrid/client-errors";
import { requireOrgPermissions } from "@/app/api/shared/permissions";
import { SEEN_IDS } from "@/features/guides/guides";
import { validateCsrfOrigin } from "@/lib/csrf";
import { orgDb } from "@/lib/db/org-db";
import logger from "@/lib/logger";

const postSchema = z.object({ orgId: z.guid(), guide: z.enum(SEEN_IDS) });

/** Records that the caller finished a guide. */
export async function POST(req: NextRequest) {
  const csrfError = validateCsrfOrigin(req);
  if (csrfError) return csrfError;

  const parsed = postSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: API_ERRORS.INVALID_INPUT }, { status: 400 });
  }

  try {
    const orgAuth = await requireOrgPermissions(req, parsed.data.orgId, () => true, {
      allowDuringSetup: true,
    });
    if ("response" in orgAuth) return orgAuth.response;

    // A sandbox is thrown away, so what was learned there is kept in the
    // organization it was made from.
    const { data: org, error: orgError } = await orgAuth.serviceClient
      .from("organizations")
      .select("sandbox_source_org_id")
      .eq("id", orgAuth.orgId)
      .maybeSingle();
    if (orgError) throw orgError;
    const keptIn = (org?.sandbox_source_org_id as string | null | undefined) ?? orgAuth.orgId;

    const memberships = orgDb(orgAuth.serviceClient, keptIn);
    const { data: membership, error: readError } = await memberships
      .query("organization_memberships", (rows) => rows.select("tooltip_tours_completed"))
      .eq("user_id", orgAuth.actor.id)
      .maybeSingle();
    if (readError) throw readError;

    const finished = (membership?.tooltip_tours_completed ?? {}) as Record<string, string>;
    const { error } = await memberships
      .query("organization_memberships", (rows) =>
        rows.update({
          tooltip_tours_completed: { ...finished, [parsed.data.guide]: new Date().toISOString() },
        }),
      )
      .eq("user_id", orgAuth.actor.id);
    if (error) throw error;
    return NextResponse.json({ success: true });
  } catch (error) {
    logger.error({ error }, "onboarding guides POST failed");
    return NextResponse.json({ error: "We couldn't save that. Try again." }, { status: 500 });
  }
}
