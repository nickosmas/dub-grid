import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  hasStartedSelfDeletion,
  recordSelfDeletionStarted,
  SELF_DELETION_RESUME_WINDOW_MS,
  startedSelfDeletionOrgIds,
} from "./self-deletion";

function clientFinding(rows: unknown[]) {
  const filters: Array<[string, string, unknown]> = [];
  const chain = {
    select: () => chain,
    eq: (column: string, value: unknown) => (filters.push(["eq", column, value]), chain),
    gte: (column: string, value: unknown) => (filters.push(["gte", column, value]), chain),
    limit: async () => ({ data: rows, error: null }),
    not: async () => ({ data: rows, error: null }),
  };
  return { client: { from: () => chain } as never, filters };
}

describe("hasStartedSelfDeletion", () => {
  // An old record used to let a user skip the permission check indefinitely,
  // even after joining an organization that requires approved deletion.
  it("counts only a record started within the resume window", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-09-25T12:00:00.000Z"));
    const { client, filters } = clientFinding([{ id: 1 }]);

    await expect(hasStartedSelfDeletion(client, "user-1", "account")).resolves.toBe(true);

    expect(filters).toContainEqual(["eq", "action", "account.deletion_started"]);
    expect(filters).toContainEqual([
      "gte",
      "created_at",
      new Date(
        Date.parse("2026-09-25T12:00:00.000Z") - SELF_DELETION_RESUME_WINDOW_MS,
      ).toISOString(),
    ]);
    vi.useRealTimers();
  });

  it("finds no resumable deletion when there is no recent record", async () => {
    const { client } = clientFinding([]);

    await expect(hasStartedSelfDeletion(client, "user-1", "gdpr")).resolves.toBe(false);
  });
});

describe("the organizations a self-deletion began in", () => {
  it("records one entry per organization, or one with none", async () => {
    const insert = vi.fn(async () => ({ error: null }));
    const client = { from: () => ({ insert }) } as never;
    const input = { userId: "user-1", email: "a@b.c", kind: "account" as const };

    await recordSelfDeletionStarted(client, { ...input, orgIds: ["org-1", "org-2"] });
    expect(insert).toHaveBeenLastCalledWith([
      expect.objectContaining({ org_id: "org-1", action: "account.deletion_started" }),
      expect.objectContaining({ org_id: "org-2", action: "account.deletion_started" }),
    ]);
    await recordSelfDeletionStarted(client, { ...input, orgIds: [] });
    expect(insert).toHaveBeenLastCalledWith([expect.objectContaining({ org_id: null })]);
  });

  it("reads each organization back once", async () => {
    const { client } = clientFinding([{ org_id: "org-1" }, { org_id: "org-1" }]);
    await expect(startedSelfDeletionOrgIds(client, "user-1")).resolves.toEqual(["org-1"]);
  });
});
