import { expect, it, vi } from "vitest";
import { cappedRowsClient } from "@/__tests__/helpers/capped-rows";

vi.mock("server-only", () => ({}));

import { cloneOrgTable } from "./server";

it("copies everyone from an organization past the row cap", async () => {
  const { client, inserted } = cappedRowsClient({
    employees: Array.from({ length: 1200 }, (_, i) => ({ id: i + 1, org_id: "org-1" })),
  });

  const ids = await cloneOrgTable(client, "employees", "org-1", "sandbox-1");

  expect(inserted.employees).toHaveLength(1200);
  expect(ids.size).toBe(1200);
  expect(ids.get(1200)).toBe(101_199);
});
