import { describe, expect, it } from "vitest";
import {
  androidAssetLinks,
  androidCertFingerprints,
  appleAppId,
  appleAppSiteAssociation,
  DEFAULT_APPLE_TEAM_ID,
} from "./app-links";
import { GET as getAppleFile } from "@/app/.well-known/apple-app-site-association/route";
import { GET as getAndroidFile } from "@/app/.well-known/assetlinks.json/route";

const FINGERPRINT = Array.from({ length: 32 }, (_, i) => i.toString(16).padStart(2, "0"))
  .join(":")
  .toUpperCase();
// Expo's and React Native's debug keystore is published; trusting it would let
// any app signed with it claim DubGrid's links and saved passwords.
const PUBLIC_DEBUG_FINGERPRINT =
  "FA:C6:17:45:DC:09:03:78:6F:B9:ED:E6:2A:96:2B:39:9F:73:48:F0:BB:6F:89:9B:83:32:66:75:91:03:3B:9C";

describe("apple-app-site-association", () => {
  it("names the iOS app for saved passwords and the two links, nothing else", () => {
    const file = appleAppSiteAssociation({});
    const appId = `${DEFAULT_APPLE_TEAM_ID}.com.dubgrid.mobile`;
    expect(file.webcredentials).toEqual({ apps: [appId] });
    expect(file.applinks.details).toHaveLength(1);
    expect(file.applinks.details[0].appIDs).toEqual([appId]);
    expect(file.applinks.details[0].components.map(({ comment: _, ...rest }) => rest)).toEqual([
      { "/": "/accept-invite" },
      { "/": "/auth/verify", "?": { type: "recovery" } },
    ]);
  });

  it("takes a valid team from APPLE_TEAM_ID and ignores a malformed one", () => {
    expect(appleAppId({ APPLE_TEAM_ID: " abcde12345 " })).toBe("ABCDE12345.com.dubgrid.mobile");
    expect(appleAppId({ APPLE_TEAM_ID: "not-a-team" })).toBe(
      `${DEFAULT_APPLE_TEAM_ID}.com.dubgrid.mobile`,
    );
  });

  it("is served as JSON with no redirect", async () => {
    const response = getAppleFile();
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/json");
    expect(response.headers.get("location")).toBeNull();
    const body = await response.json();
    expect(body.webcredentials.apps).toHaveLength(1);
  });
});

describe("assetlinks.json", () => {
  it("serves an empty list until a release certificate is configured", async () => {
    expect(androidAssetLinks({})).toEqual([]);
    const response = getAndroidFile();
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/json");
    expect(response.headers.get("location")).toBeNull();
  });

  it("grants links and saved passwords to the configured certificates", () => {
    const links = androidAssetLinks({
      ANDROID_APP_CERT_SHA256: ` ${FINGERPRINT.toLowerCase()} , junk`,
    });
    expect(links).toEqual([
      {
        relation: [
          "delegate_permission/common.handle_all_urls",
          "delegate_permission/common.get_login_creds",
        ],
        target: {
          namespace: "android_app",
          package_name: "com.dubgrid.mobile",
          sha256_cert_fingerprints: [FINGERPRINT],
        },
      },
    ]);
  });

  it("never falls back to the public debug certificate", () => {
    expect(androidCertFingerprints({})).not.toContain(PUBLIC_DEBUG_FINGERPRINT);
    expect(JSON.stringify(androidAssetLinks({}))).not.toContain(PUBLIC_DEBUG_FINGERPRINT);
  });
});
