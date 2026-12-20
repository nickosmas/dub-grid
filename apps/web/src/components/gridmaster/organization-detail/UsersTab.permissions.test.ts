import { describe, expect, it } from "vitest";
import { countPermissionLevels } from "@dubgrid/authz";
import type { AdminPermissions } from "@/types";
import { formatPermissions, permissionNames, permissionsHint } from "./UsersTab";

function perms(granted: (keyof AdminPermissions)[]): AdminPermissions {
  const none = Object.fromEntries(
    Object.keys({ ...ALL_KEYS }).map((key) => [key, false]),
  ) as unknown as AdminPermissions;
  return { ...none, ...Object.fromEntries(granted.map((key) => [key, true])) };
}

const ALL_KEYS: Record<keyof AdminPermissions, true> = {
  canViewSchedule: true,
  canEditShifts: true,
  canEditNotes: true,
  canPublishSchedule: true,
  canApproveShiftRequests: true,
  canViewRecurringShifts: true,
  canManageRecurringShifts: true,
  canApplyRecurringSchedule: true,
  canManageShiftSeries: true,
  canViewStaff: true,
  canManageEmployees: true,
  canViewEmployeeDetails: true,
  canViewReports: true,
  canViewDashboardAnalytics: true,
  canViewFocusAreas: true,
  canManageFocusAreas: true,
  canViewScheduleDefinitions: true,
  canManageScheduleDefinitions: true,
  canViewIndicatorTypes: true,
  canManageIndicatorTypes: true,
  canManageOrgSettings: true,
  canViewOrgLabels: true,
  canManageOrgLabels: true,
  canViewCoverageRequirements: true,
  canManageCoverageRequirements: true,
};

describe("Gridmaster user permissions", () => {
  it("names a granted level as the permissions editor does", () => {
    const p = perms(["canPublishSchedule"]);
    expect(permissionNames(p)).toContain("Publish schedule: Edit");
    expect(formatPermissions(p)).toBe(permissionNames(p).join("; "));
    expect(permissionsHint(p)).toBeNull();
  });

  it("never names a permission by its code key", () => {
    const names = permissionNames(perms(Object.keys(ALL_KEYS) as (keyof AdminPermissions)[]));
    expect(names.join(" ")).not.toMatch(/Indicator|^can|[a-z][A-Z]/);
  });

  it("counts what the editor counts and lists them all in the hint past three", () => {
    const p = perms(Object.keys(ALL_KEYS) as (keyof AdminPermissions)[]);
    const { enabled } = countPermissionLevels(p);
    expect(enabled).toBeGreaterThan(3);
    expect(formatPermissions(p)).toBe(`${enabled} permissions`);
    expect(permissionsHint(p)).toEqual(permissionNames(p));
    expect(permissionsHint(p)).toContain("Shifts, jobs & schedule notes: Edit");
  });

  it("reads None when nothing is granted", () => {
    expect(formatPermissions(perms([]))).toBe("None");
  });
});
