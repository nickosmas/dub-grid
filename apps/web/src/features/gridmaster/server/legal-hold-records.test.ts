import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/features/account/server/data-copy", () => ({
  buildDataCopy: async () => ({ profile: "their profile" }),
}));
vi.mock("@/features/organization/server/archive-export", () => ({
  organizationArchiveFiles: async () => [{ name: "staff.csv", content: "staff" }],
}));
vi.mock("./data-requests", () => ({
  readRequestSubject: async (_db: unknown, id: string) =>
    id === "missing" ? null : { email: "held@example.test", name: "Hedy Held", employeeIds: [] },
}));
vi.mock("@/lib/db/deleted-accounts", () => ({
  fetchAccountNames: async (_db: unknown, ids: string[]) =>
    ids.includes("held") ? [{ id: "held", first_name: "Hedy", last_name: "Held" }] : [],
}));

import { buildHoldRecords } from "./legal-hold-records";

type Row = Record<string, unknown>;
let tables: Record<string, Row[]>;
let broken: string | null;

const db = {
  from: (table: string) => {
    let match: [string, string] = ["", ""];
    const query = {
      select: () => query,
      eq: (column: string, value: string) => ((match = [column, value]), query),
      order: () => query,
      range: async () => {
        const [column, value] = match;
        const read = (row: Row) =>
          column === "details->>targetUserId"
            ? (row.details as Row | null)?.targetUserId
            : row[column];
        return table === broken
          ? { data: null, error: new Error("down") }
          : { data: (tables[table] ?? []).filter((row) => read(row) === value), error: null };
      },
    };
    return query;
  },
} as unknown as SupabaseClient;

const open = async (subject: Parameters<typeof buildHoldRecords>[1]) =>
  new TextDecoder().decode(await buildHoldRecords(db, subject));
const count = (text: string, part: string) => text.split(part).length - 1;

describe("the records on a legal hold", () => {
  beforeEach(() => {
    broken = null;
    tables = {
      audit_log_full: [
        { id: 1, created_at: "1", actor_id: "held", resource_id: "held", action: "did.itself" },
        {
          id: 2,
          created_at: "2",
          actor_id: "x",
          details: { targetUserId: "held" },
          action: "done.to",
        },
        { id: 3, created_at: "3", actor_id: "x", org_id: "org", action: "in.org" },
      ],
      email_deliveries: [
        { id: 1, sent_at: "1", recipient: "held@example.test", subject: "Invitation" },
        { id: 2, sent_at: "2", recipient: "old@example.test", user_id: "held", subject: "Earlier" },
      ],
      notifications: [{ id: "n", created_at: "2", user_id: "held", title: "Still there" }],
      impersonation_sessions: [
        { session_id: "s", created_at: "1", gridmaster_id: "held", auth_session_id: "secret-id" },
      ],
      platform_leads: [{ user_id: "x", role: "owner" }],
      legal_hold_records: [
        {
          source: "notifications",
          user_id: "held",
          kept_at: "2027-01-01",
          record: { created_at: "1", user_id: "held", title: "Deleted since" },
        },
      ],
    };
  });

  it("holds a person's records, live and kept, each once and by name", async () => {
    const file = await open({ userId: "held" });
    expect(file).toContain("their profile");
    expect(count(file, "did.itself")).toBe(1);
    expect(file).toContain("done.to");
    expect(file).not.toContain("in.org");
    expect(file).toContain("Hedy Held (held)");
    expect(file).toContain("Invitation");
    expect(file).toContain("Earlier");
    expect(file.indexOf("Deleted since")).toBeLessThan(file.indexOf("Still there"));
    expect(file).toMatch(/Deleted since.*2027-01-01/);
  });

  it("leaves out session ids and files with nothing in them", async () => {
    const file = await open({ userId: "held" });
    expect(file).not.toContain("secret-id");
    expect(file).not.toContain("team-lead-role.csv");
  });

  it("holds an organization's records alone", async () => {
    const file = await open({ orgId: "org" });
    expect(file).toContain("staff.csv");
    expect(file).toContain("in.org");
    expect(file).not.toContain("done.to");
    expect(file).not.toContain("Deleted since");
  });

  it("makes no file when something can't be read", async () => {
    broken = "legal_hold_records";
    await expect(open({ userId: "held" })).rejects.toThrow("down");
    await expect(open({ userId: "missing" })).rejects.toThrow();
  });
});
