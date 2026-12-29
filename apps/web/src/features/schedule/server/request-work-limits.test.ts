import { expect, it, vi } from "vitest";
import { cappedRowsClient } from "@/__tests__/helpers/capped-rows";

vi.mock("server-only", () => ({}));
vi.mock("@dubgrid/data-access", () => ({ fetchPublishedMobileScheduleRows: async () => [] }));
vi.mock("@/lib/server/schedule-context", () => ({
  fetchAssignmentContext: async () => ({ assignments: [], shiftCategories: [] }),
}));

import { loadRequestsWorkLimits } from "./request-work-limits";

it("checks more requests and people than one id filter can hold", async () => {
  const state = {
    kind: "worked",
    segments: [{ shiftId: 1, jobId: 1, position: 0 }],
    absenceTypeId: null,
    customStartTime: null,
    customEndTime: null,
    seriesId: null,
    fromRecurring: false,
  };
  const requests = Array.from({ length: 400 }, (_, i) => ({
    id: `req-${i}`,
    type: "pickup",
    status: "pending_approval",
    requester_emp_id: `giver-${i}`,
    requester_shift_date: "2026-12-10",
    requester_state: state,
    target_emp_id: `taker-${i}`,
    target_shift_date: null,
    target_state: null,
  }));
  const { client } = cappedRowsClient({ shift_requests: requests, employees: [] });

  const limits = await loadRequestsWorkLimits(
    client,
    "org-1",
    requests.map((request) => request.id),
  );

  expect(limits.size).toBe(400);
});
