import { NextRequest, NextResponse } from "next/server";
import { requirePlatformPermission } from "@/lib/api-auth";
import { getServiceClient } from "@/lib/supabase-service";
import logger from "@/lib/logger";
import { loadGridmasterSecurity } from "@/app/api/gridmaster/_lib/oversight";
import { resolveActors } from "@/features/gridmaster/server/person-record";

export async function GET(req: NextRequest) {
  try {
    const auth = await requirePlatformPermission(req, "sessions.read");
    if ("response" in auth) {
      return auth.response;
    }

    const serviceClient = getServiceClient();
    const security = await loadGridmasterSecurity(serviceClient);
    // The table shows each impersonated person; one lookup names them all.
    const emails = await resolveActors(
      serviceClient,
      security.impersonation.recent.map((entry) => entry.targetUserId),
    );
    return NextResponse.json({
      ...security,
      impersonation: {
        ...security.impersonation,
        recent: security.impersonation.recent.map((entry) => ({
          ...entry,
          targetUserEmail: emails[entry.targetUserId] ?? null,
        })),
      },
    });
  } catch (error) {
    logger.error({ error }, "gridmaster security GET failed");
    return NextResponse.json(
      { error: "We couldn't load the security overview. Refresh and try again." },
      { status: 500 },
    );
  }
}
