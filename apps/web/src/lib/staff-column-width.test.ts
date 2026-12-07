import { describe, expect, it } from "vitest";
import { fitStaffColumnWidth } from "./staff-column-width";

const fonts = { name: "name", detail: "detail", designation: "designation" };
const box = { chrome: 60, designationGap: 8, min: 160, max: 360 };
// Each character is 7px in the name font, 6px elsewhere.
const measure = (text: string, font: string) => text.length * (font === "name" ? 7 : 6);

describe("fitStaffColumnWidth", () => {
  it("fits the widest name with its trailing designation", () => {
    const width = fitStaffColumnWidth(
      [
        { name: "Ann Lee", designation: "RN" },
        { name: "Margaret Sullivan", designation: "JLCSN" },
      ],
      fonts,
      box,
      measure,
    );
    expect(width).toBe(60 + 17 * 7 + 8 + 5 * 6);
  });

  it("lets a long detail line set the width when it is wider than the name", () => {
    const width = fitStaffColumnWidth(
      [{ name: "Ann Lee", detail: "Supervisor, Mentor, Nurse Lead" }],
      fonts,
      box,
      measure,
    );
    expect(width).toBe(60 + 30 * 6);
  });

  it("never goes below the minimum or past the maximum", () => {
    expect(fitStaffColumnWidth([{ name: "Al" }], fonts, box, measure)).toBe(160);
    expect(fitStaffColumnWidth([{ name: "x".repeat(80) }], fonts, box, measure)).toBe(360);
  });
});
