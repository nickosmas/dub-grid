import { platformRoleCan, type PlatformAccess, type PlatformPermission } from "@dubgrid/authz";
import { EMAIL_RESULT_KEYS } from "@/features/gridmaster/emails";
import { canOpenArea } from "@/features/gridmaster/portal-areas";
import { PEOPLE_GROUPS, areaOf, type PortalPlace } from "./navigation";

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const TABS = {
  billing: ["accounts", "history", "defaults"],
  organization: [
    "overview",
    "staff",
    "accounts",
    "invitations",
    "schedule",
    "billing",
    "settings",
    "configuration",
    "activity",
  ],
  person: ["overview", "staff", "schedule", "notifications", "devices", "history"],
} as const;
const VIEWS = {
  organizations: ["all", "active", "at-risk", "setup", "suspended", "archived", "past"],
  people: ["all", "admins", "never", "blocked"],
  sessions: ["all", "active", "stale"],
} as const;

/** The portal's address for a place. It holds ids only, never a name, an email or a search. */
export function placeToSearch(place: PortalPlace): string {
  const params = new URLSearchParams();
  if (place.page !== "home") params.set("page", place.page);
  switch (place.page) {
    case "organization":
    case "past-organization":
      params.set("id", place.orgId);
      break;
    case "person":
      if (place.target.kind === "user") params.set("user", place.target.userId);
      else params.set("staff", place.target.employeeId);
      if (place.orgId) params.set("org", place.orgId);
      break;
    case "team":
      if (place.memberId) params.set("id", place.memberId);
      break;
    case "impersonate":
      if (place.userId) params.set("user", place.userId);
      for (const orgId of place.orgIds ?? []) params.append("org", orgId);
      break;
    case "alerts":
      if (place.alertId) params.set("id", place.alertId);
      break;
    case "activity":
      if (place.highRisk) params.set("view", "high-risk");
      if (place.orgId) params.set("org", place.orgId);
      break;
    case "people":
      if (place.orgId) params.set("org", place.orgId);
      if (place.group) params.set("group", place.group);
      break;
    case "emails":
      if (place.orgId) params.set("org", place.orgId);
      else if (place.noOrg) params.set("group", "none");
      break;
    case "sessions":
    case "access":
    case "compliance":
      if (place.orgId) params.set("org", place.orgId);
      break;
  }
  if ("tab" in place && place.tab) params.set("tab", place.tab);
  if ("view" in place && place.view && place.view !== "all") params.set("view", place.view);
  const search = params.toString();
  return search ? `?${search}` : "";
}

/** The place an address names, or null when it names none. */
export function placeFromSearch(search: string): PortalPlace | null {
  const params = new URLSearchParams(search);
  const id = (key: string) => {
    const value = params.get(key);
    return value && UUID.test(value) ? value : undefined;
  };
  const one = <T extends string>(key: string, choices: readonly T[]): T | undefined =>
    choices.find((choice) => choice === params.get(key));

  const page = params.get("page");
  switch (page) {
    case null:
    case "home":
      return { page: "home" };
    case "organizations":
      return { page, view: one("view", VIEWS.organizations) };
    case "people":
      return {
        page,
        view: one("view", VIEWS.people),
        orgId: id("org"),
        group: one("group", PEOPLE_GROUPS),
      };
    case "sessions":
      return { page, view: one("view", VIEWS.sessions), orgId: id("org") };
    case "emails": {
      const orgId = id("org");
      return {
        page,
        view: one("view", EMAIL_RESULT_KEYS),
        orgId,
        noOrg: (!orgId && params.get("group") === "none") || undefined,
      };
    }
    case "billing":
      return { page, tab: one("tab", TABS.billing) };
    case "activity":
      return {
        page,
        highRisk: params.get("view") === "high-risk" || undefined,
        orgId: id("org"),
      };
    case "access":
    case "compliance":
      return { page, orgId: id("org") };
    case "messages":
    case "platform":
    case "new-organization":
      return { page };
    case "team":
      return { page, memberId: id("id") };
    case "alerts":
      return { page, alertId: id("id") };
    case "organization": {
      const orgId = id("id");
      return orgId ? { page, orgId, tab: one("tab", TABS.organization) } : null;
    }
    case "past-organization": {
      const orgId = id("id");
      return orgId ? { page, orgId } : null;
    }
    case "person": {
      const userId = id("user");
      const employeeId = id("staff");
      const tab = one("tab", TABS.person);
      const orgId = id("org");
      if (userId) return { page, target: { kind: "user", userId }, tab, orgId };
      return employeeId ? { page, target: { kind: "staff", employeeId }, tab, orgId } : null;
    }
    case "impersonate": {
      const orgIds = params.getAll("org").filter((value) => UUID.test(value));
      return { page, userId: id("user"), orgIds: orgIds.length > 0 ? orgIds : undefined };
    }
    default:
      return null;
  }
}

/**
 * Whether someone's roles reach a place, so an address typed or shared by hand
 * says so instead of drawing a page of failures. The server refuses the data either way.
 */
export function canOpenPlace(access: PlatformAccess, place: PortalPlace): boolean {
  const can = (permission: PlatformPermission) => platformRoleCan(access, permission);
  switch (place.page) {
    case "alerts":
      return true;
    case "organization":
    case "past-organization":
      return can("organizations.lookup") || can("billing.read");
    case "new-organization":
      return can("organizations.manage");
    case "impersonate":
      return can("impersonation.change");
    default: {
      const area = areaOf(place);
      return area !== null && canOpenArea(access, area);
    }
  }
}
