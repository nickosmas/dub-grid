/**
 * What the phone app claims of www.dubgrid.com: the saved passwords
 * (webcredentials, get_login_creds) and two links, an invite and a password
 * reset. Every other page stays in the browser.
 *
 * Only www can serve these files: the apex answers 307 at Vercel's domain
 * level, and Apple and Google refuse a domain file behind a redirect.
 */

export const IOS_BUNDLE_ID = "com.dubgrid.mobile";
export const ANDROID_PACKAGE = "com.dubgrid.mobile";

/** The Apple team that signs today's builds; `APPLE_TEAM_ID` overrides it. */
export const DEFAULT_APPLE_TEAM_ID = "C63B7Y8CBM";

export const APP_LINK_PATHS = {
  invite: "/accept-invite",
  recovery: "/auth/verify",
} as const;

const TEAM_ID_PATTERN = /^[A-Z0-9]{10}$/;
const SHA256_FINGERPRINT_PATTERN = /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/;

interface AppLinkEnv {
  APPLE_TEAM_ID?: string;
  ANDROID_APP_CERT_SHA256?: string;
  [name: string]: string | undefined;
}

export function appleAppId(env: AppLinkEnv = process.env): string {
  const configured = env.APPLE_TEAM_ID?.trim().toUpperCase();
  const teamId =
    configured && TEAM_ID_PATTERN.test(configured) ? configured : DEFAULT_APPLE_TEAM_ID;
  return `${teamId}.${IOS_BUNDLE_ID}`;
}

/**
 * The release signing certificates' SHA-256 fingerprints. Unset means none:
 * the debug keystore is public, so trusting it would hand DubGrid's links and
 * saved passwords to any app signed with it.
 */
export function androidCertFingerprints(env: AppLinkEnv = process.env): string[] {
  return (env.ANDROID_APP_CERT_SHA256 ?? "")
    .split(",")
    .map((value) => value.trim().toUpperCase())
    .filter((value) => SHA256_FINGERPRINT_PATTERN.test(value));
}

export function appleAppSiteAssociation(env: AppLinkEnv = process.env) {
  const appId = appleAppId(env);
  return {
    applinks: {
      details: [
        {
          appIDs: [appId],
          components: [
            { "/": APP_LINK_PATHS.invite, comment: "An invitation" },
            {
              "/": APP_LINK_PATHS.recovery,
              "?": { type: "recovery" },
              comment: "A password reset email",
            },
          ],
        },
      ],
    },
    webcredentials: { apps: [appId] },
  };
}

export function androidAssetLinks(env: AppLinkEnv = process.env) {
  const fingerprints = androidCertFingerprints(env);
  if (fingerprints.length === 0) return [];
  return [
    {
      relation: [
        "delegate_permission/common.handle_all_urls",
        "delegate_permission/common.get_login_creds",
      ],
      target: {
        namespace: "android_app",
        package_name: ANDROID_PACKAGE,
        sha256_cert_fingerprints: fingerprints,
      },
    },
  ];
}

/** Served as JSON with no redirect, and cached briefly so a change reaches the CDNs. */
export function domainFileResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
