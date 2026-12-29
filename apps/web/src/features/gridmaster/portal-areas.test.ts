import { describe, expect, it } from "vitest";
import {
  billingTabs,
  canOpenArea,
  organizationTabs,
  personTabs,
  portalAreaGroups,
} from "./portal-areas";

const values = (tabs: { value: string }[]) => tabs.map((tab) => tab.value);
const menu = (...access: Parameters<typeof portalAreaGroups>[0]) =>
  portalAreaGroups(access).flatMap((group) => values(group.areas));
const person = { hasAccount: true, hasStaffRecord: true };

describe("what each role's portal holds", () => {
  it("groups every page for an Owner and an Administrator", () => {
    expect(portalAreaGroups(["administrator"])).toEqual(portalAreaGroups(["owner"]));
    expect(portalAreaGroups(["owner"]).map((group) => [group.label, values(group.areas)])).toEqual([
      [null, ["home"]],
      ["Customers", ["organizations", "people", "billing", "emails", "messages"]],
      ["Security", ["activity", "sessions", "access", "compliance"]],
      ["DubGrid", ["platform", "team"]],
    ]);
  });

  it("gives a working role Home and only the pages its permissions reach", () => {
    expect(menu("support")).toEqual(["home", "organizations", "people", "emails"]);
    expect(menu("security")).toEqual([
      "home",
      "people",
      "activity",
      "sessions",
      "access",
      "compliance",
    ]);
    expect(menu("operations")).toEqual(["home", "organizations", "emails"]);
    expect(menu("billing")).toEqual(["home", "billing"]);
    expect(menu("engineering")).toEqual(["home", "platform"]);
    expect(menu()).toEqual([]);
    expect(canOpenArea(["billing"], "organizations")).toBe(false);
    expect(canOpenArea(["billing"], "billing")).toBe(true);
  });

  it("puts each of someone's jobs in their menu, and their tabs together", () => {
    expect(menu("engineering", "support", "billing")).toEqual([
      "home",
      "organizations",
      "people",
      "billing",
      "emails",
      "platform",
    ]);
    expect(values(organizationTabs(["operations", "billing"]))).toEqual([
      "overview",
      "invitations",
      "billing",
      "settings",
      "configuration",
    ]);
  });

  it("shows an organization by role", () => {
    expect(values(organizationTabs(["support"]))).toEqual([
      "overview",
      "staff",
      "accounts",
      "invitations",
      "schedule",
    ]);
    expect(values(organizationTabs(["operations"]))).toEqual([
      "overview",
      "invitations",
      "settings",
      "configuration",
    ]);
    expect(values(organizationTabs(["billing"]))).toEqual(["billing"]);
    expect(organizationTabs(["owner"])).toHaveLength(9);
  });

  it("shows a person by role", () => {
    expect(values(personTabs(["support"], person))).toEqual([
      "overview",
      "staff",
      "schedule",
      "notifications",
    ]);
    expect(values(personTabs(["security"], person))).toEqual(["overview", "devices", "history"]);
    expect(personTabs(["owner"], person)).toHaveLength(6);
  });

  it("leaves out tabs the person has nothing for", () => {
    expect(values(personTabs(["owner"], { hasAccount: false, hasStaffRecord: true }))).toEqual([
      "overview",
      "staff",
      "schedule",
      "history",
    ]);
    expect(values(personTabs(["owner"], { hasAccount: true, hasStaffRecord: false }))).toEqual([
      "overview",
      "notifications",
      "devices",
      "history",
    ]);
  });

  it("keeps the billing defaults to an Owner", () => {
    expect(values(billingTabs(["administrator"]))).toEqual(["accounts", "history"]);
    expect(values(billingTabs(["billing"]))).toEqual(["accounts", "history"]);
    expect(values(billingTabs(["owner"]))).toContain("defaults");
  });
});
