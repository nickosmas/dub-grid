import type { MobileShiftRequest } from "@dubgrid/contracts";
import { describe, expect, it, vi } from "vitest";
import { formatRequestRowDay } from "../lib/request-shift-label";
import { describeRequestRowState } from "./RequestRow";

vi.mock("@expo/vector-icons/Ionicons", () => ({ default: () => null }));

const request = (overrides: Partial<MobileShiftRequest>) =>
  ({
    id: "r",
    type: "swap",
    status: "open",
    requesterEmpId: "emp-asker",
    requesterName: "Jane Morgan",
    targetEmpId: "emp-target",
    targetName: "Owen Lee",
    ...overrides,
  }) as MobileShiftRequest;
const label = (overrides: Partial<MobileShiftRequest>, needsYou = false) =>
  describeRequestRowState(request(overrides), { needsYou, employeeId: "emp-me" }).label;

describe("describeRequestRowState", () => {
  it("says when the viewer is who it waits on", () => {
    expect(label({ status: "pending_approval" }, true)).toBe("Needs you");
  });

  it("names who else it waits on", () => {
    expect(label({ status: "open" })).toBe("Waiting for Owen to respond");
    expect(label({ status: "pending_approval" })).toMatch(/^Waiting/);
  });

  it("reads a teammate's shift nobody has taken as open", () => {
    const offered = { type: "pickup", targetEmpId: null, targetName: null } as const;
    expect(label(offered)).toBe("Open");
    expect(label({ ...offered, requesterEmpId: "emp-me" })).not.toBe("Open");
  });

  it("gives only the outcome once decided, even if it once needed the viewer", () => {
    const state = (status: MobileShiftRequest["status"]) =>
      describeRequestRowState(request({ status }), { needsYou: true, employeeId: "emp-me" });
    expect(state("approved")).toEqual({ label: "Approved", tone: "success" });
    expect(state("rejected")).toEqual({ label: "Rejected", tone: "muted" });
    expect(state("expired")).toEqual({ label: "Expired", tone: "muted" });
  });
});

describe("formatRequestRowDay", () => {
  it("adds the year only when it isn't this one", () => {
    const now = new Date("2026-12-21T18:00:00.000Z");
    expect(formatRequestRowDay("2026-12-30", now, "America/Los_Angeles")).not.toContain("2026");
    expect(formatRequestRowDay("2027-01-01", now, "America/Los_Angeles")).toMatch(/, 2027$/);
  });
});
