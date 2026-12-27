// @vitest-environment node

import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { activityRow } from "./archive-export";

const row = {
  created_at: "2026-12-27T08:00:00Z",
  actor_email: "someone@example.test",
  action: "role.changed",
  resource_type: "user",
  resource_id: "member-1",
  details: { from: "user", to: "admin", reason: "typed for the team" },
};

describe("a line of the organization's activity download", () => {
  it("never names who on the DubGrid team acted, or why", () => {
    const line = activityRow({ ...row, by_dubgrid: true });
    expect(line[1]).toBe("DubGrid");
    expect(line[5]).toBe('{"from":"user","to":"admin"}');
    expect(line.join()).not.toContain("someone@example.test");
  });

  it("leaves the organization's own entries as they were recorded", () => {
    const line = activityRow({ ...row, by_dubgrid: false });
    expect(line[1]).toBe("someone@example.test");
    expect(line[5]).toContain("typed for the team");
  });

  it("copes with a team entry that has no details", () => {
    expect(activityRow({ ...row, details: null, by_dubgrid: true })[5]).toBe("");
  });
});
