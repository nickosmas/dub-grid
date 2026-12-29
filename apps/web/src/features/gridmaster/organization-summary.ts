import type { Organization } from "@/types";

/** The Gridmaster lists that say how many rows each organization has. */
export type CountedList = "activity" | "sessions" | "impersonation" | "views" | "emails";

export interface OrganizationCounts {
  /** Every row, those that belong to no organization included. */
  total: number;
  byOrganization: Record<string, number>;
}

/** An organization as a list of organizations names it. */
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
