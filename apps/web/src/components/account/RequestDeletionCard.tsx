"use client";

import { useState } from "react";

import { toast } from "sonner";
import { Button } from "@/components/Button";
import { MaybeHint } from "@/components/ui/hint";
import { ButtonLoading } from "@/components/ButtonSpinner";
import ConfirmDialog from "@/components/ConfirmDialog";
import { Banner } from "@/components/ui/Banner";
import {
  cancelOwnProfileChangeRequest,
  createOwnProfileChangeRequest,
} from "@/features/account/client";
import { useOwnProfileChangeRequests } from "@/hooks/useOwnProfileChangeRequests";
import { extractErrorMessage } from "@/lib/error-handling";

export const EXIT_USER_VIEW_HINT = "Exit User view to change this.";

/** The request path: a Super Admin reviews it before the account is deleted. */
export function RequestDeletionCard({
  orgId,
  isOrgMember,
  isUserViewActive = false,
}: {
  orgId: string | null;
  isOrgMember: boolean;
  /** A manager looking at the app as a User: this isn't theirs to ask for. */
  isUserViewActive?: boolean;
}) {
  const { requests, putRequest } = useOwnProfileChangeRequests(orgId, isOrgMember);
  const pending =
    requests.find(
      (request) => request.type === "account_deletion" && request.status === "pending",
    ) ?? null;
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  async function sendRequest() {
    if (!orgId) return;
    setConfirming(false);
    setBusy(true);
    try {
      const result = await createOwnProfileChangeRequest({
        orgId,
        type: "account_deletion",
        requestNote: "Account deletion requested from self profile.",
      });
      putRequest(result.request);
      toast.success("Account deletion request sent.");
    } catch (err) {
      toast.error(extractErrorMessage(err, "Couldn't request account deletion. Try again."));
    } finally {
      setBusy(false);
    }
  }

  async function cancelRequest() {
    if (!pending) return;
    setBusy(true);
    try {
      const result = await cancelOwnProfileChangeRequest(pending.id);
      putRequest(result.request);
      toast.success("Account deletion request canceled.");
    } catch (err) {
      toast.error(extractErrorMessage(err, "Couldn't cancel that request. Try again."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section id="profile-delete" aria-labelledby="profile-delete-title" className="dg-card">
      <div className="dg-card-header">
        <h2 id="profile-delete-title" className="dg-card-title">
          Delete account
        </h2>
      </div>
      <div className="dg-card-body">
        {pending ? (
          <Banner
            tone="warning"
            icon="pending"
            action={
              <Button
                type="button"
                onClick={() => cancelRequest()}
                disabled={busy}
                className="dg-btn dg-btn-secondary dg-btn-sm"
              >
                <ButtonLoading loading={busy}>Cancel request</ButtonLoading>
              </Button>
            }
          >
            Your request is waiting for a Super Admin.
          </Banner>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="m-0 min-w-0 flex-1 basis-60 text-[14px] text-[var(--dg-color-text-secondary)]">
              A Super Admin reviews your request before your account is deleted.
            </p>
            <MaybeHint
              content={
                busy
                  ? null
                  : !orgId
                    ? "Available inside an organization"
                    : isUserViewActive
                      ? EXIT_USER_VIEW_HINT
                      : null
              }
            >
              <Button
                type="button"
                onClick={() => setConfirming(true)}
                disabled={busy || !orgId || isUserViewActive}
                className="dg-btn dg-btn-danger dg-btn-sm"
              >
                <ButtonLoading loading={busy}>Request account deletion</ButtonLoading>
              </Button>
            </MaybeHint>
          </div>
        )}
      </div>
      {confirming ? (
        <ConfirmDialog
          title="Request account deletion?"
          message="A Super Admin reviews and approves the request before your account is removed."
          confirmLabel="Request deletion"
          variant="danger"
          onCancel={() => setConfirming(false)}
          onConfirm={() => sendRequest()}
        />
      ) : null}
    </section>
  );
}
