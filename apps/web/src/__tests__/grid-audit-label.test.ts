import { describe, expect, it } from "vitest";
import { resolveGridAuditLabel } from "@/app/(app)/schedule/_lib/grid-audit-label";
import type { ShiftMap } from "@/types";

function makeShiftMap(overrides: Partial<ShiftMap[string]>, key = "emp-1_2024-01-15"): ShiftMap {
  return {
    [key]: {
      label: "D",
      assignmentIds: [1],
      isDraft: true,
      draftKind: "modified",
      publishedAssignmentDefinitionIds: [1],
      publishedLabel: "D",
      ...overrides,
    },
  };
}

describe("resolveGridAuditLabel", () => {
  it("names nobody on the viewer's own draft", () => {
    expect(
      resolveGridAuditLabel({
        cellKey: "emp-1_2024-01-15",
        shifts: makeShiftMap({
          createdBy: "user-2",
          updatedBy: "user-1",
        }),
        auditNames: new Map([["user-1", "Alex Admin"]]),
        currentUserId: "user-1",
      }),
    ).toBeNull();
  });

  it("names whoever last edited someone else's draft", () => {
    expect(
      resolveGridAuditLabel({
        cellKey: "emp-1_2024-01-15",
        shifts: makeShiftMap({
          createdBy: "user-1",
          updatedBy: "user-2",
        }),
        auditNames: new Map([
          ["user-1", "Alex Admin"],
          ["user-2", "Riley RN"],
        ]),
        currentUserId: "user-1",
      }),
    ).toBe("R. RN");
  });

  it("falls back to the creator when nobody edited it since", () => {
    expect(
      resolveGridAuditLabel({
        cellKey: "emp-1_2024-01-15",
        shifts: makeShiftMap({ createdBy: "user-3" }),
        auditNames: new Map([["user-3", "Morgan Example"]]),
        currentUserId: "user-1",
      }),
    ).toBe("M. Example");
  });

  it("names nobody for a cell with no row", () => {
    expect(
      resolveGridAuditLabel({
        cellKey: "emp-1_2024-01-15",
        shifts: {},
        auditNames: new Map([["user-2", "Jordan Example"]]),
        currentUserId: "user-1",
      }),
    ).toBeNull();
  });
});
