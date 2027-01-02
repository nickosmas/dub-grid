import { describe, expect, it } from "vitest";
import {
  describeAddStaffStatus,
  describeCopied,
  makeNewPerson,
  newPersonNeeds,
} from "./new-staff-people";

const person = (patch: Partial<ReturnType<typeof makeNewPerson>> = {}) => ({
  ...makeNewPerson({ focusAreaIds: [1] }),
  ...patch,
});

describe("newPersonNeeds", () => {
  it("lists everything missing in one plain phrase, in the organization's own term", () => {
    expect(newPersonNeeds(person({ focusAreaIds: [], email: "owen@" }), "unit")).toBe(
      "a first name, a last name, a unit and a valid email",
    );
    expect(newPersonNeeds(person({ firstName: "Owen", lastName: "12" }), "wing")).toBe(
      "a valid last name",
    );
    expect(newPersonNeeds(person({ firstName: "Owen", lastName: "Lee" }), "wing")).toBeNull();
  });
});

describe("describeAddStaffStatus", () => {
  const facts = { areaNoun: "wing", invitations: 0 };

  it("asks only for what an untouched form still needs", () => {
    expect(describeAddStaffStatus([person()], facts)).toBe("Enter a first and last name.");
    expect(describeAddStaffStatus([person({ focusAreaIds: [] })], facts)).toBe(
      "Enter a name and choose a wing.",
    );
  });

  it("counts the invitations once everyone is ready", () => {
    const ready = person({ firstName: "Owen", lastName: "Lee" });
    expect(describeAddStaffStatus([ready, person()], facts)).toBe("No invitations will be sent.");
    expect(describeAddStaffStatus([ready], { ...facts, invitations: 2 })).toBe(
      "We'll email 2 invitations.",
    );
  });
});

describe("describeCopied", () => {
  const labels = { focusAreaLabel: "Wings", certificationLabel: "Certifications" };

  it("names only what was carried over", () => {
    expect(describeCopied(person({ copiedFrom: "Priya Raman" }), labels)).toBe(
      "Wings copied from Priya Raman.",
    );
    expect(describeCopied(person({ copiedFrom: "Priya Raman", certificationId: 4 }), labels)).toBe(
      "Wings and certification copied from Priya Raman.",
    );
    expect(describeCopied(person(), labels)).toBeNull();
  });
});
