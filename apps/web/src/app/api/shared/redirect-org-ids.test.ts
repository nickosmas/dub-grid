import { describe, expect, it } from "vitest";
import { redirectBodyOrgIds } from "./redirect-org-ids";

const REAL = "11111111-1111-4111-8111-111111111111";
const SANDBOX = "22222222-2222-4222-8222-222222222222";

describe("redirectBodyOrgIds", () => {
  it("points every orgId in the body at the authorized organization, however nested", () => {
    const body = {
      action: "saveJobDefinitions",
      orgId: REAL,
      job: { orgId: REAL, name: "Nurse" },
      items: [{ orgId: REAL }, { orgId: REAL, overrides: [{ orgId: REAL }] }],
    };

    redirectBodyOrgIds(body, SANDBOX);

    expect(JSON.stringify(body)).not.toContain(REAL);
    expect(body.items[1]?.overrides?.[0]?.orgId).toBe(SANDBOX);
  });

  it("leaves other fields and a missing or non-text orgId alone", () => {
    const body = { name: "Day", job: null, count: 3, nested: { orgId: null } };

    redirectBodyOrgIds(body, SANDBOX);

    expect(body).toEqual({ name: "Day", job: null, count: 3, nested: { orgId: null } });
  });
});
