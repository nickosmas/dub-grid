import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { canFollowUp, changeNote, listFollowUps, listNotes, type StoredNote } from "./notes";

const note = (more: Partial<StoredNote> = {}): StoredNote => ({
  id: "note-1",
  org_id: "org-1",
  user_id: null,
  body: "Call them",
  created_by: "support-1",
  created_at: "2026-12-20T18:00:00Z",
  assigned_to: "support-1",
  due_on: "2026-12-30",
  done_at: null,
  organizations: { name: "Harbor House" },
  ...more,
});

let tables: Record<string, object[]>;
const updates: unknown[] = [];

/** Applies equality, membership and null filters, which is all the module needs. */
function fakeDb(): SupabaseClient {
  return {
    from: (table: string) => {
      let rows = (tables[table] ?? []) as Record<string, unknown>[];
      const keep = (test: (row: Record<string, unknown>) => boolean) => {
        rows = rows.filter(test);
        return chain;
      };
      const chain: Record<string, unknown> = {
        select: () => chain,
        order: () => chain,
        range: () => chain,
        overrideTypes: () => chain,
        update: (values: unknown) => (updates.push(values), chain),
        eq: (column: string, value: unknown) => keep((row) => row[column] === value),
        in: (column: string, values: unknown[]) => keep((row) => values.includes(row[column])),
        is: (column: string) => keep((row) => row[column] == null),
        not: (column: string) => keep((row) => row[column] != null),
        then: (resolve: (value: unknown) => unknown) =>
          Promise.resolve({ data: rows, error: null }).then(resolve),
      };
      return chain;
    },
  } as unknown as SupabaseClient;
}

const person = (id: string, first_name: string, more = {}) => ({ id, first_name, ...more });

beforeEach(() => {
  updates.length = 0;
  tables = {
    platform_leads: [{ user_id: "owner-1", role: "owner" }],
    platform_role_assignments: [
      { user_id: "support-1", role: "support" },
      { user_id: "security-1", role: "security" },
      { user_id: "gone-1", role: "support" },
    ],
    profiles: [
      person("owner-1", "Olive"),
      person("support-1", "Sam"),
      person("security-1", "Sky"),
      person("gone-1", "Gail", { deactivated_at: "2026-12-01" }),
    ],
    platform_notes: [note()],
  };
});

describe("private notes", () => {
  it("offers a follow-up only to people who can open the page", async () => {
    const page = await listNotes(
      fakeDb(),
      { orgId: "org-1" },
      { id: "support-1", access: ["support"] },
    );
    expect(page.team.map(({ name }) => name)).toEqual(["Olive", "Sam"]);
    expect(page.notes[0]).toMatchObject({
      createdBy: { name: "Sam" },
      followUp: { dueOn: "2026-12-30", doneAt: null },
      canChange: true,
      canDelete: true,
    });
    expect(await canFollowUp(fakeDb(), "security-1", "organization")).toBe(false);
    expect(await canFollowUp(fakeDb(), "gone-1", "organization")).toBe(false);
  });

  it("shows each person their own follow-ups", async () => {
    const mine = await listFollowUps(fakeDb(), { id: "support-1", access: ["support"] });
    expect(mine).toMatchObject([{ aboutName: "Harbor House", leftBy: null }]);
    expect(await listFollowUps(fakeDb(), { id: "owner-1", access: ["owner"] })).toEqual([]);
  });

  it("gives an Owner what someone who left still had", async () => {
    tables.platform_notes = [note({ assigned_to: "gone-1" })];
    expect(await listFollowUps(fakeDb(), { id: "owner-1", access: ["owner"] })).toMatchObject([
      { leftBy: "Gail" },
    ]);
  });

  it("opens a finished follow-up again only when its date or person changes", async () => {
    const done = note({ done_at: "2026-12-21T00:00:00Z" });
    const followUp = { assignedTo: "support-1", dueOn: "2026-12-30" };
    await changeNote(fakeDb(), done, { body: "Called", followUp });
    await changeNote(fakeDb(), done, {
      body: "Called",
      followUp: { ...followUp, dueOn: "2027-01-04" },
    });
    expect(updates[0]).not.toHaveProperty("done_at");
    expect(updates[1]).toMatchObject({ done_at: null, done_by: null });
  });
});
