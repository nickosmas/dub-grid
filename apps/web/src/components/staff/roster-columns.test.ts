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

const CODES = { certification: ["RN", "LPN", ""], roles: ["DON, SUPV", ""] };
const NAMES = {
  certification: ["Journal Listed Christian Science Nurse", "Staff"],
  roles: ["Director of Christian Science Nursing", "Mentor, Supervisor"],
};
/** The table in a 1440px window, beside the People menu. */
const LAPTOP_TABLE = 1149;

describe("getRosterLayout", () => {
  it("gives every column the same share of the room left over", () => {
    const { width } = getRosterLayout(EVERYTHING, CODES);
    const gaps = EVERYTHING.filter((column) => column !== "areas").map((column) =>
      width(column)?.replace(/^calc\(\d+px \+ /, ""),
    );
    expect(new Set(gaps).size).toBe(1);
    expect(width("areas")).toBeUndefined();
  });

  it("fits a 1280px window when certifications and roles are short", () => {
    expect(getRosterLayout(EVERYTHING, CODES).minWidth).toBeLessThanOrEqual(1010);
  });

  it("shows a long certification whole in a 1440px window, without scrolling sideways", () => {
    const { width, minWidth } = getRosterLayout(EVERYTHING, NAMES);
    expect(width("certification")).toMatch(/^calc\(240px \+ /);
    expect(minWidth).toBeLessThanOrEqual(LAPTOP_TABLE);
  });

  it("grows a tight roles column to its names before the gaps or areas", () => {
    const { width, minWidth } = getRosterLayout(EVERYTHING, NAMES);
    expect(width("roles")).toContain(`clamp(0px, 100cqi - ${minWidth}px, 140px)`);
  });

  it("is no wider than the names staff hold", () => {
    const { width } = getRosterLayout(EVERYTHING, {
      certification: ["Registered Nurse"],
      roles: ["Supervisor"],
    });
    expect(width("certification")).toMatch(/^calc\(101px \+ /);
    expect(width("roles")).toMatch(/^calc\(86px \+ /);
  });
});
