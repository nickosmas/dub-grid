import { describe, expect, it } from "vitest";
import { loadAccountOrigins } from "./account-origins";

function client(answers: Record<string, unknown[]>) {
  const asked: string[] = [];
  const from = (table: string) => {
    asked.push(table);
    const builder: unknown = new Proxy(
      {},
      {
        get: (_target, name) =>
          name === "then"
            ? (resolve: (value: unknown) => void) =>
                resolve({ data: answers[table] ?? [], error: null })
            : () => builder,
      },
    );
    return builder;
  };
  return { asked, client: { from } as unknown as Parameters<typeof loadAccountOrigins>[0] };
}

describe("loadAccountOrigins", () => {
  it("knows a past team member by role or by removal, and the latest invitation", async () => {
    const { client: db } = client({
      platform_role_assignments: [{ user_id: "a" }],
      audit_log: [{ resource_id: "b" }],
      invitations: [
        { email: "C@example.com", org_id: "o-2", organizations: { name: "Cedar" } },
        { email: "c@example.com", org_id: "o-1", organizations: { name: "Birch" } },
      ],
    });
    const origins = await loadAccountOrigins(db, [
      { id: "a", email: "a@example.com" },
      { id: "b", email: null },
      { id: "c", email: "c@example.com" },
    ]);
    expect(origins.get("a")).toEqual({ formerTeam: true, invitedTo: null });
    expect(origins.get("b")).toEqual({ formerTeam: true, invitedTo: null });
    expect(origins.get("c")).toEqual({
      formerTeam: false,
      invitedTo: { orgId: "o-2", orgName: "Cedar" },
    });
  });

  it("asks nothing when everyone has an organization", async () => {
    const { client: db, asked } = client({});
    expect((await loadAccountOrigins(db, [])).size).toBe(0);
    expect(asked).toEqual([]);
  });
});
