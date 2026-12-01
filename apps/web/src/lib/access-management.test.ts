import { describe, expect, it } from "vitest";
import { buildInitialPermissions } from "@dubgrid/authz";
import { buildAdminPermissionChanges } from "./access-management";

describe("buildAdminPermissionChanges", () => {
  it("names each level a save turns on or off, before and after (F-246)", () => {
    const before = buildInitialPermissions(null);
    const after = {
      ...before,
      canManageEmployees: true,
      canViewEmployeeDetails: true,
      canViewReports: !before.canViewReports,
    };

    const [change] = buildAdminPermissionChanges(before, after);

    expect(change?.previousDisplay).toContain("Staff: Edit: Off");
    expect(change?.nextDisplay).toContain("Staff: Edit: On");
    expect(change?.previousDisplay).toContain(
      `Reports: View: ${before.canViewReports ? "On" : "Off"}`,
    );
    expect(change?.nextDisplay).not.toMatch(/permissions enabled/);
  });

  it("compares a first edit with the defaults the editor showed, not with nothing", () => {
    const defaults = buildInitialPermissions(null);
    const [change] = buildAdminPermissionChanges(null, { ...defaults, canManageEmployees: true });

    expect(change?.nextDisplay).toBe(
      defaults.canViewEmployeeDetails ? "Staff: Edit: On" : "Staff: View: On, Staff: Edit: On",
    );
  });

  it("finds no change in a save that changed nothing", () => {
    const defaults = buildInitialPermissions(null);
    expect(buildAdminPermissionChanges(defaults, { ...defaults })).toEqual([]);
  });
});
