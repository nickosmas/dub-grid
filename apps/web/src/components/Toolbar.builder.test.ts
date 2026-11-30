import { describe, expect, it } from "vitest";
import { builderButtonLabel, builderButtonName } from "./Toolbar";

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
