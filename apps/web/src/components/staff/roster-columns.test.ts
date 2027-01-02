import { describe, expect, it } from "vitest";
import { getRosterLayout, type RosterColumn } from "./roster-columns";

const EVERYTHING: RosterColumn[] = [
  "select",
  "id",
  "name",
  "employment",
  "areas",
  "certification",
  "roles",
  "access",
  "joined",
];

describe("getRosterLayout", () => {
  it("gives every column the same share of the room left over", () => {
    const { width } = getRosterLayout(EVERYTHING, { usesCodes: true });
    const gaps = EVERYTHING.filter((column) => column !== "areas").map((column) =>
      width(column)?.replace(/^calc\(\d+px \+ /, ""),
    );
    expect(new Set(gaps).size).toBe(1);
    expect(width("areas")).toBeUndefined();
  });

  it("fits a 1280px window, where the People menu leaves 990px", () => {
    expect(getRosterLayout(EVERYTHING, { usesCodes: true }).minWidth).toBeLessThanOrEqual(1010);
  });

  it("asks for more room when certifications and roles are spelled out", () => {
    const codes = getRosterLayout(EVERYTHING, { usesCodes: true }).minWidth;
    expect(getRosterLayout(EVERYTHING, { usesCodes: false }).minWidth).toBeGreaterThan(codes);
  });

  it("gives spelled-out names the spare room before the gaps", () => {
    const { width } = getRosterLayout(EVERYTHING, { usesCodes: false });
    expect(width("certification")).toContain("88px)");
    expect(width("roles")).toContain("88px)");
    expect(width("name")).not.toContain("88px)");
  });
});
