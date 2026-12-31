import { describe, expect, it } from "vitest";
import type { PortalPlace } from "./navigation";
import { canOpenPlace, placeFromSearch, placeToSearch } from "./portal-address";

const ID = "0b9d4a52-6f0e-4c39-9f1b-5d6a4c1b2e3f";
const OTHER = "7c1e2f34-1a2b-4c3d-8e9f-0a1b2c3d4e5f";

describe("the portal's address", () => {
  it.each<PortalPlace>([
    { page: "home" },
    { page: "organizations", view: "at-risk" },
    { page: "people" },
    { page: "people", group: "left" },
    { page: "billing", tab: "history" },
    { page: "activity", highRisk: true },
    { page: "sessions", view: "stale" },
    { page: "access" },
    { page: "people", view: "admins", orgId: ID },
    { page: "activity", highRisk: true, orgId: ID },
    { page: "sessions", orgId: ID },
    { page: "access", orgId: ID },
    { page: "person", target: { kind: "user", userId: ID }, tab: "schedule", orgId: OTHER },
    { page: "compliance" },
    { page: "compliance", orgId: ID },
    { page: "emails" },
    { page: "messages" },
    { page: "emails", view: "not-delivered", orgId: ID },
    { page: "emails", noOrg: true },
    { page: "platform" },
    { page: "team", memberId: ID },
    { page: "organization", orgId: ID, tab: "staff" },
    { page: "person", target: { kind: "user", userId: ID }, tab: "devices" },
    { page: "person", target: { kind: "staff", employeeId: ID } },
    { page: "past-organization", orgId: ID },
    { page: "organizations", view: "past" },
    { page: "new-organization" },
    { page: "impersonate", userId: ID, orgIds: [ID, OTHER] },
    { page: "alerts", alertId: ID },
  ])("brings $page back as it was", (place) => {
    expect(placeFromSearch(placeToSearch(place))).toEqual(place);
  });

  it("leaves Home and an unfiltered list bare", () => {
    expect(placeToSearch({ page: "home" })).toBe("");
    expect(placeToSearch({ page: "organizations", view: "all" })).toBe("?page=organizations");
  });

  it("refuses an address that names nothing", () => {
    expect(placeFromSearch("?page=nonsense")).toBeNull();
    expect(placeFromSearch("?page=organization")).toBeNull();
    expect(placeFromSearch("?page=organization&id=1;drop")).toBeNull();
    expect(placeFromSearch(`?page=organization&id=${ID}&tab=nope`)).toEqual({
      page: "organization",
      orgId: ID,
    });
  });
});

describe("who can open a place", () => {
  it("follows each role's permissions", () => {
    const organization: PortalPlace = { page: "organization", orgId: ID };
    expect(canOpenPlace(["support"], organization)).toBe(true);
    expect(canOpenPlace(["billing"], organization)).toBe(true);
    expect(canOpenPlace(["security"], organization)).toBe(false);
    expect(canOpenPlace(["operations"], { page: "new-organization" })).toBe(true);
    expect(canOpenPlace(["support"], { page: "new-organization" })).toBe(false);
    expect(canOpenPlace(["support"], { page: "impersonate" })).toBe(false);
    expect(canOpenPlace(["administrator"], { page: "impersonate" })).toBe(true);
    expect(
      canOpenPlace(["security"], { page: "person", target: { kind: "user", userId: ID } }),
    ).toBe(true);
    expect(canOpenPlace(["engineering"], { page: "team" })).toBe(false);
    expect(canOpenPlace(["engineering"], { page: "home" })).toBe(true);
  });
});
