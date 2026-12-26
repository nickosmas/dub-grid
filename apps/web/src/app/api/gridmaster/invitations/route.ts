import { NextRequest, NextResponse } from "next/server";
import { API_ERRORS } from "@dubgrid/client-errors";
import { z } from "zod";
import { requirePlatformPermission } from "@/lib/api-auth";
import { getServiceClient } from "@/lib/supabase-service";
import logger from "@/lib/logger";

const querySchema = z.object({
  orgId: z.guid(),
});

export async function GET(req: NextRequest) {
  try {
    const auth = await requirePlatformPermission(req, "invitations.manage");
    if ("response" in auth) {
      return auth.response;
    }
    void auth;

    const parsed = querySchema.safeParse({
      orgId: req.nextUrl.searchParams.get("orgId") ?? "",
    });
    if (!parsed.success) {
      return NextResponse.json({ error: API_ERRORS.INVALID_REQUEST }, { status: 400 });
    }

    const { data, error } = await getServiceClient()
      .from("invitations")
      .select(
        // No token: it is the credential /api/invitations/register accepts,
        // and the list only shows who was invited (F-90).
        "id, org_id, email, role_to_assign, invited_by, expires_at, accepted_at, revoked_at, created_at, updated_at, employee_id",
      )
      .eq("org_id", parsed.data.orgId)
      .order("created_at", { ascending: false });

    if (error) {
      throw error;
    }

    return NextResponse.json({ invitations: data ?? [] });
  } catch (error) {
    logger.error(
      { err: error, path: "/api/gridmaster/invitations" },
      "gridmaster invitations GET failed",
    );
    return NextResponse.json(
      { error: "We couldn't load the invitations. Refresh and try again." },
      { status: 500 },
    );
  }
}
