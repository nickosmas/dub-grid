import type { NextRequest } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { HoldSubject } from "@/features/gridmaster/legal-holds";
import { isPlatformTeamAccount } from "@/lib/platform-team";
import type { getServiceClient } from "@/lib/supabase-service";
import { writeGridmasterAuditLog } from "./audit";

/**
 * Records that a hold started or ended, or that its records were downloaded. The whole team can read the log, so a
 * hold on a teammate doesn't say who it is about.
 */
export async function logLegalHold(
  req: NextRequest,
  actor: { id: string; email?: string | null },
  serviceClient: ReturnType<typeof getServiceClient>,
  change: "started" | "ended" | "downloaded",
  subject: HoldSubject,
): Promise<void> {
  const action = `legal_hold.${change}`;
  if ("orgId" in subject) {
    await writeGridmasterAuditLog({
      serviceClient,
      actor,
      action,
      resourceType: "organization",
      resourceId: subject.orgId,
      request: req,
    });
    return;
  }
  const onTeam = await isPlatformTeamAccount(serviceClient as SupabaseClient, subject.userId);
  await writeGridmasterAuditLog({
    serviceClient,
    actor,
    action,
    resourceType: "user",
    resourceId: onTeam ? null : subject.userId,
    details: onTeam ? { onTeam } : { targetUserId: subject.userId },
    request: req,
  });
}
