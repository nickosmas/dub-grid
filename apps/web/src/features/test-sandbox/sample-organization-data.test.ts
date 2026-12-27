import { describe, expect, it } from "vitest";
import {
  SAMPLE_AREAS,
  SAMPLE_CERTIFICATIONS,
  SAMPLE_ORGANIZATION,
  SAMPLE_ROLES,
  samplePeople,
} from "./sample-organization-data";

const people = samplePeople({ firstName: "Terry", lastName: "Team" });
const staff = people.filter((person) => !person.isOwner);

describe("the sample organization's data", () => {
  it("reaches nobody: every email is at example.com, every number is made up", () => {
    for (const person of staff) {
      expect(person.email).toMatch(/^[a-z.]+@example\.com$/);
      expect(person.phone).toMatch(/^\(555\) 555-01\d\d$/);
    }
    expect(SAMPLE_ORGANIZATION.phone).toMatch(/^\(555\) 555-01\d\d$/);
  });

  it("repeats no name, email or number", () => {
    for (const key of ["email", "phone", "lastName"] as const) {
      expect(new Set(staff.map((person) => person[key])).size).toBe(staff.length);
    }
  });

  it("has the team member as one of the staff, and nobody else's account", () => {
    expect(people[0]).toMatchObject({ isOwner: true, firstName: "Terry", email: null });
    expect(people.filter((person) => person.isOwner)).toHaveLength(1);
  });

  it("points only at areas, certifications and roles it has", () => {
    for (const person of people) {
      for (const area of person.areas) expect(SAMPLE_AREAS[area]).toBeDefined();
      expect(SAMPLE_CERTIFICATIONS[person.certification]).toBeDefined();
      if (person.role !== null) expect(SAMPLE_ROLES[person.role]).toBeDefined();
    }
  });
});
