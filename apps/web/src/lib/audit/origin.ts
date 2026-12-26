import "server-only";

import { isIP } from "node:net";
import { headers } from "next/headers";
import { getImpersonationFromCookie } from "@/lib/impersonation";
import { isUuid } from "./details";

const MAX_USER_AGENT = 512;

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
    // Node accepts a zoned address (fe80::1%eth0) that Postgres refuses, which
    // would lose the whole entry.
    ip_address: isIP(address) && !address.includes("%") ? address : null,
    user_agent: requestHeaders.get("user-agent")?.slice(0, MAX_USER_AGENT) ?? null,
    ...(sessionId && isUuid(sessionId) ? { impersonation_session_id: sessionId } : {}),
  };
}
