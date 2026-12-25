import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

const { settleShiftRequestAfterTransition, loadRequestWorkLimits } = vi.hoisted(() => ({
  settleShiftRequestAfterTransition: vi.fn(),
  loadRequestWorkLimits: vi.fn(),
}));

vi.mock("@dubgrid/data-access", () => ({ settleShiftRequestAfterTransition }));
vi.mock("./request-work-limits", () => ({ loadRequestWorkLimits }));

import { settleShiftRequest, waitReasonForStaff } from "./settle-shift-request";

const NOTE = "Auto-approved: pickups and swaps need no approval";

function setup({
  needsApproval = false,
  type = "pickup",
  outcome = "finalized" as string | null,
  rpcError = null as { message: string } | null,
} = {}) {
  const rows: Record<string, unknown> = {
    organizations: { requests_need_approval: needsApproval },
    shift_requests: { type },
  };
  const rpc = vi.fn(async () => ({ data: outcome, error: rpcError }));
  const from = vi.fn((table: string) => {
    const builder = {
      select: vi.fn(() => builder),
      eq: vi.fn(() => builder),
      maybeSingle: vi.fn(async () => ({ data: rows[table], error: null })),
    };
    return builder;
  });
  const serviceClient = { from, rpc } as unknown as SupabaseClient;
  const settle = (impersonating = false) =>
    settleShiftRequest({
      userClient: {} as SupabaseClient,
      serviceClient,
      requestId: "request-1",
      orgId: "org-1",
      impersonating,
    });
  return { settle, rpc, from };
}

describe("settleShiftRequest", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    settleShiftRequestAfterTransition.mockResolvedValue({
      autoApproved: false,
      reason: "no_approver",
    });
    loadRequestWorkLimits.mockResolvedValue([]);
  });

  it("waits for a manager where approval is required", async () => {
    const { settle, rpc } = setup({ needsApproval: true });
    await expect(settle()).resolves.toEqual({ autoApproved: false, reason: "no_approver" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("puts a pickup on the schedule with nobody approving it", async () => {
    const { settle, rpc } = setup();
    await expect(settle()).resolves.toEqual({
      autoApproved: true,
      approverUserId: null,
      adminNote: NOTE,
    });
    expect(rpc).toHaveBeenCalledWith("finalize_shift_request_without_approval", {
      p_org_id: "org-1",
      p_request_id: "request-1",
      p_note: NOTE,
    });
  });

  it("leaves an approver's own approval as it is", async () => {
    settleShiftRequestAfterTransition.mockResolvedValue({
      autoApproved: true,
      approverUserId: "u",
      adminNote: "n",
    });
    const { settle, from } = setup();
    await expect(settle()).resolves.toMatchObject({ approverUserId: "u" });
    expect(from).not.toHaveBeenCalled();
  });

  it("keeps a call-off waiting", async () => {
    const { settle, rpc } = setup({ type: "calloff" });
    await expect(settle()).resolves.toMatchObject({ reason: "no_approver" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("keeps someone going past a work limit waiting, and may tell them so", async () => {
    loadRequestWorkLimits.mockResolvedValue([{ name: "Kevin Donovan" }]);
    const { settle, rpc } = setup();
    const outcome = await settle();
    expect(outcome).toEqual({ autoApproved: false, reason: "work_limits" });
    expect(waitReasonForStaff(outcome)).toBe("work_limits");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("keeps a day with unpublished changes waiting, without telling staff why", async () => {
    const { settle } = setup({ outcome: "unpublished_changes" });
    const outcome = await settle();
    expect(outcome).toEqual({ autoApproved: false, reason: "unpublished_changes" });
    expect(waitReasonForStaff(outcome)).toBeNull();
  });

  it("does nothing for a Gridmaster impersonating a member", async () => {
    const { settle, from } = setup();
    await expect(settle(true)).resolves.toMatchObject({ reason: "no_approver" });
    expect(from).not.toHaveBeenCalled();
  });

  it("leaves the request waiting when hours can't be read or the database refuses", async () => {
    loadRequestWorkLimits.mockRejectedValueOnce(new Error("timeout"));
    const failed = setup();
    await expect(failed.settle()).resolves.toEqual({
      autoApproved: false,
      reason: "error",
      error: "timeout",
    });
    expect(failed.rpc).not.toHaveBeenCalled();

    const refused = setup({ rpcError: { message: "Cannot approve: overlap" } });
    await expect(refused.settle()).resolves.toMatchObject({
      reason: "error",
      error: "Cannot approve: overlap",
    });
  });
});
