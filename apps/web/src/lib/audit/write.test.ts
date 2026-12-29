import { beforeEach, describe, expect, it, vi } from "vitest";

const logError = vi.hoisted(() => vi.fn());
vi.mock("@/lib/logger", () => ({ default: { error: logError } }));

import { writeAuditLog } from "./write";

const row = { action: "schedule.published", org_id: "org-1" };
const client = (insert: () => unknown) =>
  ({ from: () => ({ insert }) }) as unknown as Parameters<typeof writeAuditLog>[0];

describe("writeAuditLog", () => {
  beforeEach(() => logError.mockClear());

  it("logs a returned error without failing the finished action", async () => {
    const error = { message: "timeout" };
    await expect(
      writeAuditLog(
        client(async () => ({ error })),
        row,
      ),
    ).resolves.toBeUndefined();
    expect(logError).toHaveBeenCalledWith(
      { error, action: "schedule.published", orgId: "org-1" },
      "Audit log write failed",
    );
  });

  it("does the same for a thrown one, and says nothing when it worked", async () => {
    await writeAuditLog(
      client(() => Promise.reject(new Error("offline"))),
      [row],
    );
    expect(logError).toHaveBeenCalledTimes(1);
    await writeAuditLog(
      client(async () => ({ error: null })),
      row,
    );
    expect(logError).toHaveBeenCalledTimes(1);
  });
});
