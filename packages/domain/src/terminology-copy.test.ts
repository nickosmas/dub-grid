import { describe, expect, it } from "vitest";
import {
  capitalizeFirst,
  pluralLabelNoun,
  singularLabel,
  singularLabelNoun,
} from "./terminology-copy";

describe("organization label copy", () => {
  it("puts a plural display label into a sentence", () => {
    expect(singularLabelNoun("Wings")).toBe("wing");
    expect(singularLabelNoun(" Focus Areas ")).toBe("focus area");
    expect(pluralLabelNoun("Focus Areas")).toBe("focus areas");
  });

  it("starts a heading with a capital", () => {
    expect(capitalizeFirst(singularLabelNoun("Focus Areas"))).toBe("Focus area");
  });

  it.each([
    ["Certifications", "Certification"],
    ["Roles", "Role"],
    ["Specialties", "Specialty"],
    ["Care Specialties", "Care Specialty"],
    ["Ties", "Tie"],
    ["Classes", "Class"],
    ["Job Classes", "Job Class"],
    ["Statuses", "Status"],
    ["Branches", "Branch"],
    ["Washes", "Wash"],
    ["Boxes", "Box"],
    ["Houses", "House"],
    ["Nurses", "Nurse"],
    ["Licenses", "License"],
    ["Class", "Class"],
    ["Status", "Status"],
    ["Basis", "Basis"],
    ["Series", "Series"],
    ["Staff", "Staff"],
    ["RNs", "RN"],
  ])("makes one of %s read %s", (label, expected) => {
    expect(singularLabel(label)).toBe(expected);
    expect(singularLabelNoun(label)).toBe(expected.toLowerCase());
  });
});
