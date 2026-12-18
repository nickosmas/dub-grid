import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({
  Platform: {
    OS: "web",
  },
}));

vi.mock("expo-secure-store", () => ({
  getItemAsync: vi.fn(),
  setItemAsync: vi.fn(),
  deleteItemAsync: vi.fn(),
}));

import {
  forgetRememberedOrg,
  loadLastOrg,
  loadRememberedOrgs,
  loadStoredPushDevice,
  saveLastOrg,
  saveStoredPushDevice,
  secureStoreAdapter,
} from "./session";

describe("session storage", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("uses localStorage for the auth adapter on web", async () => {
    await secureStoreAdapter.setItem("token", "abc123");

    await expect(secureStoreAdapter.getItem("token")).resolves.toBe("abc123");

    await secureStoreAdapter.removeItem("token");

    await expect(secureStoreAdapter.getItem("token")).resolves.toBeNull();
  });

  it("persists the last organization across logouts", async () => {
    await saveLastOrg({ slug: "DubGrid-Health", name: "DubGrid Health" });

    await expect(loadLastOrg()).resolves.toEqual({
      slug: "dubgrid-health",
      name: "DubGrid Health",
      signedIn: true,
    });
  });

  // An invite link remembers its organization before anyone has signed in.
  it("keeps whether anyone has signed in to the organization", async () => {
    await saveLastOrg({ slug: "calmhaven", name: "Calm Haven", signedIn: false });

    await expect(loadLastOrg()).resolves.toEqual({
      slug: "calmhaven",
      name: "Calm Haven",
      signedIn: false,
    });
  });

  // Login shows the cached name immediately; without one it can only name the
  // organization by subdomain until a lookup answers.
  it("stores a null name when none is known yet", async () => {
    await saveLastOrg({ slug: "dubgrid-health" });

    await expect(loadLastOrg()).resolves.toEqual({
      slug: "dubgrid-health",
      name: null,
      signedIn: true,
    });
  });

  // Installs that last wrote this key before names were cached hold a bare
  // slug; dropping it would forget the remembered organization on upgrade.
  it("reads a legacy bare-slug record", async () => {
    window.localStorage.setItem("dubgrid-mobile-last-org", "dubgrid-health");

    await expect(loadLastOrg()).resolves.toEqual({
      slug: "dubgrid-health",
      name: null,
      signedIn: true,
    });
  });

  it("forgets the organization when the slug is cleared", async () => {
    await saveLastOrg({ slug: "dubgrid-health", name: "DubGrid Health" });
    await saveLastOrg({ slug: null });

    await expect(loadLastOrg()).resolves.toBeNull();
  });

  it("persists the active push device on web", async () => {
    await saveStoredPushDevice({
      expoPushToken: "ExponentPushToken[test-token]",
      platform: "ios",
    });

    await expect(loadStoredPushDevice()).resolves.toEqual({
      expoPushToken: "ExponentPushToken[test-token]",
      platform: "ios",
    });
  });

  it("discards a corrupt stored value instead of throwing", async () => {
    window.localStorage.setItem("dubgrid-mobile-push-device", "{invalid");

    await expect(loadStoredPushDevice()).resolves.toBeNull();
    expect(window.localStorage.getItem("dubgrid-mobile-push-device")).toBeNull();
  });
});

describe("remembered organizations", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("lists signed-in organizations newest first, at most ten, never an invite's", async () => {
    for (let i = 0; i < 11; i += 1) {
      await saveLastOrg({ slug: `org-${i}`, name: `Org ${i}` });
    }
    await saveLastOrg({ slug: "invited", name: "Invited", signedIn: false });
    await saveLastOrg({ slug: "org-5", name: "Org 5" });

    const remembered = await loadRememberedOrgs();
    expect(remembered).toHaveLength(10);
    expect(remembered.slice(0, 3).map((o) => o.slug)).toEqual(["org-5", "org-10", "org-9"]);
    expect(remembered.map((o) => o.slug)).not.toContain("invited");
    expect(remembered.map((o) => o.slug)).not.toContain("org-0");
  });

  it("keeps a known name when a later save has none", async () => {
    await saveLastOrg({ slug: "calmhaven", name: "Calm Haven" });
    await saveLastOrg({ slug: "calmhaven" });
    await expect(loadRememberedOrgs()).resolves.toEqual([
      { slug: "calmhaven", name: "Calm Haven" },
    ]);
  });

  it("starts the list from the one organization an older phone remembers", async () => {
    window.localStorage.setItem("dubgrid-mobile-last-org", "calmhaven");
    await expect(loadRememberedOrgs()).resolves.toEqual([{ slug: "calmhaven", name: null }]);
  });

  it("drops bad entries", async () => {
    window.localStorage.setItem(
      "dubgrid-mobile-remembered-orgs",
      JSON.stringify([{ slug: "Bad Slug" }, { slug: "ok", name: "  " }, { slug: "ok" }, 7]),
    );
    await expect(loadRememberedOrgs()).resolves.toEqual([{ slug: "ok", name: null }]);
  });

  it("forgets an organization, and stops sign-in opening on it", async () => {
    await saveLastOrg({ slug: "maplegrove", name: "Maple Grove" });
    await saveLastOrg({ slug: "calmhaven", name: "Calm Haven" });

    await expect(forgetRememberedOrg("calmhaven")).resolves.toEqual([
      { slug: "maplegrove", name: "Maple Grove" },
    ]);
    await expect(loadLastOrg()).resolves.toBeNull();

    await forgetRememberedOrg("maplegrove");
    await expect(loadRememberedOrgs()).resolves.toEqual([]);
  });
});
