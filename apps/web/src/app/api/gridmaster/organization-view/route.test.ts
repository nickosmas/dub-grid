import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const requirePlatformPermission = vi.fn();
const requireSensitiveActionAuth = vi.fn();
const notice = vi.fn();
const inserts: Array<{ table: string; row: Record<string, unknown> }> = [];
const updates: string[] = [];
const filters: unknown[][] = [];
const rows = new Map<string, unknown>();
let auditError: unknown = null;
let history: Array<Record<string, unknown>> = [];

vi.mock("@/app/api/gridmaster/_lib/impersonation-notice", () => ({
  scheduleImpersonationNotice: (input: unknown) => notice(input),
}));
vi.mock("@/lib/api-auth", () => ({
  requirePlatformPermission: (...args: unknown[]) => requirePlatformPermission(...args),
  requireSensitiveActionAuth: (...args: unknown[]) => requireSensitiveActionAuth(...args),
}));
vi.mock("@/features/gridmaster/server/person-record", () => ({
  resolveActors: async () => ({ v1: "support@dubgrid.test", p1: "janet@calm.test" }),
}));
vi.mock("@/lib/csrf", () => ({ validateCsrfOrigin: () => null }));
vi.mock("@/lib/logger", () => ({ default: { error: vi.fn() } }));
vi.mock("@/lib/audit/origin", () => ({ auditOrigin: async () => ({ ip_address: "203.0.113.7" }) }));
vi.mock("@/lib/supabase-service", () => ({
  getServiceClient: () => ({
    from(table: string) {
      const query: Record<string, unknown> = {};
      for (const name of ["select", "eq", "is", "order", "range"]) {
        query[name] = (...args: unknown[]) => {
          if (name === "eq") filters.push([table, ...args]);
          return query;
        };
      }
      query.maybeSingle = async () => ({ data: rows.get(table) ?? null, error: null });
      query.single = query.maybeSingle;
      query.update = () => {
        updates.push(table);
        return query;
      };
      query.insert = (row: Record<string, unknown>) => {
        inserts.push({ table, row });
        return query;
      };
      query.then = (resolve: (value: unknown) => void) =>
        resolve({
          data: table === "organization_view_sessions" ? history : [],
          error: table === "audit_log" ? auditError : null,
        });
      return query;
    },
  }),
}));

import { GET, POST } from "./route";

const ORG_ID = "22222222-2222-4222-8222-222222222222";
const PERSON_ID = "11111111-1111-4111-8111-111111111111";
const reason = "The schedule looks empty to them";
const start = (extra: Record<string, unknown>) =>
  POST(
    new NextRequest("http://localhost/api/gridmaster/organization-view", {
      method: "POST",
      body: JSON.stringify({ action: "start", orgId: ORG_ID, reason, ...extra }),
    }),
  );

beforeEach(() => {
  vi.clearAllMocks();
  inserts.length = 0;
  updates.length = 0;
  filters.length = 0;
  rows.clear();
  auditError = null;
  history = [];
  requirePlatformPermission.mockResolvedValue({
    user: { id: "viewer", email: "support@example.com" },
    sessionId: "auth-session",
    role: "support",
  });
  requireSensitiveActionAuth.mockResolvedValue({});
  rows.set("organizations", { name: "Calm Haven", workspace_kind: "real", archived_at: null });
  rows.set("organization_view_sessions", {
    session_id: "view-1",
    expires_at: "2999-01-01T00:00:00.000Z",
  });
});

describe("POST /api/gridmaster/organization-view", () => {
  it("opens a view as a role, records it and sets the cookie", async () => {
    const response = await start({ role: "admin" });
    expect(response.status).toBe(200);
    expect(requirePlatformPermission).toHaveBeenCalledWith(expect.anything(), "impersonation.view");
    expect(inserts.map(({ table }) => table)).toEqual(["organization_view_sessions", "audit_log"]);
    expect(inserts[0].row).toMatchObject({
      viewer_id: "viewer",
      auth_session_id: "auth-session",
      org_role: "admin",
      reason,
    });
    expect(inserts[1].row).toMatchObject({ action: "impersonation.view_started", org_id: ORG_ID });
    expect(JSON.parse(response.cookies.get("dubgrid-organization-view")!.value)).toMatchObject({
      sessionId: "view-1",
      organizationName: "Calm Haven",
      role: "admin",
      personName: null,
      personId: null,
    });
    // It refuses changes, so it must outlast the view on a page left open.
    expect(response.cookies.get("dubgrid-organization-view")!.maxAge).toBeGreaterThan(30 * 60);
    expect(notice).not.toHaveBeenCalled();
  });

  it("follows a member and tells them", async () => {
    rows.set("organization_memberships", { org_role: "user" });
    rows.set("profiles", { first_name: "Janet", last_name: "Morrison" });
    const response = await start({ targetUserId: PERSON_ID });
    expect(response.status).toBe(200);
    expect(notice).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "start", targetUserId: PERSON_ID }),
    );
  });

  it("refuses someone who isn't a member, an archived organization and a missing reason", async () => {
    expect((await start({ targetUserId: PERSON_ID })).status).toBe(409);
    expect((await start({ role: "user", reason: "short" })).status).toBe(400);
    expect((await start({ role: "user", targetUserId: PERSON_ID })).status).toBe(400);
    rows.set("organizations", { name: "Old", workspace_kind: "real", archived_at: "2026-01-01" });
    expect((await start({ role: "user" })).status).toBe(409);
    expect(inserts).toHaveLength(0);
  });

  it("needs the permission and a recent sign-in", async () => {
    requireSensitiveActionAuth.mockResolvedValueOnce({
      response: NextResponse.json({}, { status: 403 }),
    });
    expect((await start({ role: "user" })).status).toBe(403);
    requirePlatformPermission.mockResolvedValueOnce({
      response: NextResponse.json({}, { status: 403 }),
    });
    expect((await start({ role: "user" })).status).toBe(403);
    expect(inserts).toHaveLength(0);
  });

  it("closes the view again when it can't be recorded", async () => {
    auditError = { message: "down" };
    const response = await start({ role: "user" });
    expect(response.status).toBe(500);
    expect(response.cookies.get("dubgrid-organization-view")).toBeUndefined();
    expect(updates.at(-1)).toBe("organization_view_sessions");
  });
});

describe("GET /api/gridmaster/organization-view", () => {
  const session = {
    session_id: "s1",
    viewer_id: "v1",
    org_id: ORG_ID,
    org_role: "admin",
    target_user_id: null,
    reason,
    ip_address: null,
    user_agent: null,
    created_at: "2026-12-26T10:00:00.000Z",
    expires_at: "2026-12-26T10:30:00.000Z",
    ended_at: null,
    organizations: { name: "Calm Haven" },
  };
  const read = (query = "") =>
    GET(new NextRequest(`http://localhost/api/gridmaster/organization-view${query}`));

  it("lists who looked, as whom, and how each look ended", async () => {
    history = [
      session,
      { ...session, session_id: "s2", target_user_id: "p1", ended_at: "2026-12-26T10:05:00.000Z" },
      { ...session, session_id: "s3", ended_at: "2026-12-26T11:00:00.000Z" },
      { ...session, session_id: "s4", viewer_id: "gone" },
    ];
    const { entries } = await (await read()).json();
    expect(entries[0]).toMatchObject({
      gridmasterEmail: "support@dubgrid.test",
      targetEmail: "Admin",
      targetOrgName: "Calm Haven",
      justification: reason,
      endedAt: null,
      endReason: null,
    });
    expect(entries[1]).toMatchObject({ targetEmail: "janet@calm.test", endReason: "manual" });
    // Closed late, so it ended when it ran out.
    expect(entries[2]).toMatchObject({ endedAt: session.expires_at, endReason: "expired" });
    expect(entries[3].gridmasterEmail).toBe("Unknown account");
  });

  it("reads one organization's looks when asked for it", async () => {
    history = [session];
    expect((await read(`?orgId=${ORG_ID}`)).status).toBe(200);
    expect(filters).toEqual([["organization_view_sessions", "org_id", ORG_ID]]);
    expect((await read("?orgId=nope")).status).toBe(400);
  });

  it("needs the history permission and sensible paging", async () => {
    expect((await read("?limit=5000")).status).toBe(400);
    requirePlatformPermission.mockResolvedValueOnce({
      response: NextResponse.json({}, { status: 403 }),
    });
    expect((await read()).status).toBe(403);
    expect(requirePlatformPermission).toHaveBeenLastCalledWith(
      expect.anything(),
      "impersonation.history",
    );
  });
});
