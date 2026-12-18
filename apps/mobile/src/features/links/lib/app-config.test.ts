import { describe, expect, it } from "vitest";
import appJson from "../../../../app.json";
import { APP_LINK_HOSTS } from "./incoming-link";

/**
 * The web's domain files name the same two paths, and claiming a host the app
 * doesn't route would send its pages into the app with nowhere to go.
 */
describe("the app's claimed domains", () => {
  it("links passwords and links on each host the app routes", () => {
    expect([...appJson.expo.ios.associatedDomains].sort()).toEqual(
      APP_LINK_HOSTS.flatMap((host) => [`applinks:${host}`, `webcredentials:${host}`]).sort(),
    );
  });

  it("verifies an Android filter for the invite and reset paths only", () => {
    const [filter] = appJson.expo.android.intentFilters;
    expect(filter.autoVerify).toBe(true);
    expect(filter.data).toEqual(
      APP_LINK_HOSTS.flatMap((host) => [
        { scheme: "https", host, path: "/accept-invite" },
        { scheme: "https", host, path: "/auth/verify" },
      ]),
    );
  });
});
