import { expect, it, vi } from "vitest";
import { cappedRowsClient } from "@/__tests__/helpers/capped-rows";

vi.mock("@dubgrid/data-access", () => ({ fetchInternalUserIds: async () => [] }));

import { loadSeatBreakdown } from "./server";

it("counts every seat of an organization past the row cap", async () => {
  const { client } = cappedRowsClient({
    employees: Array.from({ length: 1200 }, () => ({
      status: "active",
      archived_at: null,
      suspended_at: null,
      user_id: null,
    })),
    organization_memberships: Array.from({ length: 1100 }, (_, i) => ({
      user_id: `user-${i}`,
      org_role: "admin",
    })),
  });

  await expect(loadSeatBreakdown(client, "org-1")).resolves.toMatchObject({
    activeStaff: 1200,
    managementOnly: 1100,
    total: 2300,
  });
});
