import { describe, expect, it } from "vitest";
import { PRINT_FONT_SIZES, printType } from "./print-font-sizes";

describe("print font sizes", () => {
  it("steps up clearly from Small to Large", () => {
    const values = PRINT_FONT_SIZES.map((size) => size.value);
    expect(values).toEqual([...values].sort((a, b) => a - b));
    expect(values[2] / values[0]).toBeGreaterThanOrEqual(1.5);
  });

  it("holds small type at six points", () => {
    expect(printType(0.7)).toBe("max(0.7em, 9.4px)");
    expect(printType("calc(1.05em * 0.75)")).toBe("max(calc(1.05em * 0.75), 9.4px)");
  });
});
