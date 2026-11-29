import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { orgDb } from "./org-db";

/** Records every call made on a query, in order. */
function recordingClient() {
  const calls: Array<[string, ...unknown[]]> = [];
  const builder: Record<string, (...args: unknown[]) => unknown> = {};
  for (const method of ["select", "update", "delete", "insert", "upsert", "eq"]) {
    builder[method] = (...args: unknown[]) => {
      calls.push([method, ...args]);
      return builder;
    };
  }
  const client = {
    from: (table: string) => {
      calls.push(["from", table]);
      return builder;
    },
  } as unknown as SupabaseClient;
  return { client, calls };
}

/** The recording builder as a plain filter, so the test leaves supabase-js's deep typing alone. */
const asFilter = (query: unknown) => query as { eq(column: "org_id", value: string): unknown };

describe("orgDb (F-202)", () => {
  it("filters reads, updates and deletes to the organization", () => {
    const { client, calls } = recordingClient();
    const db = orgDb(client, "org-a");

    db.query("jobs", (jobs) => asFilter(jobs.select("id")));
    db.query("jobs", (jobs) => asFilter(jobs.update({ name: "Nurse" })));
    db.query("jobs", (jobs) => asFilter(jobs.delete()));

    expect(calls).toEqual([
      ["from", "jobs"],
      ["select", "id"],
      ["eq", "org_id", "org-a"],
      ["from", "jobs"],
      ["update", { name: "Nurse" }],
      ["eq", "org_id", "org-a"],
      ["from", "jobs"],
      ["delete"],
      ["eq", "org_id", "org-a"],
    ]);
  });

  it("writes inserted and upserted rows into the organization", () => {
    const { client, calls } = recordingClient();
    const db = orgDb(client, "org-a");

    db.insert("jobs", [{ name: "Nurse" }, { name: "Aide", org_id: "org-a" }]);
    db.upsert("jobs", { id: 1, name: "Nurse" }, { onConflict: "id" });

    expect(calls).toContainEqual([
      "insert",
      [
        { name: "Nurse", org_id: "org-a" },
        { name: "Aide", org_id: "org-a" },
      ],
    ]);
    expect(calls).toContainEqual([
      "upsert",
      { id: 1, name: "Nurse", org_id: "org-a" },
      { onConflict: "id" },
    ]);
  });

  it("refuses a row for another organization", () => {
    const { client } = recordingClient();
    const db = orgDb(client, "org-a");

    expect(() => db.insert("jobs", { org_id: "org-b" })).toThrow(/another organization/);
    expect(() => db.upsert("jobs", [{ org_id: "org-b" }])).toThrow(/another organization/);
  });

  it("refuses to run without an organization", () => {
    const { client } = recordingClient();
    expect(() => orgDb(client, "")).toThrow(/needs an organization/);
  });
});
