import { NextResponse, type NextRequest } from "next/server";
import { API_ERRORS } from "@dubgrid/client-errors";
import { needsYouResponseSchema } from "@dubgrid/contracts";
import { loadNeedsYouCount } from "@/features/dashboard/server/needs-you";
import { requireMobileAuth } from "@/features/mobile/server";
import logger from "@/lib/logger";
import { createMobileOptionsHandler, withMobileCors } from "./cors";

export const dynamic = "force-dynamic";
const CORS_METHODS = ["GET", "OPTIONS"] as const;

export const OPTIONS = createMobileOptionsHandler(CORS_METHODS);

/** How much work waits on you, for the Home tab badge (item 63d). */
export async function GET(req: NextRequest) {
  const auth = await requireMobileAuth(req);
  if ("response" in auth) return withMobileCors(req, auth.response, CORS_METHODS);
  try {
    const count = await loadNeedsYouCount(auth.serviceClient, {
      orgId: auth.currentOrg.id,
      userId: auth.user.id,
      permissions: auth.permissions,
      asStaff: false,
    });
    return withMobileCors(
      req,
      NextResponse.json(needsYouResponseSchema.parse({ count })),
      CORS_METHODS,
    );
  } catch (error) {
    logger.error({ err: error }, "[mobile/needs-you] count failed");
    return withMobileCors(
      req,
      NextResponse.json({ error: API_ERRORS.UNEXPECTED }, { status: 500 }),
      CORS_METHODS,
    );
  }
}
