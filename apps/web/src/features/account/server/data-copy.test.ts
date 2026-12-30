// @vitest-environment node
import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { buildDataCopy } from "./data-copy";

const ME = "user-me";
const MY_RECORD = "employee-me";

function client(tables: Record<string, Record<string, unknown>[]>): SupabaseClient {
  return {
    from: (table: string) => {
      let columns = "*";
      const rows = () =>
        (tables[table] ?? []).map((row) =>
          columns === "*"
            ? row
            : Object.fromEntries(
                Object.entries(row).filter(([key]) => columns.split(", ").includes(key)),
              ),
        );
      const query: Record<string, unknown> = {};
      for (const method of ["eq", "in", "is", "order", "range"]) query[method] = () => query;
      query.select = (value: string) => {
        columns = value;
        return query;
      };
      query.maybeSingle = async () => ({ data: rows()[0] ?? null, error: null });
      query.then = (resolve: (value: unknown) => unknown) =>
        Promise.resolve({ data: rows(), error: null }).then(resolve);
      return query;
    },
  } as unknown as SupabaseClient;
}

describe("buildDataCopy", () => {
  it("lists what someone did without what it held about colleagues", async () => {
    const entry = { org_id: "org", actor_id: ME, actor_email: "me@example.com", by_dubgrid: false };
    const copy = await buildDataCopy(
      client({
        employees: [{ id: MY_RECORD, org_id: "org" }],
        audit_log_full: [
          {
            ...entry,
            id: 1,
            action: "employee.updated",
            resource_type: "employee",
            resource_id: "employee-colleague",
            details: { status_note: "On medical leave" },
          },
          {
            ...entry,
            id: 2,
            action: "employee.updated",
            resource_type: "employee",
            resource_id: MY_RECORD,
            details: { phone: "555-0100" },
          },
        ],
      }),
      { userId: ME, email: null },
    );

    expect(copy.audit_log).toEqual([
      { id: 1, org_id: "org", action: "employee.updated", resource_type: "employee" },
      {
        id: 2,
        org_id: "org",
        action: "employee.updated",
        resource_type: "employee",
        resource_id: MY_RECORD,
        details: { phone: "555-0100" },
      },
    ]);
  });
});
