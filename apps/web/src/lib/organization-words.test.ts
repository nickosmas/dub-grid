import { describe, expect, it } from "vitest";
import { certificationHolderWords, withArticle } from "./organization-words";

describe("withArticle", () => {
  it("goes by how the word sounds", () => {
    expect(["wing", "area", "unit", "role"].map(withArticle)).toEqual([
      "a wing",
      "an area",
      "a unit",
      "a role",
    ]);
  });
});

describe("certificationHolderWords", () => {
  it("says certified for an organization that has certifications", () => {
    const words = certificationHolderWords("Certifications");
    expect(words.any).toBe("Certified staff");
    expect(words.none).toBe("Not certified");
    expect(words.countPhrase(40)).toBe("of 40 are certified");
    expect(words.countPhrase(1)).toBe("of 1 is certified");
  });

  it("uses the organization's own word for anything else", () => {
    const words = certificationHolderWords("Licenses");
    expect(words.any).toBe("Staff with a license");
    expect(words.none).toBe("No license");
    expect(words.countPhrase(40)).toBe("of 40 have a license");
    expect(words.countPhrase(1)).toBe("of 1 has a license");
  });
});
