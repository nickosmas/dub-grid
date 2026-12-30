import { describe, expect, it } from "vitest";
import { sectionAt } from "./useCurrentSection";

const headings = [
  { id: "first", top: 200 },
  { id: "second", top: 1000 },
  { id: "third", top: 2000 },
  { id: "fourth", top: 2700 },
  { id: "last", top: 2900 },
];
const at = (scrolled: number) => sectionAt(headings, { scrolled, height: 800, whole: 3000 });

describe("sectionAt", () => {
  it("starts on the first section, before its heading is reached", () => {
    expect(at(0)).toBe("first");
  });

  it("moves on when a heading nears the top", () => {
    expect(at(880)).toBe("first");
    expect(at(920)).toBe("second");
  });

  it("gives sections too close to the end their turn", () => {
    const seen = Array.from({ length: 2201 }, (_, scrolled) => at(scrolled));
    expect([...new Set(seen)]).toEqual(headings.map(({ id }) => id));
    expect(at(2200)).toBe("last");
  });

  it("keeps the first section on a page that doesn't scroll", () => {
    expect(sectionAt(headings.slice(0, 1), { scrolled: 0, height: 800, whole: 600 })).toBe("first");
  });

  it("has nothing to mark without sections", () => {
    expect(sectionAt([], { scrolled: 0, height: 800, whole: 3000 })).toBeNull();
  });
});
