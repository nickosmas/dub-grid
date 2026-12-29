import { beforeEach, describe, expect, it, vi } from "vitest";

const captureException = vi.fn();
vi.mock("server-only", () => ({}));
vi.mock("@/lib/sentry", () => ({
  captureException: (...args: unknown[]) => captureException(...args),
}));
vi.mock("@/lib/logger", () => ({ default: { error: vi.fn() } }));

import { forgetEmail } from "./forget-email";

type Call = { table: string; change: unknown; filters: unknown[][] };

function fakeClient(failing?: string) {
  const calls: Call[] = [];
  const from = (table: string) => {
    const start = (change: unknown) => {
      const call: Call = { table, change, filters: [] };
      calls.push(call);
      const chain = {
        eq: (...args: unknown[]) => (call.filters.push(args), chain),
        is: (...args: unknown[]) => (call.filters.push(args), chain),
        then: (resolve: (value: unknown) => unknown) =>
          Promise.resolve({ error: table === failing ? { message: "down" } : null }).then(resolve),
      };
      return chain;
    };
    return { delete: () => start("delete"), update: (values: unknown) => start(values) };
  };
  return { client: { from } as never, calls };
}

describe("forgetEmail", () => {
  beforeEach(() => vi.clearAllMocks());

  it("clears the email of earlier deleted accounts, but no name and no terminated one's", async () => {
    const { client, calls } = fakeClient();
    expect(await forgetEmail(client, "Gia@Example.com", "test")).toEqual({ failed: false });

    const kept = calls.filter(({ table }) => table === "deleted_accounts");
    expect(kept[0]).toMatchObject({
      change: { erased_at: expect.any(String) },
      filters: [["email", "gia@example.com"]],
    });
    expect(Object.keys(kept[0]!.change as object)).toEqual(["erased_at"]);
    expect(kept[1]).toMatchObject({
      change: { email: null },
      filters: [
        ["email", "gia@example.com"],
        ["terminated_at", null],
      ],
    });
    expect(calls).toContainEqual({
      table: "email_deliveries",
      change: "delete",
      filters: [["recipient", "gia@example.com"]],
    });
  });

  it("reports a failure, still clears the rest, and does not throw", async () => {
    const { client, calls } = fakeClient("email_deliveries");
    expect(await forgetEmail(client, "gia@example.com", "test")).toEqual({ failed: true });
    expect(calls.filter(({ table }) => table === "deleted_accounts")).toHaveLength(2);
    expect(captureException).toHaveBeenCalledOnce();
  });

  it("does nothing without an email", async () => {
    const { client, calls } = fakeClient();
    expect(await forgetEmail(client, null, "test")).toEqual({ failed: false });
    expect(calls).toEqual([]);
  });
});
