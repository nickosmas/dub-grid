import { describe, expect, it } from "vitest";
import type { PlatformTeamMember } from "@/features/gridmaster/team";
import type { GridmasterBillingOrgSummary, GridmasterOrgHealthSummary } from "@/types";
import { holdersOf, homeTasks } from "./home-tasks";

const organizations = (setupComplete: boolean) =>
  [
    {
      orgId: "o-1",
      orgName: "Calm Haven",
      status: "active",
      setup: { isComplete: setupComplete, missing: ["scheduleDefinitions"] },
    },
    {
      orgId: "o-2",
      orgName: "Gone",
      status: "archived",
      setup: { isComplete: false, missing: ["scheduleDefinitions"] },
    },
  ] as unknown as GridmasterOrgHealthSummary[];

const problem = {
  org: { orgId: "o-1" } as GridmasterBillingOrgSummary,
  title: "Calm Haven has a billing issue",
  detail: "Past due",
  urgent: true,
};

describe("the Owner's to-do list", () => {
  it("is empty when nothing needs anyone", () => {
    expect(homeTasks({ organizations: organizations(true) })).toEqual([]);
  });

  it("puts what is urgent first and names whose job each one is", () => {
    const tasks = homeTasks({
      organizations: organizations(false),
      overRetention: 1,
      billing: [problem],
      down: ["Redis"],
    });
    expect(tasks.map((task) => [task.title, task.role, task.urgent])).toEqual([
      ["Redis is not responding", "engineering", true],
      ["Calm Haven has a billing issue", "billing", true],
      ["Calm Haven is not fully set up", "operations", false],
      ["1 organization keeps data past the limit", "security", false],
    ]);
  });

  it("gives a job only to someone active who has its role", () => {
    const team = [
      { id: "a", access: ["billing"], deactivatedAt: "2026-12-01" },
      { id: "b", access: ["billing"], deactivatedAt: null },
      { id: "c", access: ["owner"], deactivatedAt: null },
    ] as unknown as PlatformTeamMember[];
    expect(holdersOf("billing", team).map((member) => member.id)).toEqual(["b"]);
    expect(holdersOf("support", team)).toEqual([]);
  });

  it("names the data request due first, urgent within a week", () => {
    const [task] = homeTasks({
      dataRequests: [{ dueOn: "2026-12-31" }, { dueOn: "2026-12-29" }],
      today: "2026-12-28",
    });
    expect(task).toMatchObject({
      title: "2 data requests to answer",
      detail: "The first: due in 1 day.",
      urgent: true,
    });
    expect(
      homeTasks({ dataRequests: [{ dueOn: "2026-12-26" }], today: "2026-12-28" })[0]?.detail,
    ).toBe("2 days late.");
    expect(
      homeTasks({ dataRequests: [{ dueOn: "2027-01-20" }], today: "2026-12-28" })[0]?.urgent,
    ).toBe(false);
  });
});
