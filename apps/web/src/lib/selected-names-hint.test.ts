import { describe, expect, it } from "vitest";
import { selectedNamesHint } from "./selected-names-hint";

describe("selectedNamesHint", () => {
  it("says nothing for no names or one name", () => {
    expect(selectedNamesHint([])).toBeNull();
    expect(selectedNamesHint(["Ana"])).toBeNull();
  });

  it("lists up to three names in full", () => {
    expect(selectedNamesHint(["Ana", "Ben"])).toBe("Ana and Ben");
    expect(selectedNamesHint(["Ana", "Ben", "Cal"])).toBe("Ana, Ben and Cal");
  });

  it("names the first three and counts the rest", () => {
    expect(selectedNamesHint(["Ana", "Ben", "Cal", "Dee", "Eve"])).toBe("Ana, Ben, Cal and 2 more");
  });

  it("drops blanks and repeats", () => {
    expect(selectedNamesHint(["Ana", "", "Ana", "Ben"])).toBe("Ana and Ben");
  });
});
