import { describe, expect, it } from "vitest";
import { panelChipHint } from "./panelChipHint";

describe("panelChipHint", () => {
  it("says what a changed shift was", () => {
    expect(
      panelChipHint({
        tag: { word: "Changed", source: "publish" },
        detail: "Was Day Shift, 7:00 AM - 3:00 PM.",
      }),
    ).toBe("Was Day Shift, 7:00 AM - 3:00 PM.");
  });

  it("says a draft chip isn't published yet", () => {
    expect(panelChipHint({ tag: { word: "New", source: "draft" }, detail: "New" })).toBe(
      "New, not published yet",
    );
  });

  it("adds nothing to a published chip that already says it all", () => {
    expect(panelChipHint({ tag: { word: "Removed", source: "publish" }, detail: "Removed" })).toBe(
      null,
    );
  });
});
