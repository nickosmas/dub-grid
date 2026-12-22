import { describe, expect, it } from "vitest";
import { requestTypeGlyph } from "./request-glyph";

describe("request glyphs", () => {
  it("gives each kind of request its own symbol", () => {
    expect(requestTypeGlyph("pickup")).toBe("arrow_in");
    expect(requestTypeGlyph("swap")).toBe("arrows");
    expect(requestTypeGlyph("calloff")).toBe("arrow_down");
  });
});
