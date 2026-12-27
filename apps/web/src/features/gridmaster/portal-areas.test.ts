import { PLATFORM_STAFF_ROLES } from "@dubgrid/authz";
import { describe, expect, it } from "vitest";
import {
  billingTabs,
  organizationTabs,
  personTabs,
  portalAreas,
  securityTabs,
  startArea,
} from "./portal-areas";

const values = (tabs: { value: string }[]) => tabs.map((tab) => tab.value);
const person = { hasAccount: true, hasStaffRecord: true };

describe("what each role's portal holds", () => {
  it("gives only the Owner a menu", () => {
    expect(values(portalAreas("owner"))).toEqual([
      "home",
      "organizations",
      "people",
      "billing",
      "security",
      "platform",
      "team",
    ]);
    for (const role of PLATFORM_STAFF_ROLES) expect(portalAreas(role)).toEqual([]);
  });

  it("opens each role on the page for its job", () => {
    expect(startArea("support")).toBe("home");
    expect(startArea("security")).toBe("security");
    expect(startArea("operations")).toBe("organizations");
    expect(startArea("billing")).toBe("billing");
    expect(startArea("engineering")).toBe("platform");
  });

  it("shows an organization by role", () => {
    expect(values(organizationTabs("support"))).toEqual([
      "overview",
      "staff",
      "accounts",
      "invitations",
      "schedule",
    ]);
    expect(values(organizationTabs("operations"))).toEqual([
      "overview",
      "invitations",
      "configuration",
    ]);
    expect(values(organizationTabs("billing"))).toEqual(["billing"]);
    expect(organizationTabs("owner")).toHaveLength(8);
  });

  it("shows a person by role", () => {
    expect(values(personTabs("support", person))).toEqual([
      "overview",
      "staff",
      "schedule",
      "notifications",
    ]);
    expect(values(personTabs("security", person))).toEqual(["overview", "devices", "history"]);
    expect(personTabs("owner", person)).toHaveLength(6);
  });

  it("leaves out tabs the person has nothing for", () => {
    expect(values(personTabs("owner", { hasAccount: false, hasStaffRecord: true }))).toEqual([
      "overview",
      "staff",
      "schedule",
      "history",
    ]);
    expect(values(personTabs("owner", { hasAccount: true, hasStaffRecord: false }))).toEqual([
      "overview",
      "notifications",
      "devices",
      "history",
    ]);
  });

  it("keeps the billing defaults and people's place in the menu to the Owner", () => {
    expect(values(billingTabs("billing"))).toEqual(["accounts", "history"]);
    expect(values(billingTabs("owner"))).toContain("defaults");
    expect(values(securityTabs("security"))[0]).toBe("people");
    expect(values(securityTabs("owner"))).not.toContain("people");
  });
});
