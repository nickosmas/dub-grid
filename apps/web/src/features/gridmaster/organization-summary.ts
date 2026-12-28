import type { Organization } from "@/types";

/** An organization as a list's organization picker names it. */
export interface OrganizationName {
  id: string;
  name: string;
}

export interface PlatformOrganizationSummary {
  id: string;
  name: string;
  slug: string | null;
  state: "active" | "locked" | "suspended" | "archived";
}

/** One organization for whoever sets it up: its details, without its billing. */
export interface PlatformOrganizationDetail {
  organization: Organization;
  state: PlatformOrganizationSummary["state"];
  firstSuperAdmin: { name: string; email: string | null } | null;
}
