/**
 * Points every `orgId` in a parsed request body, however deeply nested, at
 * the organization the caller was authorized for (their Test Sandbox, when
 * they're in one). Routes read `orgId` from the body in many handlers, so a
 * field missed here would write to the real organization from a sandbox.
 */
export function redirectBodyOrgIds(body: unknown, orgId: string): void {
  if (Array.isArray(body)) {
    for (const item of body) redirectBodyOrgIds(item, orgId);
    return;
  }
  if (!body || typeof body !== "object") return;
  const record = body as Record<string, unknown>;
  for (const [key, value] of Object.entries(record)) {
    if (key === "orgId" && typeof value === "string") record[key] = orgId;
    else redirectBodyOrgIds(value, orgId);
  }
}
