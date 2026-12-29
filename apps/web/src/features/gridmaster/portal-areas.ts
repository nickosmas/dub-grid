import { platformRoleCan, type PlatformAccess, type PlatformPermission } from "@dubgrid/authz";

export type PortalArea =
  | "home"
  | "organizations"
  | "people"
  | "billing"
  | "emails"
  | "messages"
  | "activity"
  | "sessions"
  | "access"
  | "compliance"
  | "platform"
  | "team";

export interface PortalTab<T extends string = string> {
  value: T;
  label: string;
}

interface Rule<T extends string> extends PortalTab<T> {
  needs: PlatformPermission | null;
}

export interface PortalAreaGroup {
  /** Null for Home, which stands alone. */
  label: string | null;
  areas: PortalTab<PortalArea>[];
}

/** The side menu, in the order it is drawn. */
const AREA_GROUPS: { label: string | null; rules: Rule<PortalArea>[] }[] = [
  { label: null, rules: [{ value: "home", label: "Home", needs: null }] },
  {
    label: "Customers",
    rules: [
      { value: "organizations", label: "Organizations", needs: "organizations.lookup" },
      { value: "people", label: "People", needs: "people.lookup" },
      { value: "billing", label: "Billing", needs: "billing.read" },
      { value: "emails", label: "Email", needs: "invitations.manage" },
      { value: "messages", label: "Messages", needs: "messages.send" },
    ],
  },
  {
    label: "Security",
    rules: [
      { value: "activity", label: "Activity log", needs: "activity.read" },
      { value: "sessions", label: "Sessions", needs: "sessions.read" },
      { value: "access", label: "Support access", needs: "impersonation.history" },
      { value: "compliance", label: "Compliance", needs: "compliance.read" },
    ],
  },
  {
    label: "DubGrid",
    rules: [
      { value: "platform", label: "Features and jobs", needs: "features.manage" },
      { value: "team", label: "Team", needs: "team.manage" },
    ],
  },
];

/** The pages someone's roles reach, grouped as the side menu shows them. */
export function portalAreaGroups(access: PlatformAccess): PortalAreaGroup[] {
  const groups = AREA_GROUPS.map(({ label, rules }) => ({
    label,
    areas: allowed(access, rules),
  })).filter((group) => group.areas.length > 0);
  // Home alone means the roles reach nothing, so there is no portal to show.
  return groups.some((group) => group.label !== null) ? groups : [];
}

export function canOpenArea(access: PlatformAccess, area: PortalArea): boolean {
  return portalAreaGroups(access).some((group) => group.areas.some((item) => item.value === area));
}

function allowed<T extends string>(access: PlatformAccess, rules: Rule<T>[]): PortalTab<T>[] {
  return rules
    .filter((rule) => rule.needs === null || platformRoleCan(access, rule.needs))
    .map(({ value, label }) => ({ value, label }));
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
  | "settings"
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
    { value: "settings", label: "Settings", needs: "organizations.manage" },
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
