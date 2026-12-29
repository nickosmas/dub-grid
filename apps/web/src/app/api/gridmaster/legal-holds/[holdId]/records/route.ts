import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { API_ERRORS } from "@dubgrid/client-errors";
import { logLegalHold } from "@/app/api/gridmaster/_lib/legal-holds";
import { buildHoldRecords } from "@/features/gridmaster/server/legal-hold-records";
import { mayHandleHold, readOpenLegalHold } from "@/features/gridmaster/server/legal-holds";
import { requirePlatformPermission, requireSensitiveActionAuth } from "@/lib/api-auth";
import { validateCsrfOrigin } from "@/lib/csrf";
import logger from "@/lib/logger";
import { refuseActionBurst } from "@/lib/platform-impact";
import { getServiceClient } from "@/lib/supabase-service";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const refuse = (error: string, status: number) => NextResponse.json({ error }, { status });

/** POST: the records an open legal hold keeps, as one ZIP. */
export async function POST(req: NextRequest, context: { params: Promise<{ holdId: string }> }) {
  const csrfError = validateCsrfOrigin(req);
  if (csrfError) return csrfError;
  const auth = await requirePlatformPermission(req, "people.data.manage");
  if ("response" in auth) return auth.response;
  const assurance = await requireSensitiveActionAuth(req);
  if ("response" in assurance) return assurance.response;
  const id = z.guid().safeParse((await context.params).holdId);
  if (!id.success) return refuse(API_ERRORS.INVALID_INPUT, 400);
  const burst = await refuseActionBurst(req, auth.user);
  if (burst) return burst;
  try {
    const db = getServiceClient();
    const subject = await readOpenLegalHold(db, id.data);
    // One the caller may not handle reads as gone, so it isn't given away.
    if (
      !subject ||
      !(await mayHandleHold(db, { id: auth.user.id, access: auth.access }, subject))
    ) {
      return refuse("That legal hold has already ended. Refresh to see it.", 409);
    }
    const records = await buildHoldRecords(db, subject);
    // Recorded before the file leaves, so nobody downloads one without a trace.
    await logLegalHold(req, auth.user, db, "downloaded", subject);
    // Streamed, because the host refuses a large body sent in one piece.
    return new Response(new Blob([records]).stream(), {
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="dubgrid-legal-hold-${new Date().toISOString().slice(0, 10)}.zip"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    logger.error({ error }, "Failed to download a legal hold's records");
    return refuse("Couldn't prepare those records. Try again.", 500);
  }
}
