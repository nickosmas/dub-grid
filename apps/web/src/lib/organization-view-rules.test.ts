import { describe, expect, it } from "vitest";
import { organizationViewAllows } from "./organization-view-rules";

const allows = (method: string, path: string, action: string | null = null) =>
  Promise.resolve(organizationViewAllows(method, path, async () => action));

describe("organizationViewAllows", () => {
  it.each([
    ["GET", "/api/organization/bootstrap", null],
    ["POST", "/api/schedule/manage", "fetchShifts"],
    ["POST", "/api/schedule/requests", "fetchShiftRequests"],
    ["POST", "/api/employees/manage", "fetchEmployees"],
    ["POST", "/api/schedule/actor-names", null],
    ["POST", "/api/auth/sign-out", null],
    ["POST", "/api/gridmaster/organization-view", "end"],
  ])("lets %s %s %s through", async (method, path, action) => {
    await expect(allows(method, path, action)).resolves.toBe(true);
  });

  it.each([
    ["POST", "/api/schedule/manage", "upsertShift"],
    ["POST", "/api/schedule/manage", null],
    ["POST", "/api/schedule/manage", "constructor"],
    ["POST", "/api/schedule/requests", "resolveShiftRequest"],
    ["POST", "/api/employees/manage", "updateEmployee"],
    ["POST", "/api/shifts/publish", null],
    ["PUT", "/api/organizations/settings", null],
    ["PATCH", "/api/account/profile", null],
    ["DELETE", "/api/organizations/access", null],
    ["POST", "/api/an-endpoint-added-later", "fetchThings"],
    ["POST", "constructor", null],
    ["GET", "/api/organizations/export", null],
    ["GET", "/api/reports/operations/export", null],
    ["GET", "/api/auth/data-export", null],
    ["POST", "/api/gridmaster/audit-log/anything", null],
  ])("refuses %s %s %s", async (method, path, action) => {
    await expect(allows(method, path, action)).resolves.toBe(false);
  });
});
