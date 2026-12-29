import { describe, expect, it } from "vitest";
import { buildCsv, csvField, unguardCsvField } from "./csv";

describe("csvField", () => {
  it("keeps a spreadsheet from running a cell as a formula", () => {
    expect(csvField("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvField("@sum(1), x")).toBe(`"'@sum(1), x"`);
    expect(csvField("a, b")).toBe('"a, b"');
    expect(csvField(null)).toBe("");
  });

  it("leaves numbers and the empty cell's dash alone", () => {
    expect([csvField(-5), csvField("-1,250.5"), csvField("-12%"), csvField("-")]).toEqual([
      "-5",
      '"-1,250.5"',
      "-12%",
      "-",
    ]);
  });

  it("gives back exactly what was written once unguarded", () => {
    for (const text of ["=SUM(A1)", "+1 555 0100", "'=typed", "''-x", "-5", "'quoted'", "plain"]) {
      expect(unguardCsvField(csvField(text))).toBe(text);
    }
  });
});

describe("buildCsv", () => {
  it("marks the file as UTF-8 and ends lines the way Excel does", () => {
    expect(buildCsv(["Name"], [["José"], ["=1+1"]])).toBe("\uFEFFName\r\nJosé\r\n'=1+1");
  });
});
