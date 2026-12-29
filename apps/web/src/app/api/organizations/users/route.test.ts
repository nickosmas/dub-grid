import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { INTERNAL_IDS, VIEWERS, internalProfilesFrom } from "@/__tests__/helpers/internal-people";

const requireOrgPermissions = vi.fn();
const getServiceClient = vi.fn();

vi.mock("@/app/api/shared/permissions", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/app/api/shared/permissions")>()),
  requireOrgPermissions: (...args: unknown[]) => requireOrgPermissions(...args),
}));
vi.mock("@/lib/supabase-service", () => ({ getServiceClient: () => getServiceClient() }));
vi.mock("@/lib/logger", () => ({ default: { error: vi.fn() } }));

import { GET } from "./route";

const ORG_ID = "11111111-1111-4111-8111-111111111111";
const idListSizes: number[] = [];
const MEMBER_IDS = ["member-1", "qa-person", "qa-viewer"];

function membershipsAndProfiles(memberIds = MEMBER_IDS) {
  const resolved = (data: { id: string }[]) => {
    let rows = data;
    const query = {
      select: () => query,
      eq: () => query,
      is: () => query,
      in: (_column: string, ids: string[]) => {
        idListSizes.push(ids.length);
        rows = rows.filter((row) => ids.includes(row.id));
        return query;
      },
      order: () => query,
      range: (from: number, to: number) => {
        rows = rows.slice(from, to + 1);
        return query;
      },
      then: (resolve: (value: unknown) => unknown) =>
        Promise.resolve({ data: rows, error: null }).then(resolve),
    };
    return query;
  };
  return {
    from: (table: string) =>
      table === "organization_memberships"
        ? resolved(memberIds.map((id) => ({ id: `m-${id}`, user_id: id, org_id: ORG_ID })))
        : resolved(memberIds.map((id) => ({ id, first_name: id, platform_role: "none" }))),
    auth: {
      admin: {
        getUserById: async (id: string) => ({ data: { user: { id, email: `${id}@example.com` } } }),
      },
    },
  };
}

async function usersFor(viewer: (typeof VIEWERS)[keyof typeof VIEWERS]) {
  requireOrgPermissions.mockResolvedValue({
    orgId: ORG_ID,
    actor: viewer.actor,
    permissions: { isGridmaster: viewer.isGridmaster, isSuperAdmin: true },
    serviceClient: { from: internalProfilesFrom(INTERNAL_IDS) },
  });
  const response = await GET(
    new NextRequest(`http://localhost/api/organizations/users?orgId=${ORG_ID}`),
  );
  expect(response.status).toBe(200);
  const { users } = (await response.json()) as { users: Array<{ id: string }> };
  return users.map((user) => user.id);
}

describe("GET /api/organizations/users", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getServiceClient.mockReturnValue(membershipsAndProfiles());
  });

  it("leaves internal accounts out for a client super admin", async () => {
    expect(await usersFor(VIEWERS.client)).toEqual(["member-1"]);
  });

  it("names every member of a large organization", async () => {
    idListSizes.length = 0;
    const memberIds = Array.from({ length: 620 }, (_, i) => `member-${i}`);
    getServiceClient.mockReturnValue(membershipsAndProfiles(memberIds));

    expect(await usersFor(VIEWERS.gridmaster)).toHaveLength(620);
    expect(Math.max(...idListSizes)).toBeLessThanOrEqual(150);
  });

  it("keeps them for an internal viewer and a Gridmaster", async () => {
    expect(await usersFor(VIEWERS.internal)).toEqual(MEMBER_IDS);
    expect(await usersFor(VIEWERS.gridmaster)).toEqual(MEMBER_IDS);
  });
});
