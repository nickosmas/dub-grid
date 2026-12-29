import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  fetchRequestDeciderNames,
  fetchShiftRequestResults,
  selectDepartedShifts,
  selectShiftRequestResults,
  type RequestShiftChangeRow,
} from "./request-results";

const ORG = "00000000-0000-4000-8000-000000000001";
const AISHA = "00000000-0000-4000-8000-0000000000a1";
const BEN = "00000000-0000-4000-8000-0000000000b1";
const CARA = "00000000-0000-4000-8000-0000000000c1";
const DANA = "00000000-0000-4000-8000-0000000000d1";
const DAY_KEY = "00000000-0000-4000-8000-00000000da01";
const EVENING_KEY = "00000000-0000-4000-8000-00000000e001";

function row(
  overrides: Partial<RequestShiftChangeRow> & {
    type?: "pickup" | "swap" | "calloff";
    requester?: string;
    target?: string | null;
    parent?: string | null;
    approvedAt?: string;
    approvedBy?: string | null;
    note?: string | null;
    account?: string | null;
  },
): RequestShiftChangeRow {
  const {
    type = "pickup",
    requester = AISHA,
    target = BEN,
    parent = null,
    approvedAt = "2026-12-07T22:14:00Z",
    approvedBy = DANA,
    note = null,
    account = null,
    ...rest
  } = overrides;
  return {
    shift_key: DAY_KEY,
    emp_id: BEN,
    date: "2026-12-08",
    request_role: "taken",
    request_change_id: 1,
    request_change: {
      approved_at: approvedAt,
      approved_by: approvedBy,
      shift_requests: {
        type,
        requester_emp_id: requester,
        target_emp_id: target,
        parent_request_id: parent,
        admin_note: note,
        requester: { user_id: account },
      },
    },
    ...rest,
  };
}

const everyone = { employeeId: null };

describe("selectShiftRequestResults", () => {
  it("names the shift a pickup took, not the day's other shift", () => {
    const [result, ...rest] = selectShiftRequestResults(
      [row({}), row({ emp_id: AISHA, request_role: "given", request_change_id: 2 })],
      everyone,
    );
    expect(rest).toEqual([]);
    expect(result).toEqual({
      result: {
        shiftKey: DAY_KEY,
        employeeId: BEN,
        date: "2026-12-08",
        requestType: "pickup",
        fromOpenShift: false,
        approvedAt: "2026-12-07T22:14:00Z",
      },
      otherEmployeeId: AISHA,
      approvedBy: DANA,
      approval: null,
    });
    // Ben's kept Evening Shift has no request record, so nothing names it.
    expect(result?.result.shiftKey).not.toBe(EVENING_KEY);
  });

  it("reads an open shift, and a claim on a call-off's shift, as open shifts", () => {
    const [open] = selectShiftRequestResults([row({ requester: BEN, target: null })], everyone);
    expect(open).toMatchObject({ result: { fromOpenShift: true }, otherEmployeeId: null });
    const [fromCallOff] = selectShiftRequestResults(
      [row({ requester: BEN, target: null, parent: "req-1" })],
      everyone,
    );
    expect(fromCallOff).toMatchObject({ result: { fromOpenShift: true }, otherEmployeeId: null });
  });

  it("gives both sides of a swap their partner", () => {
    const results = selectShiftRequestResults(
      [
        row({ type: "swap", requester: AISHA, target: BEN, emp_id: BEN }),
        row({
          type: "swap",
          requester: AISHA,
          target: BEN,
          emp_id: AISHA,
          shift_key: EVENING_KEY,
          request_change_id: 2,
        }),
        row({ type: "swap", emp_id: AISHA, request_role: "given", request_change_id: 3 }),
        row({
          type: "swap",
          emp_id: BEN,
          shift_key: EVENING_KEY,
          request_role: "given",
          request_change_id: 4,
        }),
      ],
      everyone,
    );
    expect(results.map((item) => [item.result.employeeId, item.otherEmployeeId])).toEqual([
      [AISHA, BEN],
      [BEN, AISHA],
    ]);
  });

  it("drops a shift that a later approval took away again", () => {
    const results = selectShiftRequestResults(
      [
        row({}),
        row({
          emp_id: BEN,
          request_role: "given",
          request_change_id: 5,
          approvedAt: "2026-12-07T23:00:00Z",
          requester: BEN,
          target: CARA,
        }),
      ],
      { employeeId: BEN },
    );
    expect(results).toEqual([]);
  });

  it("names the newest holder when the shift moved twice", () => {
    const results = selectShiftRequestResults(
      [
        row({}),
        row({
          emp_id: BEN,
          request_role: "given",
          request_change_id: 5,
          approvedAt: "2026-12-07T23:00:00Z",
          requester: BEN,
          target: CARA,
        }),
        row({
          emp_id: CARA,
          request_change_id: 6,
          approvedAt: "2026-12-07T23:00:00Z",
          requester: BEN,
          target: CARA,
        }),
      ],
      everyone,
    );
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ result: { employeeId: CARA }, otherEmployeeId: BEN });
  });

  it("names nothing for a call-off", () => {
    expect(
      selectShiftRequestResults(
        [row({ type: "calloff", request_role: "called_off", emp_id: AISHA })],
        everyone,
      ),
    ).toEqual([]);
  });

  it("keeps staff to their own shifts", () => {
    expect(selectShiftRequestResults([row({})], { employeeId: AISHA })).toEqual([]);
    expect(selectShiftRequestResults([row({})], { employeeId: BEN })).toHaveLength(1);
  });

  it("keeps hidden people hidden", () => {
    expect(
      selectShiftRequestResults([row({})], { employeeId: null, hiddenEmployeeIds: [BEN] }),
    ).toEqual([]);
    const [result] = selectShiftRequestResults([row({})], {
      employeeId: null,
      hiddenEmployeeIds: [AISHA],
    });
    expect(result?.otherEmployeeId).toBeNull();
  });

  it("reads an approval nobody else gave as automatic", () => {
    const own = row({ approvedBy: "user-aisha", account: "user-aisha" });
    const noted = row({
      approvedBy: DANA,
      note: "Auto-approved: pickups and swaps need no approval",
    });
    const nobody = row({ approvedBy: null });
    for (const change of [own, noted, nobody]) {
      const [result] = selectShiftRequestResults([change], {
        ...everyone,
        viewerUserId: "user-aisha",
      });
      expect(result?.approval).toBe("automatic");
    }
  });

  it("reads a claim approved by the person who called off as theirs, not automatic", () => {
    const [result] = selectShiftRequestResults(
      [row({ parent: "call-off", approvedBy: "user-aisha", account: "user-aisha" })],
      { ...everyone, viewerUserId: "user-aisha" },
    );
    expect(result?.approval).toBe("you");
  });

  it("reads the viewer's own approval of someone else's request as theirs", () => {
    const [result] = selectShiftRequestResults([row({ account: "user-aisha" })], {
      ...everyone,
      viewerUserId: DANA,
    });
    expect(result?.approval).toBe("you");
  });

  it("leaves another manager's approval to their name", () => {
    const [result] = selectShiftRequestResults([row({ account: "user-aisha" })], {
      ...everyone,
      viewerUserId: "user-cara",
    });
    expect(result?.approval).toBeNull();
  });

  it("reads nothing from nothing", () => {
    expect(selectShiftRequestResults([], everyone)).toEqual([]);
  });
});

function chain(result: { data: unknown; error: unknown }) {
  const calls: Array<[string, unknown[]]> = [];
  const builder: Record<string, unknown> = {};
  for (const method of ["select", "eq", "not", "gte", "lte", "in"]) {
    builder[method] = (...args: unknown[]) => {
      calls.push([method, args]);
      return builder;
    };
  }
  builder.then = (resolve: (value: unknown) => unknown) => resolve(result);
  return { builder, calls };
}

function client(tables: Record<string, { data: unknown; error: unknown }>) {
  const built: Record<string, ReturnType<typeof chain>> = {};
  const from = vi.fn((table: string) => {
    built[table] = chain(tables[table] ?? { data: [], error: null });
    return built[table].builder;
  });
  return { client: { from } as unknown as SupabaseClient, built };
}

const names = {
  employees: {
    data: [{ id: AISHA, first_name: "Aisha", last_name: "Khan" }],
    error: null,
  },
  profiles: { data: [{ id: DANA, first_name: "Dana", last_name: "Lee" }], error: null },
};

describe("fetchShiftRequestResults", () => {
  const range = { startDate: "2026-12-07", endDate: "2026-12-13" };

  it("reads the organization's request records and names the people", async () => {
    const { client: serviceClient, built } = client({
      schedule_shift_changes: { data: [row({})], error: null },
      ...names,
    });
    const results = await fetchShiftRequestResults(
      serviceClient,
      { orgId: ORG, employeeId: null, showApprover: true },
      range,
    );
    expect(results).toEqual([
      {
        shiftKey: DAY_KEY,
        employeeId: BEN,
        date: "2026-12-08",
        requestType: "pickup",
        fromOpenShift: false,
        otherEmployeeName: "Aisha Khan",
        approvedAt: "2026-12-07T22:14:00Z",
        approvedByName: "Dana Lee",
        approval: null,
      },
    ]);
    expect(built.schedule_shift_changes?.calls).toEqual(
      expect.arrayContaining([
        ["eq", ["org_id", ORG]],
        ["eq", ["item", "shift"]],
        ["gte", ["date", "2026-12-07"]],
        ["lte", ["date", "2026-12-13"]],
      ]),
    );
    expect(built.employees?.calls).toEqual(expect.arrayContaining([["eq", ["org_id", ORG]]]));
  });

  it("leaves the approver out when hidden, without looking them up", async () => {
    const { client: serviceClient, built } = client({
      schedule_shift_changes: { data: [row({})], error: null },
      ...names,
    });
    const [result] = await fetchShiftRequestResults(
      serviceClient,
      { orgId: ORG, employeeId: BEN, showApprover: false },
      range,
    );
    expect(result?.approvedByName).toBeNull();
    expect(built.profiles).toBeUndefined();
    expect(built.schedule_shift_changes?.calls).toEqual(
      expect.arrayContaining([["eq", ["emp_id", BEN]]]),
    );
  });

  it("returns nothing for days with no approvals, without reading names", async () => {
    const { client: serviceClient, built } = client({
      schedule_shift_changes: { data: [], error: null },
    });
    await expect(
      fetchShiftRequestResults(
        serviceClient,
        { orgId: ORG, employeeId: null, showApprover: true },
        range,
      ),
    ).resolves.toEqual([]);
    expect(built.employees).toBeUndefined();
  });

  it("throws a read error", async () => {
    const failure = { message: "boom" };
    const { client: serviceClient } = client({
      schedule_shift_changes: { data: null, error: failure },
    });
    await expect(
      fetchShiftRequestResults(
        serviceClient,
        { orgId: ORG, employeeId: null, showApprover: true },
        range,
      ),
    ).rejects.toBe(failure);
  });
});

describe("selectDepartedShifts", () => {
  const dayShift = { shiftId: 3, jobId: 7, start: null, end: null };

  it("keeps the shift a pickup gave away, on the giver, with what it was", () => {
    const departed = selectDepartedShifts(
      [
        row({ emp_id: AISHA, request_role: "given", from_item: dayShift }),
        row({ emp_id: BEN, request_role: "taken" }),
      ],
      { employeeId: null },
    );
    expect(departed).toEqual([
      expect.objectContaining({
        departed: expect.objectContaining({
          employeeId: AISHA,
          role: "given",
          shift: { shiftId: 3, jobId: 7, start: null, end: null },
        }),
        requestChangeId: 1,
      }),
    ]);
  });

  it("keeps a called-off shift and leaves swaps to the shift each person got", () => {
    const departed = selectDepartedShifts(
      [
        row({ emp_id: AISHA, type: "calloff", request_role: "called_off", target: null }),
        row({ emp_id: CARA, type: "swap", request_role: "given", shift_key: EVENING_KEY }),
      ],
      { employeeId: null },
    );
    expect(departed.map((item) => [item.departed.employeeId, item.departed.role])).toEqual([
      [AISHA, "called_off"],
    ]);
  });

  it("drops a shift that came back to its person later", () => {
    const departed = selectDepartedShifts(
      [
        row({ emp_id: AISHA, request_role: "given", approvedAt: "2026-12-07T10:00:00Z" }),
        row({
          emp_id: AISHA,
          request_role: "taken",
          request_change_id: 2,
          approvedAt: "2026-12-07T12:00:00Z",
        }),
      ],
      { employeeId: null },
    );
    expect(departed).toEqual([]);
  });

  it("keeps staff to their own days and hides internal accounts", () => {
    const rows = [
      row({ emp_id: AISHA, request_role: "given" }),
      row({ emp_id: DANA, request_role: "given", shift_key: EVENING_KEY }),
    ];
    expect(selectDepartedShifts(rows, { employeeId: DANA })).toHaveLength(1);
    expect(selectDepartedShifts(rows, { employeeId: null, hiddenEmployeeIds: [DANA] })).toEqual([
      expect.objectContaining({ departed: expect.objectContaining({ employeeId: AISHA }) }),
    ]);
  });
});

describe("fetchRequestDeciderNames", () => {
  it("names each decider once", async () => {
    const { client: serviceClient, built } = client(names);
    const deciders = await fetchRequestDeciderNames(serviceClient, ORG, [DANA, null, DANA], true);
    expect(deciders.get(DANA)).toBe("Dana Lee");
    expect(built.profiles?.calls).toEqual(expect.arrayContaining([["in", ["id", [DANA]]]]));
  });

  it("says you for the reader's own decisions and looks up only the others", async () => {
    const { client: serviceClient, built } = client(names);
    const deciders = await fetchRequestDeciderNames(serviceClient, ORG, [DANA, CARA], true, CARA);
    expect(deciders.get(CARA)).toBe("you");
    expect(deciders.get(DANA)).toBe("Dana Lee");
    expect(built.profiles?.calls).toEqual(expect.arrayContaining([["in", ["id", [DANA]]]]));
  });

  it("looks no one up when the reader decided every one", async () => {
    const { client: serviceClient, built } = client(names);
    const deciders = await fetchRequestDeciderNames(serviceClient, ORG, [CARA], true, CARA);
    expect(deciders.get(CARA)).toBe("you");
    expect(built.profiles).toBeUndefined();
  });

  it("looks no one up when the reader may not see who decided", async () => {
    const { client: serviceClient, built } = client(names);
    const deciders = await fetchRequestDeciderNames(serviceClient, ORG, [DANA], false);
    expect(deciders.size).toBe(0);
    expect(built.profiles).toBeUndefined();
  });
});
