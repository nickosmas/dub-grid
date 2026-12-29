import { describe, expect, it } from "vitest";
import { audiencesOf, isShowing } from "./messages";

describe("who a message reaches", () => {
  it("follows the access role, and an unknown one gets only what everyone does", () => {
    expect(audiencesOf("super_admin")).toEqual(["everyone", "managers", "super_admins"]);
    expect(audiencesOf("admin")).toEqual(["everyone", "managers"]);
    expect(audiencesOf("user")).toEqual(["everyone"]);
    expect(audiencesOf(undefined)).toEqual(["everyone"]);
  });

  it("shows until it ends or is stopped", () => {
    const now = Date.parse("2026-12-28T12:00:00Z");
    const endsAt = "2026-12-29T00:00:00Z";
    expect(isShowing({ endsAt, stoppedAt: null }, now)).toBe(true);
    expect(isShowing({ endsAt, stoppedAt: "2026-12-28T10:00:00Z" }, now)).toBe(false);
    expect(isShowing({ endsAt: "2026-12-28T11:00:00Z", stoppedAt: null }, now)).toBe(false);
  });
});
