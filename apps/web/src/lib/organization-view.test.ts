// @vitest-environment node
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { NextRequest } from "next/server";

vi.mock("@/lib/logger", () => ({ default: { error: vi.fn() } }));
const tables = new Map<string, { data: unknown; error: unknown }>();
const filters: Array<[string, string, unknown]> = [];

const client = {
  from(table: string) {
    const query: Record<string, unknown> = {};
    for (const name of ["select", "is", "gt", "eq"]) {
      query[name] = (...args: unknown[]) => {
        filters.push([table, String(args[0]), args[1]]);
        return query;
      };
    }
    // The roles are read as a list, every other table as one row.
    query.then = (done: (rows: unknown) => unknown) =>
      Promise.resolve(tables.get(table) ?? { data: [], error: null }).then(done);
    query.maybeSingle = async () => tables.get(table) ?? { data: null, error: null };
    return query;
  },
} as unknown as SupabaseClient;
vi.mock("@/lib/supabase-service", () => ({ getServiceClient: () => client }));

import { verifyOrganizationView } from "./organization-view";
import { ORGANIZATION_VIEW_COOKIE_NAME } from "./organization-view-cookie";
import { readOrganizationView, refuseWhileViewing } from "./organization-view-request";
import { readJsonBody } from "./request-body";

const input = { sessionId: "s1", viewerId: "v1", authSessionId: "a1" };
const set = (table: string, data: unknown) => tables.set(table, { data, error: null });

function request(path: string, init: { method?: string; body?: string; cookie?: string } = {}) {
  return new NextRequest(`http://localhost${path}`, {
    method: init.method ?? "GET",
    body: init.body,
    headers: init.cookie
      ? { cookie: `${ORGANIZATION_VIEW_COOKIE_NAME}=${encodeURIComponent(init.cookie)}` }
      : {},
  });
}
const COOKIE = JSON.stringify({ sessionId: "s1", expiresAt: "2999-01-01T00:00:00Z" });

beforeEach(() => {
  tables.clear();
  filters.length = 0;
  set("organization_view_sessions", {
    session_id: "s1",
    org_id: "o1",
    org_role: "admin",
    target_user_id: null,
  });
  set("profiles", { platform_role: "none" });
  set("platform_role_assignments", [{ role: "support" }]);
  set("organizations", { slug: "calm-haven" });
});

describe("verifyOrganizationView", () => {
  it("answers the role shown, with every permission an Admin can have", async () => {
    const view = await verifyOrganizationView(client, input);
    expect(view).toMatchObject({ orgId: "o1", orgRole: "admin", viewerAccess: ["support"] });
    expect(Object.values(view!.adminPermissions!).every(Boolean)).toBe(true);
    expect(filters).toEqual(
      expect.arrayContaining([
        ["organization_view_sessions", "viewer_id", "v1"],
        ["organization_view_sessions", "auth_session_id", "a1"],
        ["organization_view_sessions", "ended_at", null],
      ]),
    );
  });

  it("follows a person's own access as it is now", async () => {
    set("organization_view_sessions", {
      session_id: "s1",
      org_id: "o1",
      org_role: "super_admin",
      target_user_id: "p1",
    });
    set("organization_memberships", { org_role: "user", admin_permissions: null });
    await expect(verifyOrganizationView(client, input)).resolves.toMatchObject({
      orgRole: "user",
      targetUserId: "p1",
    });
    tables.delete("organization_memberships");
    await expect(verifyOrganizationView(client, input)).resolves.toBeNull();
  });

  it.each([
    ["a role that may not view", () => set("platform_role_assignments", [{ role: "billing" }])],
    ["a role taken away", () => tables.delete("platform_role_assignments")],
    [
      "a deactivated viewer",
      () => set("profiles", { platform_role: "gridmaster", deactivated_at: "x" }),
    ],
    ["an archived organization", () => tables.delete("organizations")],
    ["an ended session", () => tables.delete("organization_view_sessions")],
  ])("ends for %s", async (_name, change) => {
    change();
    await expect(verifyOrganizationView(client, input)).resolves.toBeNull();
  });
});

describe("a request made while viewing", () => {
  it("is refused when it changes something, and left alone otherwise", async () => {
    const save = { method: "POST", cookie: COOKIE };
    const refused = await refuseWhileViewing(request("/api/shifts/publish", save));
    expect(refused?.status).toBe(403);
    await expect(refused?.json()).resolves.toMatchObject({ code: "ORGANIZATION_VIEW_ONLY" });
    await expect(
      refuseWhileViewing(request("/api/shifts/publish", { method: "POST" })),
    ).resolves.toBeNull();

    const read = request("/api/schedule/manage", {
      ...save,
      body: JSON.stringify({ action: "fetchShifts" }),
    });
    await expect(refuseWhileViewing(read)).resolves.toBeNull();
    await expect(read.json()).resolves.toEqual({ action: "fetchShifts" });
  });

  it("is judged by the body a route has already read", async () => {
    const post = (action: string) =>
      request("/api/schedule/manage", {
        method: "POST",
        cookie: COOKIE,
        body: JSON.stringify({ action }),
      });
    const read = post("fetchShifts");
    await readJsonBody(read);
    await expect(refuseWhileViewing(read)).resolves.toBeNull();

    const save = post("upsertShift");
    await readJsonBody(save);
    expect((await refuseWhileViewing(save))?.status).toBe(403);

    // Read some other way, nobody knows what it asked for.
    const unknown = post("fetchShifts");
    await unknown.json();
    expect((await refuseWhileViewing(unknown))?.status).toBe(403);
  });

  it.each(["schedule/manage", "schedule/requests", "schedule/recurring", "employees/manage"])(
    "can tell what %s was asked for",
    (route) => {
      const source = readFileSync(`${process.cwd()}/src/app/api/${route}/route.ts`, "utf8");
      expect(source).toContain("await readJsonBody(req)");
      expect(source).not.toMatch(/\breq\.json\(\)/);
    },
  );

  it("is refused, never answered as the viewer, once the view has ended", async () => {
    tables.delete("organization_view_sessions");
    for (const cookie of [COOKIE, "not a view"]) {
      const answer = await readOrganizationView(request("/api/billing", { cookie }), "v1", "a1");
      if (!answer || !("response" in answer)) throw new Error("expected a refusal");
      expect(answer.response.status).toBe(403);
      // Still set: the page still says "view only", so its next save must be refused too.
      expect(answer.response.cookies.get(ORGANIZATION_VIEW_COOKIE_NAME)).toBeUndefined();
    }
  });

  it.each(["/api/gridmaster/team", "/api/account/logout-cleanup"])(
    "answers %s to the team member as themselves",
    async (path) => {
      tables.delete("organization_view_sessions");
      const answer = await readOrganizationView(request(path, { cookie: COOKIE }), "v1", "a1");
      expect(answer).toBeNull();
    },
  );
});
