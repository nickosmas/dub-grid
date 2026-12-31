import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import {
  PLATFORM_STAFF_ROLES,
  platformRoleCan,
  type PlatformPermission,
  type PlatformStaffRole,
} from "@dubgrid/authz";
import { describe, expect, it } from "vitest";

const root = path.resolve(process.cwd(), "src/app/api/gridmaster");

function routeFiles(directory: string): string[] {
  return readdirSync(directory).flatMap((name) => {
    const file = path.join(directory, name);
    if (statSync(file).isDirectory()) return routeFiles(file);
    return name === "route.ts" ? [file] : [];
  });
}

const routes = routeFiles(root).map((file) => {
  const source = readFileSync(file, "utf8");
  const handlers = [
    ...source.matchAll(/export (?:async function|const) (GET|POST|PUT|PATCH|DELETE)\b/g),
  ];
  const guards = [...source.matchAll(/requirePlatformPermission\(req, (\[[^\]]+\]|"[^"]+")/g)];
  const permissions = guards.flatMap((guard) =>
    [...guard[1].matchAll(/"([^"]+)"/g)].map((match) => match[1] as PlatformPermission),
  );
  return {
    name: path.relative(root, path.dirname(file)),
    source,
    handlers: handlers.length,
    guards: guards.length,
    permissions,
  };
});

/** Routes a role may open at all. Anything a role gains has to be added here. */
const OPEN_TO: Record<PlatformStaffRole, string[]> = {
  support: [
    "emails",
    "emails/undelivered-invitations",
    "invitations",
    "notes",
    "notes/[noteId]",
    "notes/follow-ups",
    "organization-view",
    "organizations",
    "organizations/counts",
    "organizations/deleted",
    "organizations/names",
    "password-reset",
    "problems",
    "staff",
    "staff/[employeeId]",
    "users",
    "users/[userId]",
    "users/[userId]/notifications",
    "users/[userId]/security",
    "users/deleted",
  ],
  security: [
    "audit-log",
    "audit-log/day-counts",
    "audit-log/export",
    "audit-log/full",
    "compliance",
    "impersonation",
    "notes",
    "notes/[noteId]",
    "notes/follow-ups",
    "organization-view",
    "organizations/counts",
    "organizations/manage",
    "organizations/names",
    "password-reset",
    "problems",
    "security",
    "security/sessions",
    "staff/[employeeId]/history",
    "staff/[employeeId]/history/export",
    "users",
    "users/[userId]",
    "users/[userId]/force-logout",
    "users/[userId]/history",
    "users/[userId]/history/export",
    "users/[userId]/security",
    "users/[userId]/two-factor-reset",
    "users/deleted",
  ],
  operations: [
    "emails",
    "emails/undelivered-invitations",
    "invitations",
    "notes",
    "notes/[noteId]",
    "notes/follow-ups",
    "org-health",
    "organizations",
    "organizations/counts",
    "organizations/deleted",
    "organizations/manage",
    "organizations/names",
  ],
  billing: [
    "billing",
    "billing-history",
    "billing-policy",
    "notes",
    "notes/[noteId]",
    "notes/follow-ups",
    "organizations/deleted",
    "organizations/names",
    "problems",
    "stripe-sync",
    "subscription",
  ],
  engineering: ["jobs", "platform-flags"],
};

/** One read with the same answer for every role it opens to, so there is nothing to check again. */
const SAME_FOR_EVERY_ROLE = "organizations/names";
/** Its reader leaves out each part a role may not see (deleted-organizations.test.ts). */
const CHECKED_WHEN_READ = "organizations/deleted";

describe("Gridmaster routes by team role", () => {
  it("guards every handler with a named permission", () => {
    const unguarded = routes
      .filter((route) => !/authorizeAuditLogRead\(/.test(route.source))
      .filter((route) => route.handlers === 0 || route.guards < route.handlers)
      .map((route) => route.name);
    expect(unguarded).toEqual([]);
  });

  it("opens to each role only the routes its work needs", () => {
    for (const role of PLATFORM_STAFF_ROLES) {
      const open = routes
        .filter((route) => {
          const permissions: PlatformPermission[] = /authorizeAuditLogRead\(/.test(route.source)
            ? ["activity.read"]
            : route.permissions;
          return permissions.some((permission) => platformRoleCan(role, permission));
        })
        .map((route) => route.name)
        .sort();
      expect({ role, open }).toEqual({ role, open: [...OPEN_TO[role]].sort() });
    }
  });

  it("checks each action again where one handler serves several roles", () => {
    const unchecked = routes
      .filter((route) => /requirePlatformPermission\(req, \[/.test(route.source))
      .filter((route) => !/refusePlatformAction\(/.test(route.source))
      .filter((route) => route.name !== SAME_FOR_EVERY_ROLE)
      .filter((route) => route.name !== CHECKED_WHEN_READ)
      .map((route) => route.name);
    expect(unchecked).toEqual([]);
  });

  it("answers organization names with ids and names only", () => {
    const route = routes.find(({ name }) => name === SAME_FOR_EVERY_ROLE);
    expect(route?.handlers).toBe(1);
    expect(route?.source).toMatch(/export async function GET\(/);
    expect([...(route?.source.matchAll(/\.select\(([^)]*)\)/g) ?? [])].map((m) => m[1])).toEqual([
      '"id, name"',
    ]);
  });

  it("never hands a team role a client the database would refuse", () => {
    const userClient = routes
      .filter((route) => /createRequestSupabaseClient\(req\)/.test(route.source))
      .filter((route) => !/isGridmasterAccess\(auth\.access\)/.test(route.source))
      .filter((route) =>
        route.permissions.some((permission) =>
          PLATFORM_STAFF_ROLES.some((role) => platformRoleCan(role, permission)),
        ),
      )
      .map((route) => route.name);
    expect(userClient).toEqual([]);
  });
});
