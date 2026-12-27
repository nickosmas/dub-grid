import { describe, expect, it } from "vitest";
import type { PlatformTeamMember } from "@/features/gridmaster/team";
import type { GridmasterBillingOrgSummary, GridmasterOverview } from "@/types";
import { holdersOf, homeTasks } from "./home-tasks";

const overview = (setupComplete: boolean, retention = 0) =>
  ({
    orgRisk: {
      riskiestOrganizations: [
        {
          orgId: "o-1",
          orgName: "Calm Haven",
          status: "active",
          setup: { isComplete: setupComplete, missing: ["shift_codes"] },
        },
        {
          orgId: "o-2",
          orgName: "Gone",
          status: "archived",
          setup: { isComplete: false, missing: ["shift_codes"] },
        },
      ],
    },
    complianceAlerts: { dataRetentionRiskCount: retention },
  }) as unknown as GridmasterOverview;

const problem = {
  org: { orgId: "o-1" } as GridmasterBillingOrgSummary,
  title: "Calm Haven has a billing issue",
  detail: "Past due",
  urgent: true,
};

describe("the Owner's to-do list", () => {
  it("is empty when nothing needs anyone", () => {
    expect(homeTasks({ overview: overview(true), billing: [], down: [] })).toEqual([]);
  });

  it("puts what is urgent first and names whose job each one is", () => {
    const tasks = homeTasks({
      overview: overview(false, 1),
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
});
