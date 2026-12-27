/**
 * The cookie that says a DubGrid team member is viewing an organization
 * (item 69d). It only names the session and labels the banner; the server reads
 * everything else from the session's own row.
 */
export const ORGANIZATION_VIEW_COOKIE_NAME = "dubgrid-organization-view";
export const ORGANIZATION_VIEW_ONLY_CODE = "ORGANIZATION_VIEW_ONLY";
export const ORGANIZATION_VIEW_ENDED_CODE = "ORGANIZATION_VIEW_ENDED";

/**
 * Longer than any view lasts. The cookie is what refuses changes, so it must
 * still be there when the view runs out; opening any page then clears it.
 */
export const ORGANIZATION_VIEW_COOKIE_MAX_AGE_SECONDS = 24 * 60 * 60;

export type OrganizationViewRole = "super_admin" | "admin" | "user";

export interface OrganizationViewCookie {
  sessionId: string;
  organizationName: string;
  role: OrganizationViewRole;
  /** The person whose access is shown, when the view follows one. */
  personName: string | null;
  expiresAt: string;
}

function isCookie(value: unknown): value is OrganizationViewCookie {
  if (!value || typeof value !== "object") return false;
  const cookie = value as Record<string, unknown>;
  return typeof cookie.sessionId === "string" && typeof cookie.expiresAt === "string";
}

export function parseOrganizationView(value: string | undefined): OrganizationViewCookie | null {
  if (!value) return null;
  // Next encodes a cookie it sets once; a browser reading document.cookie sees that encoding.
  for (const text of [value, safeDecode(value)]) {
    try {
      const parsed: unknown = JSON.parse(text);
      if (isCookie(parsed)) return parsed;
    } catch {
      continue;
    }
  }
  return null;
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return "";
  }
}

/**
 * The organization whose live changes this browser may follow. None in a view:
 * the database refuses the viewer, and every refusal would retry and be
 * reported. They read the page again to see what changed.
 */
export function liveUpdatesOrgId(orgId: string | null): string | null {
  return readOrganizationViewCookie() ? null : orgId;
}

/** The view this browser is in, or null once it has run out. Browser only. */
export function readOrganizationViewCookie(): OrganizationViewCookie | null {
  if (typeof document === "undefined") return null;
  const prefix = `${ORGANIZATION_VIEW_COOKIE_NAME}=`;
  const cookie = document.cookie.split(/;\s*/).find((part) => part.startsWith(prefix));
  const view = parseOrganizationView(cookie?.slice(prefix.length));
  return view && new Date(view.expiresAt).getTime() > Date.now() ? view : null;
}
