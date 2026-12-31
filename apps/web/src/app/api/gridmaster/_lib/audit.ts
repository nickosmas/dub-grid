import type { NextRequest } from "next/server";
import { resetOversightFactsMemo } from "@/app/api/gridmaster/_lib/oversight";
import { alertOwnersOfTeamEvent } from "@/features/gridmaster/server/owner-alerts";
import { auditOrigin } from "@/lib/audit/origin";
import type { getServiceClient } from "@/lib/supabase-service";
import logger from "@/lib/logger";

type ServiceClient = ReturnType<typeof getServiceClient>;

type GridmasterAuditActor = {
  id: string;
  email?: string | null;
};

export type GridmasterAuditInput = {
  serviceClient: ServiceClient;
  actor: GridmasterAuditActor;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  orgId?: string | null;
  details?: Record<string, unknown>;
  request?: NextRequest;
};

function getRequestIp(request?: NextRequest): string | null {
  return request?.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
}

export async function writeGridmasterAuditLog({
  serviceClient,
  actor,
  action,
  resourceType,
  resourceId = null,
  orgId = null,
  details = {},
  request,
}: GridmasterAuditInput): Promise<void> {
  // Every change the portal makes is logged after it is saved, and the page
  // reads its shared figures again at once.
  resetOversightFactsMemo();
  const { error } = await serviceClient.from("audit_log").insert({
    ...(await auditOrigin()),
    org_id: orgId,
    actor_id: actor.id,
    actor_email: actor.email ?? null,
    action,
    resource_type: resourceType,
    resource_id: resourceId,
    details: {
      initiated_by: "gridmaster",
      ...details,
    },
    ip_address: getRequestIp(request),
    user_agent: request?.headers.get("user-agent") ?? null,
  });

  if (error) {
    logger.error(
      { err: error, action, resourceType, resourceId, orgId },
      "Failed to write gridmaster audit log",
    );
    throw error;
  }
  alertOwnersOfTeamEvent(serviceClient, { action, actor, details });
}

/** For a change that has already committed: a failed audit write is reported, not answered. */
export async function writeGridmasterAuditLogAfterCommit(
  input: GridmasterAuditInput,
): Promise<void> {
  try {
    await writeGridmasterAuditLog(input);
  } catch (error) {
    logger.error({ error, action: input.action }, "gridmaster audit write after commit failed");
  }
}
