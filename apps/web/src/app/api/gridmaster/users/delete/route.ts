import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { API_ERRORS } from "@dubgrid/client-errors";
import { requirePlatformPermission, requireSensitiveActionAuth } from "@/lib/api-auth";
import { refuseActionBurst } from "@/lib/platform-impact";
import { validateCsrfOrigin } from "@/lib/csrf";
import { getServiceClient } from "@/lib/supabase-service";
import { readHeldAccounts } from "@/lib/db/legal-holds";
import logger from "@/lib/logger";
import { deleteUserAccountWithCleanup } from "@/features/account/server/account-deletion";
import { DELETE_ACCOUNTS_LIMIT } from "@/features/gridmaster/deleted-accounts";
import { readUnusedAccounts } from "@/features/gridmaster/server/deleted-accounts";

export const maxDuration = 60;

const bodySchema = z.object({
  userIds: z.array(z.guid().toLowerCase()).min(1).max(DELETE_ACCOUNTS_LIMIT),
  reason: z.string().trim().min(1).max(500),
});

/**
 * Deletes accounts nobody can use, keeping a record of each. Every one is
 * checked again right before it goes, since someone may have been invited or
 * added to an organization while the list was open.
 */
export async function POST(req: NextRequest) {
  const csrfError = validateCsrfOrigin(req);
  if (csrfError) return csrfError;

  try {
    const auth = await requirePlatformPermission(req, "people.delete");
    if ("response" in auth) return auth.response;
    const assurance = await requireSensitiveActionAuth(req);
    if ("response" in assurance) return assurance.response;

    const parsed = bodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: API_ERRORS.INVALID_INPUT }, { status: 400 });
    }
    const burst = await refuseActionBurst(req, auth.user);
    if (burst) return burst;

    const serviceClient = getServiceClient();
    const held = await readHeldAccounts(serviceClient);
    const deleted: string[] = [];
    const onHold: string[] = [];
    const inUse: string[] = [];
    const failed: string[] = [];
    for (const userId of new Set(parsed.data.userIds)) {
      try {
        if (held.has(userId)) {
          onHold.push(userId);
          continue;
        }
        if (!(await readUnusedAccounts(serviceClient, userId)).has(userId)) {
          inUse.push(userId);
          continue;
        }
        await deleteUserAccountWithCleanup({
          serviceClient,
          userId,
          actorId: auth.user.id,
          actorEmail: auth.user.email ?? null,
          reason: "gridmaster_deleted",
          explanation: parsed.data.reason,
        });
        deleted.push(userId);
      } catch (error) {
        failed.push(userId);
        logger.error({ error, userId }, "gridmaster account deletion failed");
      }
    }
    return NextResponse.json({ deleted, inUse, onHold, failed });
  } catch (error) {
    logger.error({ error }, "gridmaster account deletion POST failed");
    return NextResponse.json(
      { error: "Couldn't delete those accounts. Try again." },
      { status: 500 },
    );
  }
}
