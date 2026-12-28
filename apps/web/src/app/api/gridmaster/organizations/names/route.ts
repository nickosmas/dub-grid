import { NextRequest, NextResponse } from "next/server";
import type { OrganizationName } from "@/features/gridmaster/organization-summary";
import { requirePlatformPermission } from "@/lib/api-auth";
import logger from "@/lib/logger";
import { getServiceClient } from "@/lib/supabase-service";

/**
 * Every organization by name alone, for the lists that show one organization
 * at a time. Security works those lists without looking organizations up, so
 * this says nothing about an organization's state.
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await requirePlatformPermission(req, [
      "organizations.lookup",
      "people.lookup",
      "activity.read",
      "sessions.read",
      "impersonation.history",
      "billing.read",
    ]);
    if ("response" in auth) return auth.response;

    const { data, error } = await getServiceClient()
      .from("organizations")
      .select("id, name")
      .eq("workspace_kind", "real")
      .order("name");
    if (error) throw error;
    return NextResponse.json({ organizations: (data ?? []) as OrganizationName[] });
  } catch (error) {
    logger.error(
      { err: error, path: "/api/gridmaster/organizations/names" },
      "gridmaster organization names failed",
    );
    return NextResponse.json(
      { error: "Couldn't load the organizations. Refresh and try again." },
      { status: 500 },
    );
  }
}
