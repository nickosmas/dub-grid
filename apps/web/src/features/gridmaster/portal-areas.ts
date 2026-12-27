import {
  isGridmasterAccess,
  platformRoleCan,
  type PlatformAccess,
  type PlatformPermission,
  type PlatformStaffRole,
} from "@dubgrid/authz";

export type PortalArea =
  "home" | "organizations" | "people" | "billing" | "security" | "platform" | "team";

export interface PortalTab<T extends string = string> {
  value: T;
  label: string;
}

interface Rule<T extends string> extends PortalTab<T> {
  needs: PlatformPermission | null;
}

const AREA_LABELS: Record<PortalArea, string> = {
  home: "Home",
  organizations: "Organizations",
  people: "People",
  billing: "Billing",
  security: "Security",
  platform: "Features and jobs",
  team: "Team",
};

/** The page for each working role's job. */
const PAGES: Record<PlatformStaffRole, PortalArea> = {
  support: "home",
  security: "security",
  operations: "organizations",
  billing: "billing",
  engineering: "platform",
};

function pagesOf(access: PlatformAccess): PortalArea[] {
  const every = Object.keys(AREA_LABELS) as PortalArea[];
  if (isGridmasterAccess(access)) return every;
  const held = new Set(access.map((role) => PAGES[role as PlatformStaffRole]));
  return every.filter((area) => held.has(area));
}

export function startArea(access: PlatformAccess): PortalArea {
  return pagesOf(access)[0] ?? "home";
}

/** The side menu, empty for someone with a single page. */
export function portalAreas(access: PlatformAccess): PortalTab<PortalArea>[] {
  const pages = pagesOf(access);
  if (pages.length < 2) return [];
  return pages.map((value) => ({ value, label: AREA_LABELS[value] }));
}

function allowed<T extends string>(access: PlatformAccess, rules: Rule<T>[]): PortalTab<T>[] {
  return rules
    .filter((rule) => rule.needs === null || platformRoleCan(access, rule.needs))
    .map(({ value, label }) => ({ value, label }));
}

export type SecurityTab = "people" | "sessions" | "impersonation" | "activity" | "compliance";

/** An Owner and an Administrator find people from the menu, so only Security has them as a tab here. */
export function securityTabs(access: PlatformAccess): PortalTab<SecurityTab>[] {
  return [
    ...(isGridmasterAccess(access) ? [] : [{ value: "people" as const, label: "People" }]),
    ...allowed<SecurityTab>(access, [
      { value: "sessions", label: "Sessions", needs: "sessions.read" },
      { value: "impersonation", label: "Impersonation", needs: "impersonation.history" },
      { value: "activity", label: "Activity", needs: "activity.read" },
      { value: "compliance", label: "Compliance", needs: "compliance.read" },
    ]),
  ];
}

export type BillingTab = "accounts" | "history" | "defaults";

export function billingTabs(access: PlatformAccess): PortalTab<BillingTab>[] {
  return allowed<BillingTab>(access, [
    { value: "accounts", label: "Accounts", needs: "billing.read" },
    { value: "history", label: "History", needs: "billing.read" },
    { value: "defaults", label: "Defaults", needs: "billing.defaults" },
  ]);
}

export type OrganizationTab =
  | "overview"
  | "staff"
  | "accounts"
  | "invitations"
  | "schedule"
  | "billing"
  | "configuration"
  | "activity";

/** For someone who only does billing an organization is its billing, so there is one tab and no row of them. */
export function onlyBilling(access: PlatformAccess): boolean {
  return access.length === 1 && access[0] === "billing";
}

export function organizationTabs(access: PlatformAccess): PortalTab<OrganizationTab>[] {
  if (onlyBilling(access)) return [{ value: "billing", label: "Billing" }];
  return allowed<OrganizationTab>(access, [
    { value: "overview", label: "Overview", needs: null },
    { value: "staff", label: "Staff", needs: "people.record.read" },
    { value: "accounts", label: "Accounts", needs: "people.record.read" },
    { value: "invitations", label: "Invitations", needs: "invitations.manage" },
    { value: "schedule", label: "Schedule", needs: "impersonation.view" },
    { value: "billing", label: "Billing", needs: "billing.read" },
    { value: "configuration", label: "Configuration", needs: "organizations.manage" },
    { value: "activity", label: "Activity", needs: "activity.read" },
  ]);
}

export type PersonTab = "overview" | "staff" | "schedule" | "notifications" | "devices" | "history";

export function personTabs(
  access: PlatformAccess,
  person: { hasAccount: boolean; hasStaffRecord: boolean },
): PortalTab<PersonTab>[] {
  const needsAccount = new Set<PersonTab>(["notifications", "devices"]);
  const needsStaff = new Set<PersonTab>(["staff", "schedule"]);
  return allowed<PersonTab>(access, [
    { value: "overview", label: "Overview", needs: null },
    { value: "staff", label: "Staff record", needs: "people.record.read" },
    { value: "schedule", label: "Schedule", needs: "impersonation.view" },
    { value: "notifications", label: "Notifications", needs: "people.record.read" },
    { value: "devices", label: "Devices", needs: "people.access.manage" },
    { value: "history", label: "History", needs: "people.history.read" },
  ]).filter(
    ({ value }) =>
      (person.hasAccount || !needsAccount.has(value)) &&
      (person.hasStaffRecord || !needsStaff.has(value)),
  );
}
