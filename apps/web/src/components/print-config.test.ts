import { describe, expect, it } from "vitest";
import { startingPrintConfig, type PrintConfig } from "./print-config";

const view = {
  focusAreas: [{ name: "North" }, { name: "South" }],
  viewSpan: 2,
  viewStart: new Date(2026, 9, 18),
} as const;

const last: PrintConfig = {
  fontSize: 9,
  selectedFocusAreas: ["South"],
  spanWeeks: 2,
  starts: ["2026-10-18"],
  paper: "legal",
  color: "mono",
};

describe("startingPrintConfig", () => {
  it("starts from every area and the period on screen", () => {
    expect(startingPrintConfig(view)).toMatchObject({
      selectedFocusAreas: ["North", "South"],
      spanWeeks: 2,
      starts: ["2026-10-18"],
      paper: "letter",
      color: "color",
    });
  });

  it("keeps the last choices", () => {
    expect(startingPrintConfig({ ...view, last })).toEqual(last);
  });

  it("prints every area once the ones chosen last are gone", () => {
    const renamed = { ...last, selectedFocusAreas: ["East"] };
    expect(startingPrintConfig({ ...view, last: renamed }).selectedFocusAreas).toEqual([
      "North",
      "South",
    ]);
  });

  it("prints the period on screen once the last dates are out of view", () => {
    const config = startingPrintConfig({ ...view, viewStart: new Date(2026, 10, 1), last });
    expect(config.starts).toEqual(["2026-11-01"]);
    expect(config.paper).toBe("legal");
  });

  it("prints one week where shifts are spelled out", () => {
    expect(startingPrintConfig({ ...view, last, shiftDisplayMode: "name" }).spanWeeks).toBe(1);
  });
});
