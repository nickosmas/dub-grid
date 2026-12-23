import { describe, expect, it } from "vitest";

import { presenceOverflowHint } from "./presenceOverflowHint";

describe("presenceOverflowHint", () => {
  it("names one or a few people", () => {
    expect(presenceOverflowHint(["Ana Ruiz"])).toBe("Also online: Ana Ruiz");
    expect(presenceOverflowHint(["Ana Ruiz", "Bo Lee"])).toBe("Also online: Ana Ruiz and Bo Lee");
    expect(presenceOverflowHint(["Ana", "Bo", "Cy"])).toBe("Also online: Ana, Bo and Cy");
  });

  it("names three and counts the rest", () => {
    expect(presenceOverflowHint(["Ana", "Bo", "Cy", "Di", "Ed"])).toBe(
      "Also online: Ana, Bo, Cy and 2 more",
    );
  });

  it("is empty with nobody", () => {
    expect(presenceOverflowHint([])).toBe("");
  });
});
