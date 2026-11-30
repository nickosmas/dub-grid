import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { TENANT_TABLES } from "@/lib/db/org-db";
import { repoRootDir } from "./helpers/sql-inventory";

/**
 * F-202: the files `design/no-raw-tenant-query` skips. The pending list only
 * shrinks, so a file moved onto `orgDb` must come off it, and both tenant
 * table lists stay the same.
 */
const root = repoRootDir();
const exceptions = (await import(
  pathToFileURL(resolve(root, "eslint-rules/tenant-query-exceptions.mjs")).href
)) as { CROSS_ORGANIZATION: Record<string, string>; PENDING: string[] };
const ruleTables = (
  await import(pathToFileURL(resolve(root, "eslint-rules/tenant-tables.mjs")).href)
).TENANT_TABLES as Set<string>;

const rawTenantQuery = new RegExp(`\\.from\\(\\s*"(?:${TENANT_TABLES.join("|")})"`);

describe("tenant query exceptions (F-202)", () => {
  it("lists only files that still query a tenant table raw", () => {
    const moved = exceptions.PENDING.filter(
      (path) =>
        !existsSync(resolve(root, path)) ||
        !rawTenantQuery.test(readFileSync(resolve(root, path), "utf8")),
    );
    expect(moved).toEqual([]);
  });

  it("gives every cross-organization file a reason, and it still exists", () => {
    const stale = Object.entries(exceptions.CROSS_ORGANIZATION).filter(
      ([path, reason]) => !existsSync(resolve(root, path)) || reason.trim().length < 20,
    );
    expect(stale).toEqual([]);
  });

  it("names the same tenant tables as the lint rules", () => {
    expect([...ruleTables].sort()).toEqual([...TENANT_TABLES].sort());
  });
});
