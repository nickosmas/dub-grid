import { describe, expect, it } from "vitest";
import {
  builderButtonHint,
  builderButtonLabel,
  builderButtonName,
  toolsDisabledReasons,
} from "./Toolbar";

describe("the Schedule Builder button while a build works with the panel closed", () => {
  it("names the builder alone when nothing is under way", () => {
    expect(builderButtonLabel(null)).toBe("Schedule Builder");
    expect(builderButtonName(null)).toBe("Schedule Builder");
  });

  it("shows how far a build has got, once it has a count", () => {
    expect(builderButtonLabel({ percent: null })).toBe("Auto-build");
    expect(builderButtonLabel({ percent: 33.6 })).toBe("Auto-build 34%");
    expect(builderButtonName({ percent: 33.6 })).toBe("Schedule Builder, Auto-build 34% done");
    expect(builderButtonName({ percent: null })).toBe("Schedule Builder, Auto-build working");
  });

  it("says a finished build waits to be reviewed", () => {
    expect(builderButtonLabel("ready")).toBe("Schedule Builder");
    expect(builderButtonName("ready")).toBe("Schedule Builder, Auto-build ready to review");
  });
});

describe("the Schedule Builder button's hint", () => {
  it("says what the builder does until a build is under way", () => {
    expect(builderButtonHint(null)).toBe(
      "Auto-build the draft and check staffing against coverage requirements",
    );
  });

  it("names the ready dot and a working build", () => {
    expect(builderButtonHint("ready")).toBe("Auto-build is ready to review");
    expect(builderButtonHint({ percent: 40 })).toBe("Auto-build is working on the draft");
  });
});

describe("why a schedule tool is disabled", () => {
  const open = {
    hasGridRows: true,
    hasScheduleEntries: true,
    hasBulkDeleteEntries: true,
    periodPassed: false,
    isBulkDeleteMode: false,
  };

  it("gives no reason when every tool can be used", () => {
    expect(toolsDisabledReasons(open)).toEqual({
      print: null,
      exportCsv: null,
      bulkDelete: null,
      fill: null,
    });
  });

  it("says a switched-off tool is unavailable, whatever the period holds", () => {
    const reasons = toolsDisabledReasons({ ...open, printingOff: true, csvExportOff: true });
    expect(reasons.print).toBe(
      "Printing is unavailable right now. We're working to bring it back.",
    );
    expect(reasons.exportCsv).toBe(
      "Exports are unavailable right now. We're working to bring them back.",
    );
    expect(reasons.fill).toBeNull();
  });

  it("says nothing is scheduled to print or export on an empty period", () => {
    const reasons = toolsDisabledReasons({
      ...open,
      hasScheduleEntries: false,
      hasBulkDeleteEntries: false,
    });
    expect(reasons.print).toBe("Nothing scheduled to print");
    expect(reasons.exportCsv).toBe("Nothing scheduled to export");
    expect(reasons.bulkDelete).toBe("Nothing to remove in this period");
    expect(reasons.fill).toBeNull();
  });

  it("says nobody is shown before anything else when a filter leaves no rows", () => {
    const reasons = toolsDisabledReasons({
      ...open,
      hasGridRows: false,
      hasScheduleEntries: false,
    });
    expect(reasons.print).toBe("Nobody is shown for this period");
    expect(reasons.fill).toBe("Nobody is shown for this period");
  });

  it("prints a month, which has no grid rows, and never a period hidden from staff", () => {
    const month = { ...open, hasGridRows: false, hasScheduleEntries: false };
    expect(toolsDisabledReasons({ ...month, hasPrintableSchedule: true }).print).toBeNull();
    expect(toolsDisabledReasons({ ...month, hasPrintableSchedule: false }).print).toBe(
      "Nothing scheduled to print",
    );
    expect(toolsDisabledReasons({ ...open, hasPrintableSchedule: false }).print).toBe(
      "Nothing scheduled to print",
    );
  });

  it("says a passed period can't be filled or cleared, but still prints", () => {
    const reasons = toolsDisabledReasons({ ...open, periodPassed: true });
    expect(reasons.fill).toBe("This period has passed");
    expect(reasons.bulkDelete).toBe("This period has passed");
    expect(reasons.print).toBeNull();
  });

  it("always lets bulk delete mode be left", () => {
    const reasons = toolsDisabledReasons({
      ...open,
      periodPassed: true,
      hasBulkDeleteEntries: false,
      isBulkDeleteMode: true,
    });
    expect(reasons.bulkDelete).toBeNull();
  });
});
