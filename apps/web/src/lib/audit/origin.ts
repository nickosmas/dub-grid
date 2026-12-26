import "server-only";

import { isIP } from "node:net";
import { headers } from "next/headers";
import { getImpersonationFromCookie } from "@/lib/impersonation";
import { isUuid } from "./details";

/** The `audit_log` columns that say where an action came from. */
export interface AuditOriginColumns {
  ip_address?: string | null;
  user_agent?: string | null;
  impersonation_session_id?: string | null;
}

/**
 * Where the current request came from, to spread into an `audit_log` insert.
 * Empty outside a request. The impersonation cookie is the browser's own word,
 * so a reader matches the session against the account that acted.
 */
export async function auditOrigin(): Promise<AuditOriginColumns> {
  let requestHeaders: Awaited<ReturnType<typeof headers>>;
  try {
    requestHeaders = await headers();
  } catch {
    return {};
  }
  const address =
    requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    requestHeaders.get("x-real-ip")?.trim() ||
    "";
  const sessionId = getImpersonationFromCookie(requestHeaders.get("cookie") ?? "")?.sessionId;
  return {
    ip_address: isIP(address) ? address : null,
    user_agent: requestHeaders.get("user-agent"),
    ...(sessionId && isUuid(sessionId) ? { impersonation_session_id: sessionId } : {}),
  };
}
