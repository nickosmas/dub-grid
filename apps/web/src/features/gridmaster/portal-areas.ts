import { platformRoleCan, type PlatformPermission, type PlatformTeamRole } from "@dubgrid/authz";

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

/** Everyone but the Owner has one page, the page for their job. */
const START: Record<PlatformTeamRole, PortalArea> = {
  owner: "home",
  support: "home",
  security: "security",
  operations: "organizations",
  billing: "billing",
  engineering: "platform",
};

export function startArea(role: PlatformTeamRole): PortalArea {
  return START[role];
}

/** The side menu. Only the Owner has more than one page to choose from. */
export function portalAreas(role: PlatformTeamRole): PortalTab<PortalArea>[] {
  if (role !== "owner") return [];
  return (Object.keys(AREA_LABELS) as PortalArea[]).map((value) => ({
    value,
    label: AREA_LABELS[value],
  }));
}

function allowed<T extends string>(role: PlatformTeamRole, rules: Rule<T>[]): PortalTab<T>[] {
  return rules
    .filter((rule) => rule.needs === null || platformRoleCan(role, rule.needs))
    .map(({ value, label }) => ({ value, label }));
}

export type SecurityTab = "people" | "sessions" | "impersonation" | "activity" | "compliance";

/** The Owner finds people from the menu, so only Security has them as a tab here. */
export function securityTabs(role: PlatformTeamRole): PortalTab<SecurityTab>[] {
  return [
    ...(role === "owner" ? [] : [{ value: "people" as const, label: "People" }]),
    ...allowed<SecurityTab>(role, [
      { value: "sessions", label: "Sessions", needs: "sessions.read" },
      { value: "impersonation", label: "Impersonation", needs: "impersonation.history" },
      { value: "activity", label: "Activity", needs: "activity.read" },
      { value: "compliance", label: "Compliance", needs: "compliance.read" },
    ]),
  ];
}

export type BillingTab = "accounts" | "history" | "defaults";

export function billingTabs(role: PlatformTeamRole): PortalTab<BillingTab>[] {
  return allowed<BillingTab>(role, [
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

/** For the billing role an organization is only its billing, so there is one tab and no row of them. */
export function organizationTabs(role: PlatformTeamRole): PortalTab<OrganizationTab>[] {
  if (role === "billing") return [{ value: "billing", label: "Billing" }];
  return allowed<OrganizationTab>(role, [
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
  role: PlatformTeamRole,
  person: { hasAccount: boolean; hasStaffRecord: boolean },
): PortalTab<PersonTab>[] {
  const needsAccount = new Set<PersonTab>(["notifications", "devices"]);
  const needsStaff = new Set<PersonTab>(["staff", "schedule"]);
  return allowed<PersonTab>(role, [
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
