import { describe, expect, it } from "vitest";
import {
  findAccessProblems,
  findArchivedStillBilled,
  findStripeProblems,
  type ProblemEmployee,
  type ProblemMember,
  type ProblemOrganization,
} from "./problems";

const org = { id: "o-1", name: "Harbor House", trial_started_at: "2026-01-01" };
const member = (user_id: string, org_role = "user"): ProblemMember => ({
  org_id: org.id,
  user_id,
  org_role,
});
const staff = (user_id: string, more: Partial<ProblemEmployee> = {}): ProblemEmployee => ({
  org_id: org.id,
  user_id,
  first_name: user_id,
  last_name: null,
  status: "active",
  archived_at: null,
  suspended_at: null,
  ...more,
});
const find = (
  members: ProblemMember[],
  employees: ProblemEmployee[],
  blocked: string[] = [],
  organizations: ProblemOrganization[] = [org],
) =>
  findAccessProblems({
    organizations,
    members,
    employees,
    blockedUserIds: new Set(blocked),
  }).map(({ kind, people }) => [kind, ...people.map(({ name }) => name)]);

const boss = member("boss", "super_admin");

describe("who can sign in, against who should", () => {
  it("finds nothing where records agree", () => {
    expect(find([boss, member("ana")], [staff("boss"), staff("ana")])).toEqual([]);
  });

  it("finds an organization whose only Super Admin is gone, blocked or suspended", () => {
    const none = [["no_super_admin"]];
    expect(find([member("ana", "admin")], [])).toEqual(none);
    expect(find([boss], [], ["boss"])).toEqual(none);
    expect(find([boss], [staff("boss", { suspended_at: "2026-12-01" })])).toEqual(none);
  });

  it("leaves an organization that is still being set up alone", () => {
    const unstarted = [{ ...org, trial_started_at: null }];
    expect(find([], [], [], unstarted)).toEqual([]);
    // Older organizations have no start date, but people in them.
    expect(find([member("ana")], [], [], unstarted)).toEqual([["no_super_admin"]]);
  });

  it("finds someone who left but can still sign in, unless they came back", () => {
    const left = staff("ana", { status: "removed", archived_at: "2026-12-01" });
    expect(find([boss, member("ana")], [left])).toEqual([["archived_can_sign_in", "ana"]]);
    expect(find([boss, member("ana")], [left, staff("ana")])).toEqual([]);
    expect(find([boss, member("ana")], [left], ["ana"])).toEqual([]);
    expect(find([boss], [left])).toEqual([]);
  });

  it("finds active staff whose access is gone, but not someone suspended or away", () => {
    expect(find([boss], [staff("ana")])).toEqual([["active_cannot_sign_in", "ana"]]);
    expect(find([boss, member("ana")], [staff("ana")], ["ana"])).toEqual([
      ["active_cannot_sign_in", "ana"],
    ]);
    expect(find([boss], [staff("ana", { suspended_at: "2026-12-01" })])).toEqual([]);
    expect(find([boss], [staff("ana", { status: "inactive" })])).toEqual([]);
  });
});

describe("what is recorded, against Stripe", () => {
  const row = { org_id: org.id, stripe_subscription_id: "sub_1", quantity: 5 };
  const live = { id: "sub_1", orgId: org.id, seats: 5 };

  it("agrees, or says exactly what differs", () => {
    expect(findStripeProblems([org], [row], [live])).toEqual([]);
    expect(findStripeProblems([org], [row], [{ ...live, seats: 7 }])).toMatchObject([
      { kind: "stripe_differs", seats: { recorded: 5, stripe: 7 } },
    ]);
    expect(findStripeProblems([org], [row], [])).toMatchObject([{ kind: "stripe_ended" }]);
  });

  it("finds a subscription nobody recorded, a second one included", () => {
    expect(findStripeProblems([org], [], [live])).toMatchObject([{ kind: "stripe_unknown" }]);
    expect(findStripeProblems([org], [row], [live, { ...live, id: "sub_2" }])).toMatchObject([
      { kind: "stripe_unknown" },
    ]);
  });

  it("finds an archived organization Stripe still charges, however it is known", () => {
    expect(findArchivedStillBilled([org], [row], [{ ...live, orgId: null }])).toMatchObject([
      { kind: "archived_still_billed", orgId: org.id },
    ]);
    expect(findArchivedStillBilled([org], [], [live])).toHaveLength(1);
    expect(findArchivedStillBilled([org], [row], [])).toEqual([]);
    expect(findArchivedStillBilled([], [row], [live])).toEqual([]);
  });
});
