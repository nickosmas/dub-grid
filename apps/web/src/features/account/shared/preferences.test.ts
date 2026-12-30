import { describe, expect, it } from "vitest";
import { storedPreference } from "./preferences";

describe("storedPreference", () => {
  it("is undefined until someone chooses", () => {
    expect(storedPreference(null, "schedule", "in_app")).toBeUndefined();
    expect(storedPreference({ schedule: { email: true } }, "schedule", "in_app")).toBeUndefined();
  });

  it("counts a choice the phone stored under the old account name", () => {
    const prefs = { system: { in_app: false, email: true } };
    expect(storedPreference(prefs, "membership", "in_app")).toBe(false);
    expect(storedPreference(prefs, "account", "email")).toBe(true);
    expect(storedPreference(prefs, "schedule", "in_app")).toBeUndefined();
  });

  it("puts a category's own choice first", () => {
    const prefs = { system: { in_app: false }, account: { in_app: true } };
    expect(storedPreference(prefs, "account", "in_app")).toBe(true);
  });
});
