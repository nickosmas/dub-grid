import { describe, expect, it } from "vitest";
import { enrichAuditRows } from "./enrich";

function fakeClient(tables: Record<string, unknown[]>) {
  return {
    from(table: string) {
      const result = { data: tables[table] ?? [], error: null };
      const builder: Record<string, unknown> = {
        select: () => builder,
        in: () => builder,
        then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
          Promise.resolve(result).then(resolve, reject),
      };
      return builder;
    },
  } as never;
}

describe("enrichAuditRows", () => {
  it("names the person whose day a schedule edit changed (46h)", async () => {
    const [entry] = await enrichAuditRows(
      fakeClient({
        employees: [{ id: "emp-1", first_name: "Laura", last_name: "Marshall", email: null }],
      }),
      [
        {
          id: 1,
          org_id: null,
          actor_id: null,
          action: "shift.updated",
          resource_type: "shift",
          resource_id: "emp-1:2026-10-22",
          details: {},
          created_at: "2026-10-21T12:00:00.000Z",
        },
      ],
    );

    expect(entry?.targetLabel).toBe("Laura Marshall");
  });

  it("names a shift request by the one who asked, so they read it as theirs", async () => {
    const [entry] = await enrichAuditRows(
      fakeClient({
        employees: [
          { id: "emp-2", first_name: "Maria", last_name: "Garcia", email: null, user_id: "user-2" },
        ],
      }),
      [
        {
          id: 2,
          org_id: null,
          actor_id: "user-3",
          action: "shift_request.resolved",
          resource_type: "shift_request",
          resource_id: "req-1",
          details: { requester_emp_id: "emp-2", type: "swap", approved: true },
          created_at: "2026-12-14T12:00:00.000Z",
        },
      ],
    );

    expect(entry?.targetLabel).toBe("Maria Garcia");
    expect(entry?.targetUserId).toBe("user-2");
  });

  it("carries the actor's avatar color from the row's own organization", async () => {
    const [entry] = await enrichAuditRows(
      fakeClient({
        profiles: [{ id: "user-1", first_name: "Dana", last_name: "Ruiz" }],
        employees: [
          { org_id: "org-2", user_id: "user-1", avatar_color: 9 },
          { org_id: "org-1", user_id: "user-1", avatar_color: 4 },
        ],
      }),
      [
        {
          id: 3,
          org_id: "org-1",
          actor_id: "user-1",
          action: "shift.updated",
          resource_type: "shift",
          resource_id: null,
          details: {},
          created_at: "2026-12-14T12:00:00.000Z",
        },
      ],
    );

    expect(entry?.actorAvatarColor).toBe(4);
  });

  it("names an impersonation only for the account that opened it", async () => {
    const row = {
      id: 3,
      org_id: null,
      action: "employee.updated",
      resource_type: "employee",
      resource_id: "emp-1",
      impersonation_session_id: "s-1",
      details: {},
      created_at: "2026-12-14T12:00:00.000Z",
    };
    const entries = await enrichAuditRows(
      fakeClient({
        impersonation_sessions: [
          {
            session_id: "s-1",
            gridmaster_id: "owner",
            target_user_id: "user-2",
            justification: "Ticket 42",
            created_at: "2026-12-14T11:50:00.000Z",
          },
        ],
        profiles: [{ id: "user-2", first_name: "Maria", last_name: "Garcia" }],
      }),
      [
        { ...row, actor_id: "owner" },
        { ...row, id: 4, actor_id: "someone-else" },
      ],
      { includeOrigin: true },
    );

    expect(entries[0]?.origin?.impersonation).toMatchObject({
      reason: "Ticket 42",
      targetName: "Maria Garcia",
    });
    expect(entries[1]?.origin?.impersonation).toBeNull();
  });

  it("credits the DubGrid team once who it was is gone, never an automatic update", async () => {
    const row = {
      id: 9,
      org_id: "org-1",
      actor_id: null,
      actor_email: null,
      resource_type: "organization",
      resource_id: "org-1",
      details: {},
      created_at: "2019-12-14T12:00:00.000Z",
    };
    const [cleaned, automatic, customer] = await enrichAuditRows(
      fakeClient({ profiles: [{ id: "user-2", first_name: "Maria", last_name: "Garcia" }] }),
      [
        { ...row, action: "org.suspended", by_dubgrid: true },
        { ...row, action: "org.suspended", by_dubgrid: false },
        { ...row, action: "employee.updated", actor_id: "user-2" },
      ],
    );
    expect(cleaned).toMatchObject({ actorId: "dubgrid", actorName: "DubGrid Operations" });
    expect(automatic).toMatchObject({ actorId: null, actorName: null });
    expect(customer).toMatchObject({ actorId: "user-2", actorName: "Maria Garcia" });
  });
});
