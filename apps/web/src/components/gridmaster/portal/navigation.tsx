"use client";

import { createContext, useContext } from "react";
import type { PlatformPermission, PlatformAccess } from "@dubgrid/authz";
import type { GridmasterPersonTarget } from "@/features/gridmaster/client";
import type { EmailResult } from "@/features/gridmaster/emails";
import type {
  BillingTab,
  OrganizationTab,
  PersonTab,
  PortalArea,
} from "@/features/gridmaster/portal-areas";

export type OrganizationsView =
  "all" | "active" | "at-risk" | "setup" | "suspended" | "archived" | "past";
/** Accounts that aren't in an organization, by how that came about. */
export const PEOPLE_GROUPS = [
  "left",
  "never-joined",
  "former-team",
  "terminated",
  "deleted",
] as const;
export type PeopleGroup = (typeof PEOPLE_GROUPS)[number];
export type PeopleView = "all" | "admins" | "never" | "blocked";
export type SessionsView = "all" | "active" | "stale";

/** Where someone is in the portal. A page with tabs keeps the open one here, so Back returns to it. */
export type PortalPlace =
  | { page: "home" }
  | { page: "organizations"; view?: OrganizationsView }
  | { page: "people"; view?: PeopleView; orgId?: string; group?: PeopleGroup }
  | { page: "billing"; tab?: BillingTab }
  | { page: "activity"; highRisk?: boolean; orgId?: string }
  | { page: "sessions"; view?: SessionsView; orgId?: string }
  | { page: "access"; orgId?: string }
  | { page: "compliance"; orgId?: string }
  /** `noOrg` shows the emails about no organization, such as a sign-in code. */
  | { page: "emails"; view?: EmailResult; orgId?: string; noOrg?: boolean }
  | { page: "messages" }
  | { page: "platform" }
  | { page: "team"; memberId?: string }
  | { page: "organization"; orgId: string; tab?: OrganizationTab }
  /** `orgId` is the organization whose staff record and schedule are shown. */
  | { page: "person"; target: GridmasterPersonTarget; tab?: PersonTab; orgId?: string }
  /** What is kept of an organization that was deleted for good. */
  | { page: "past-organization"; orgId: string }
  | { page: "new-organization" }
  | { page: "impersonate"; userId?: string; orgIds?: string[] }
  | { page: "alerts"; alertId?: string };

/** The menu item a place belongs to, so an organization keeps Organizations lit. */
export function areaOf(place: PortalPlace): PortalArea | null {
  switch (place.page) {
    case "organization":
    case "past-organization":
    case "new-organization":
      return "organizations";
    case "person":
    case "impersonate":
      return "people";
    case "alerts":
      return null;
    default:
      return place.page;
  }
}

export interface PortalNavigation {
  access: PlatformAccess;
  currentUserId: string | null;
  can: (permission: PlatformPermission) => boolean;
  /** Opens a place, asking first when something typed would be lost. */
  go: (place: PortalPlace) => void;
  /** Switches a tab in place, without adding a step for Back. */
  switchTo: (place: PortalPlace) => void;
  back: () => void;
}

const PortalNavigationContext = createContext<PortalNavigation | null>(null);

export const PortalNavigationProvider = PortalNavigationContext.Provider;

export function usePortal(): PortalNavigation {
  const value = useContext(PortalNavigationContext);
  if (!value) throw new Error("usePortal needs a PortalNavigationProvider");
  return value;
}
