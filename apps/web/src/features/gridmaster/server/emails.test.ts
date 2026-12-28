import { describe, expect, it } from "vitest";
import { countUndeliveredInvitations, narrowEmails } from "./emails";

function recorder() {
  const calls: unknown[][] = [];
  const query = new Proxy({} as Record<string, (...args: unknown[]) => unknown>, {
    get:
      (_target, name) =>
      (...args: unknown[]) => {
        calls.push([name, ...args]);
        return query;
      },
  });
  return { query, calls };
}

describe("a list of emails", () => {
  it("matches part of an address as typed, never as a pattern", () => {
    const { query, calls } = recorder();
    narrowEmails(query, { orgId: "org-1", result: "not-delivered", search: "a_b%" });
    expect(calls).toEqual([
      ["eq", "org_id", "org-1"],
      ["in", "status", ["failed", "bounced", "blocked"]],
      ["ilike", "recipient", "%a\\_b\\%%"],
    ]);
  });
});

describe("invitations that didn't arrive", () => {
  it("counts each by its latest email only", async () => {
    const rows = [
      { invitation_id: "a", status: "delivered" },
      { invitation_id: "a", status: "bounced" },
      { invitation_id: "b", status: "blocked" },
      { invitation_id: "b", status: "sent" },
      { invitation_id: "c", status: "sent" },
    ];
    const query: Record<string, unknown> = {
      then: (resolve: (value: unknown) => void) => resolve({ data: rows, error: null }),
    };
    for (const name of ["select", "is", "order", "limit"]) query[name] = () => query;
    expect(await countUndeliveredInvitations({ from: () => query } as never)).toBe(1);
  });
});
