import "server-only";
import { NO_APPROVAL_NEEDED_NOTE, type ShiftRequestWaitReason } from "@dubgrid/domain";
import {
  settleShiftRequestAfterTransition,
  type SettleShiftRequestAfterTransition,
  type ShiftRequestSettlement,
} from "@dubgrid/data-access";
import { orgDb } from "@/lib/db/org-db";
import { loadRequestWorkLimits } from "./request-work-limits";

export type ShiftRequestOutcome =
  | ShiftRequestSettlement
  /** Approval isn't required here, but this one still goes to a manager. */
  | { autoApproved: false; reason: "work_limits" | "unpublished_changes" }
  /** Went on the schedule with nobody approving it. */
  | { autoApproved: true; approverUserId: null; adminNote: string };

type SettleShiftRequestInput = Parameters<SettleShiftRequestAfterTransition>[0] & {
  orgId: string;
  /** A Gridmaster impersonating a member never puts anything on the schedule this way. */
  impersonating?: boolean;
};

/**
 * Settles a request that just started waiting for a manager: on the spot when
 * an approver is party to it, or when the organization doesn't require
 * approval for pickups and swaps. Hours are counted here because the database
 * can't, so the function that skips approval answers only the server. Never
 * throws: any failure leaves the request waiting for a manager.
 */
export async function settleShiftRequest({
  userClient,
  serviceClient,
  requestId,
  orgId,
  impersonating = false,
}: SettleShiftRequestInput): Promise<ShiftRequestOutcome> {
  const settlement = await settleShiftRequestAfterTransition({
    userClient,
    serviceClient,
    requestId,
  });
  if (settlement.autoApproved || settlement.reason !== "no_approver" || impersonating) {
    return settlement;
  }

  try {
    const { data: organization, error: organizationError } = await serviceClient
      .from("organizations")
      .select("requests_need_approval")
      .eq("id", orgId)
      .maybeSingle();
    if (organizationError) throw organizationError;
    if (organization?.requests_need_approval !== false) return settlement;

    const { data: request, error: requestError } = await orgDb(serviceClient, orgId)
      .query("shift_requests", (rows) => rows.select("type"))
      .eq("id", requestId)
      .maybeSingle();
    if (requestError) throw requestError;
    if (request?.type !== "pickup" && request?.type !== "swap") return settlement;

    const overLimit = await loadRequestWorkLimits(serviceClient, orgId, requestId);
    if (overLimit.length > 0) return { autoApproved: false, reason: "work_limits" };

    const { data: outcome, error } = await serviceClient.rpc(
      "finalize_shift_request_without_approval",
      { p_org_id: orgId, p_request_id: requestId, p_note: NO_APPROVAL_NEEDED_NOTE },
    );
    if (error) throw error;
    if (outcome === "finalized") {
      return { autoApproved: true, approverUserId: null, adminNote: NO_APPROVAL_NEEDED_NOTE };
    }
    return outcome === "unpublished_changes"
      ? { autoApproved: false, reason: "unpublished_changes" }
      : settlement;
  } catch (error) {
    const message =
      error && typeof error === "object" && "message" in error ? String(error.message) : "unknown";
    return { autoApproved: false, reason: "error", error: message };
  }
}

/** Why it waits, as the person who claimed or accepted may hear it: never that a day has drafts. */
export function waitReasonForStaff(outcome: ShiftRequestOutcome): ShiftRequestWaitReason | null {
  return !outcome.autoApproved && outcome.reason === "work_limits" ? "work_limits" : null;
}
