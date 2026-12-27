import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const requirePlatformPermission = vi.fn();
const requireOrgPermissions = vi.fn();
const platformFrom = vi.fn();
const orgFrom = vi.fn();
const fetchFilteredAuditRows = vi.fn();

vi.mock("@/lib/api-auth", () => ({
  requirePlatformPermission: async (req: NextRequest, permission: unknown) => ({
    access: ["owner"],
    ...(await requirePlatformPermission(req, permission)),
  }),
  refusePlatformAction: () => null,
}));

vi.mock("@/app/api/shared/permissions", () => ({
  requireOrgPermissions: (
    req: NextRequest,
    orgId: string,
    isAllowed: (permissions: Record<string, boolean>) => boolean,
  ) => requireOrgPermissions(req, orgId, isAllowed),
}));

vi.mock("@/lib/supabase-service", () => ({
  getServiceClient: () => ({
    from: platformFrom,
  }),
}));

vi.mock("@/lib/audit/server-query", () => ({
  fetchFilteredAuditRows: (...args: unknown[]) => fetchFilteredAuditRows(...args),
}));

import { GET } from "./route";
import { resolveAuditActionScope } from "@/lib/audit/audience";

const ORG_ID = "11111111-1111-4111-8111-111111111111";
const ACTOR_ID = "22222222-2222-4222-8222-222222222222";
const EMPLOYEE_ID = "33333333-3333-4333-8333-333333333333";

function makeAuditRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 42,
    org_id: ORG_ID,
    actor_id: ACTOR_ID,
    actor_email: "admin@example.com",
    action: "employee.updated",
    resource_type: "employee",
    resource_id: EMPLOYEE_ID,
    details: { field: "name" },
    created_at: "2026-05-01T15:00:00.000Z",
    ...overrides,
  };
}

function makeAuditQuery(rows = [makeAuditRow()]) {
  const query = {
    select: vi.fn(() => query),
    order: vi.fn(() => query),
    range: vi.fn(() => query),
    eq: vi.fn(() => query),
    like: vi.fn(() => query),
    then: (
      resolve: (value: { data: unknown[]; error: null }) => unknown,
      reject: (reason?: unknown) => unknown,
    ) => Promise.resolve({ data: rows, error: null }).then(resolve, reject),
  };
  return query;
}

function makeInQuery(rows: Record<string, unknown>[]) {
  const query = {
    select: vi.fn(() => query),
    in: vi.fn(() => Promise.resolve({ data: rows, error: null })),
  };
  return query;
}

function makeAuditClientFrom() {
  return vi.fn((table: string) => {
    if (table === "audit_log") {
      return makeAuditQuery();
    }
    if (table === "profiles") {
      return makeInQuery([
        {
          id: ACTOR_ID,
          first_name: "Jordan",
          last_name: "Admin",
        },
      ]);
    }
    if (
      table === "platform_leads" ||
      table === "platform_role_assignments" ||
      table === "impersonation_sessions"
    ) {
      return makeInQuery([]);
    }
    if (table === "employees") {
      return makeInQuery([
        {
          id: EMPLOYEE_ID,
          first_name: "Alexandra",
          last_name: "Stone",
          email: "alexandra@example.com",
        },
      ]);
    }
    if (table === "invitations") {
      return makeInQuery([]);
    }
    if (table === "organizations") {
      return makeInQuery([
        {
          id: ORG_ID,
          name: "Arden Wood",
        },
      ]);
    }
    throw new Error(`Unexpected table: ${table}`);
  });
}

function makeRequest(url: string) {
  return new NextRequest(url);
}

describe("GET /api/gridmaster/audit-log/full", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    platformFrom.mockImplementation(makeAuditClientFrom());
    orgFrom.mockImplementation(makeAuditClientFrom());
    fetchFilteredAuditRows.mockResolvedValue([makeAuditRow()]);

    requirePlatformPermission.mockResolvedValue({
      session: { access_token: "token" },
      user: { id: "gridmaster-user" },
    });
    requireOrgPermissions.mockImplementation(
      async (
        _req: NextRequest,
        requestedOrgId: string,
        isAllowed: (permissions: Record<string, boolean>) => boolean,
      ) => {
        const permissions = {
          isGridmaster: false,
          isSuperAdmin: true,
          canManageEmployees: false,
        };
        if (!isAllowed(permissions)) {
          return {
            response: NextResponse.json({ error: "Insufficient permissions" }, { status: 403 }),
          };
        }
        return {
          actor: { id: "super-admin-user" },
          permissions,
          orgId: requestedOrgId,
          serviceClient: { from: orgFrom },
          userClient: {},
        };
      },
    );
  });

  it("filters by the effective organization when the caller is inside a sandbox", async () => {
    const SANDBOX_ORG_ID = "99999999-9999-4999-8999-999999999999";
    requireOrgPermissions.mockResolvedValue({
      actor: { id: "super-admin-user" },
      permissions: { isGridmaster: false, isSuperAdmin: true, canManageEmployees: false },
      orgId: SANDBOX_ORG_ID,
      serviceClient: { from: orgFrom },
      userClient: {},
    });

    const response = await GET(
      makeRequest(`http://localhost/api/gridmaster/audit-log/full?orgId=${ORG_ID}&limit=25`),
    );

    expect(response.status).toBe(200);
    expect(fetchFilteredAuditRows).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ orgId: SANDBOX_ORG_ID }),
      "org",
    );
  });

  it("allows org super admins to load their org-scoped activity log", async () => {
    const response = await GET(
      makeRequest(
        `http://localhost/api/gridmaster/audit-log/full?orgId=${ORG_ID}&limit=25&actionPrefix=employee.`,
      ),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      entries: [
        {
          id: 42,
          orgId: ORG_ID,
          orgName: "Arden Wood",
          actorId: ACTOR_ID,
          actorEmail: "admin@example.com",
          actorName: "Jordan Admin",
          actorAvatarColor: null,
          action: "employee.updated",
          resourceType: "employee",
          resourceId: EMPLOYEE_ID,
          targetLabel: "Alexandra Stone",
          targetEmail: "alexandra@example.com",
          targetUserId: null,
          details: { field: "name" },
          createdAt: "2026-05-01T15:00:00.000Z",
        },
      ],
    });
    expect(requireOrgPermissions).toHaveBeenCalledWith(
      expect.any(NextRequest),
      ORG_ID,
      expect.any(Function),
    );
    expect(requirePlatformPermission).not.toHaveBeenCalled();
    expect(fetchFilteredAuditRows).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        orgId: ORG_ID,
        actionPrefix: "employee.",
        // An organization's own admin reads through the org allowlist.
        actionPrefixes: (
          resolveAuditActionScope("org", undefined) as Extract<
            ReturnType<typeof resolveAuditActionScope>,
            { kind: "allowlist" }
          >
        ).actions,
      }),
      "org",
    );
  });

  it("keeps where an action came from out of an organization's own log", async () => {
    fetchFilteredAuditRows.mockResolvedValue([
      makeAuditRow({ ip_address: "203.0.113.7", user_agent: "Safari" }),
    ]);

    const own = await GET(
      makeRequest(`http://localhost/api/gridmaster/audit-log/full?orgId=${ORG_ID}`),
    );
    const body = await own.text();
    expect(body).toContain("employee.updated");
    expect(body).not.toMatch(/203\.0\.113\.7|Safari|origin/);

    const platform = await GET(makeRequest("http://localhost/api/gridmaster/audit-log/full"));
    const { entries } = await platform.json();
    expect(entries[0].origin).toEqual({
      ipAddress: "203.0.113.7",
      userAgent: "Safari",
      impersonation: null,
    });
  });

  it("shows an organization DubGrid's visit without who made it or why", async () => {
    const visit = makeAuditRow({
      actor_email: "support.person@example.com",
      action: "impersonation.view_started",
      resource_type: "organization_view_session",
      resource_id: "session-1",
      details: { initiated_by: "gridmaster", role: "admin", reason: "Private support reason" },
      ip_address: "203.0.113.7",
    });
    fetchFilteredAuditRows.mockResolvedValue([visit]);
    const url = `http://localhost/api/gridmaster/audit-log/full?orgId=${ORG_ID}`;

    for (const request of [url, `${url}&group=true`]) {
      const body = await (await GET(makeRequest(request))).text();
      expect(body).toContain("support_access.viewed");
      expect(body).not.toMatch(
        new RegExp(`Private support reason|support\\.person|Jordan|session-1|203|${ACTOR_ID}`),
      );
    }

    const platform = await GET(makeRequest("http://localhost/api/gridmaster/audit-log/full"));
    expect(await platform.text()).toContain("Private support reason");
  });

  it("narrows an org admin's category filter to org-visible actions", async () => {
    await GET(
      makeRequest(
        `http://localhost/api/gridmaster/audit-log/full?orgId=${ORG_ID}&actionPrefixes=billing.`,
      ),
    );

    const [, filters] = fetchFilteredAuditRows.mock.calls[0] as [
      unknown,
      { actionPrefixes: string[] },
    ];
    expect(filters.actionPrefixes).toContain("billing.payment_failed");
    expect(filters.actionPrefixes).not.toContain("billing.portal_opened");
    expect(filters.actionPrefixes).not.toContain("billing.seats_synced");
    expect(filters.actionPrefixes.every((action) => action.startsWith("billing."))).toBe(true);
  });

  it("returns nothing to an org admin asking for a platform-only category", async () => {
    const response = await GET(
      makeRequest(
        `http://localhost/api/gridmaster/audit-log/full?orgId=${ORG_ID}&actionPrefixes=impersonation.`,
      ),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ entries: [] });
    expect(fetchFilteredAuditRows).not.toHaveBeenCalled();
  });

  it("passes a gridmaster's org-scoped prefixes through untouched", async () => {
    requireOrgPermissions.mockImplementationOnce(async () => ({
      actor: { id: "gridmaster-user" },
      permissions: { isGridmaster: true, isSuperAdmin: false, canManageEmployees: false },
      serviceClient: { from: orgFrom },
      userClient: {},
    }));

    await GET(
      makeRequest(
        `http://localhost/api/gridmaster/audit-log/full?orgId=${ORG_ID}&actionPrefixes=impersonation.,security.`,
      ),
    );

    expect(fetchFilteredAuditRows).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ actionPrefixes: ["impersonation.", "security."] }),
      "platform",
    );
  });

  it("keeps unscoped full audit log access platform-gridmaster only", async () => {
    const response = await GET(
      makeRequest("http://localhost/api/gridmaster/audit-log/full?limit=25"),
    );

    expect(response.status).toBe(200);
    expect(requirePlatformPermission).toHaveBeenCalledTimes(1);
    expect(requireOrgPermissions).not.toHaveBeenCalled();
    expect(fetchFilteredAuditRows).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ limit: 25 }),
      "platform",
    );
  });

  it("rejects org-scoped activity requests when org permissions are insufficient", async () => {
    requireOrgPermissions.mockImplementationOnce(
      async (
        _req: NextRequest,
        _orgId: string,
        isAllowed: (permissions: Record<string, boolean>) => boolean,
      ) => {
        const permissions = {
          isGridmaster: false,
          isSuperAdmin: false,
          canManageEmployees: false,
        };
        if (!isAllowed(permissions)) {
          return {
            response: NextResponse.json({ error: "Insufficient permissions" }, { status: 403 }),
          };
        }
        throw new Error("Unexpected authorization success");
      },
    );

    const response = await GET(
      makeRequest(`http://localhost/api/gridmaster/audit-log/full?orgId=${ORG_ID}`),
    );

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toEqual({
      error: "Insufficient permissions",
    });
    expect(orgFrom).not.toHaveBeenCalled();
  });
});
