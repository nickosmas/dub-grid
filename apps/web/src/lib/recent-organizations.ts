/**
 * Organizations this browser has signed in to, for the domain step's list.
 *
 * Written by an organization's sign-in page and read by the apex `/login`,
 * which are different origins, so it lives in a cookie scoped to the root
 * domain rather than in localStorage. Like `dg-theme`, browsers won't share it
 * between `sub.localhost` and `localhost`, so local dev shows no list.
 */

import { readCookie, writeCookie } from "@/lib/cookies";

export const RECENT_ORGS_COOKIE_NAME = "dg-recent-orgs";
export const RECENT_ORGS_LIMIT = 10;
const NINETY_DAYS_SECONDS = 60 * 60 * 24 * 90;
const MAX_NAME_LENGTH = 120;
const SLUG_PATTERN = /^[a-z0-9-]{1,63}$/;

export type RecentOrganization = { slug: string; name: string };

/** Reads the cookie's value; anything malformed is dropped, never thrown. */
export function parseRecentOrganizations(raw: string | null | undefined): RecentOrganization[] {
  if (!raw) return [];
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const result: RecentOrganization[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const { slug, name } = item as Record<string, unknown>;
    if (typeof slug !== "string" || !SLUG_PATTERN.test(slug) || seen.has(slug)) continue;
    const label = typeof name === "string" && name.trim() ? name.trim() : slug;
    seen.add(slug);
    result.push({ slug, name: label.slice(0, MAX_NAME_LENGTH) });
    if (result.length === RECENT_ORGS_LIMIT) break;
  }
  return result;
}

/** Puts an organization first, keeping at most the limit. */
export function withRecentOrganization(
  list: RecentOrganization[],
  org: RecentOrganization,
): RecentOrganization[] {
  return [org, ...list.filter((item) => item.slug !== org.slug)].slice(0, RECENT_ORGS_LIMIT);
}

export function withoutRecentOrganization(
  list: RecentOrganization[],
  slug: string,
): RecentOrganization[] {
  return list.filter((item) => item.slug !== slug);
}

export function readRecentOrganizations(): RecentOrganization[] {
  return parseRecentOrganizations(readCookie(RECENT_ORGS_COOKIE_NAME));
}

function writeRecentOrganizations(list: RecentOrganization[]): void {
  // An empty list expires the cookie rather than keeping an empty one.
  writeCookie(RECENT_ORGS_COOKIE_NAME, JSON.stringify(list), list.length ? NINETY_DAYS_SECONDS : 0);
}

/** Call once a sign-in to this organization has succeeded. Best-effort. */
export function rememberOrganization(slug: string, name: string | null): void {
  const org = parseRecentOrganizations(JSON.stringify([{ slug, name }]))[0];
  if (!org) return;
  writeRecentOrganizations(withRecentOrganization(readRecentOrganizations(), org));
}

export function forgetOrganization(slug: string): void {
  writeRecentOrganizations(withoutRecentOrganization(readRecentOrganizations(), slug));
}
