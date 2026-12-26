import type { MobileOpenShift, MobileShiftRequest } from "@dubgrid/contracts";
import { describe, expect, it } from "vitest";
import { buildSeeAllView, offersFilters, countActiveFilters, toSeeAllRow } from "./see-all";

const TODAY = "2026-12-09";
const AREAS = new Map([
  [1, "West Wing"],
  [2, "East Wing"],
]);

function request(
  id: string,
  overrides: Partial<MobileShiftRequest> & { area?: number; targetArea?: number } = {},
): MobileShiftRequest {
  const { area = 1, targetArea, ...rest } = overrides;
  return {
    id,
    type: "calloff",
    status: "pending_approval",
    requesterEmpId: "emp-a",
    requesterName: "Aisha Khan",
    requesterShiftDate: "2026-12-09",
    requesterPresentation: { focusAreaId: area },
    targetEmpId: null,
    targetName: null,
    targetShiftDate: null,
    targetPresentation: targetArea == null ? null : { focusAreaId: targetArea },
    createdAt: `2026-12-01T00:00:0${id.length}Z`,
    ...rest,
  } as MobileShiftRequest;
}

const openShift = (id: string, date: string, focusAreaId: number) =>
  ({ id, date, focusAreaId }) as MobileOpenShift;

describe("toSeeAllRow", () => {
  it("reads an open shift as a pickup on its day with nobody named", () => {
    const row = toSeeAllRow({ kind: "open_shift", openShift: openShift("o1", "2026-12-10", 2) });
    expect(row).toMatchObject({
      type: "pickup",
      requesterShiftDate: "2026-12-10",
      requesterEmpId: "",
      targetEmpId: null,
      focusAreaIds: [2],
    });
  });

  it("takes both sides' focus areas from a swap", () => {
    const row = toSeeAllRow({
      kind: "request",
      request: request("s1", { type: "swap", area: 1, targetArea: 2 }),
    });
    expect(row.focusAreaIds).toEqual([1, 2]);
  });
});

describe("buildSeeAllView", () => {
  const rows = [
    request("a", { requesterShiftDate: "2026-12-09" }),
    request("bb", {
      type: "swap",
      requesterEmpId: "emp-b",
      requesterName: "Ben Ito",
      targetEmpId: "emp-a",
      targetName: "Aisha Khan",
      targetShiftDate: "2026-12-11",
      requesterShiftDate: "2026-12-10",
      area: 2,
    }),
    request("ccc", { requesterShiftDate: "2026-12-10", requesterName: "Aisha Khan" }),
  ].map((r) => toSeeAllRow({ kind: "request", request: r }));

  it("pages the matches and counts each section across all of them", () => {
    const view = buildSeeAllView(rows, {}, 2, AREAS, TODAY);
    expect(view.matches).toHaveLength(3);
    expect(view.shown).toBe(2);
    expect(view.periods.map((period) => [period.title, period.items.length, period.count])).toEqual(
      [
        ["Today, Dec 9", 1, 1],
        ["Tomorrow, Dec 10", 1, 2],
      ],
    );
  });

  it("offers filters only when one would split the list, or is on", () => {
    const alone = toSeeAllRow({ kind: "open_shift", openShift: openShift("o1", TODAY, 1) });
    expect(offersFilters(rows, {}, AREAS)).toBe(true);
    expect(offersFilters([], {}, AREAS)).toBe(false);
    expect(offersFilters([alone], {}, AREAS)).toBe(false);
    expect(offersFilters([alone], { types: ["pickup"] }, AREAS)).toBe(true);
  });

  it("counts each filter's choices against the other filters", () => {
    const view = buildSeeAllView(rows, { focusAreaIds: [2] }, 25, AREAS, TODAY);
    expect(view.matches.map((row) => row.id)).toEqual(["bb"]);
    // Type and staff counts follow the focus area filter.
    expect(view.types).toEqual([{ key: "swap", label: "Swaps", count: 1 }]);
    expect(view.people.map((p) => [p.label, p.count])).toEqual([
      ["Aisha Khan", 1],
      ["Ben Ito", 1],
    ]);
    expect(view.people.map((p) => p.avatarColor)).toEqual([null, null]);
    // The focus area choices ignore their own filter, so another can be added.
    expect(view.focusAreas.map((a) => [a.label, a.count])).toEqual([
      ["East Wing", 1],
      ["West Wing", 2],
    ]);
  });

  it("keeps a ticked choice even when nothing matches it", () => {
    const view = buildSeeAllView(rows, { types: ["pickup"] }, 25, AREAS, TODAY);
    expect(view.matches).toEqual([]);
    expect(view.types).toContainEqual({ key: "pickup", label: "Pickups", count: 0 });
  });

  it("carries every name a request shows, for the search", () => {
    const row = toSeeAllRow(
      {
        kind: "request",
        request: request("s", {
          type: "swap",
          absenceTypeId: 4,
          requesterPresentation: {
            focusAreaName: "West Wing",
            segments: [{ shiftName: "Day Shift", jobName: "Charge Nurse" }],
          } as MobileShiftRequest["requesterPresentation"],
          targetPresentation: {
            segments: [{ shiftName: "Night Shift" }],
          } as MobileShiftRequest["targetPresentation"],
        }),
      },
      () => "Sick",
    );
    expect(row.names).toEqual(["West Wing", "Day Shift", "Charge Nurse", "Night Shift", "Sick"]);
  });
});

describe("countActiveFilters", () => {
  it("counts filters with a choice", () => {
    expect(countActiveFilters({ types: ["swap"], people: [] })).toBe(1);
    expect(countActiveFilters({ types: ["swap"], focusAreaIds: [1], people: ["e"] })).toBe(3);
  });
});
