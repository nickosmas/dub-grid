"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/Button";
import { ButtonLoading } from "@/components/ButtonSpinner";
import ConfirmDialog from "@/components/ConfirmDialog";
import { requireCredentialAssurance } from "@/features/account/client";
import { useIsInSandbox, useLogout } from "@/hooks";
import { useStepUpAction } from "@/hooks/useStepUpAction";
import { formatClientErrorMessage } from "@/lib/client-facing";
import * as Sentry from "@/lib/sentry";

const CONFIRM_PHRASE = "DELETE MY ACCOUNT";

/**
 * A super admin deletes their own account without a request: nobody outranks
 * them in the organization. The server still refuses the last super admin,
 * so that rule is stated up front rather than discovered on submit.
 */
export default function DeleteAccountCard() {
  const isInSandbox = useIsInSandbox();
  const { signOut } = useLogout();
  const stepUp = useStepUpAction();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);

  function closeDialog() {
    if (isDeleting) return;
    setConfirmOpen(false);
    setTyped("");
  }

  async function handleDelete() {
    setIsDeleting(true);
    try {
      const completed = await stepUp.run(async (accessToken) => {
        await requireCredentialAssurance(accessToken);
        const res = await fetch("/api/auth/delete-account", {
          method: "DELETE",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({ confirmation: typed }),
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw Object.assign(
            new Error(data?.error || "Couldn't delete your account. Try again."),
            { status: res.status, code: data?.code, method: data?.method },
          );
        }
      });
      if (!completed) return;
      toast.success("Your account was deleted.");
      try {
        signOut({ scope: "local" });
      } catch (signOutErr) {
        Sentry.captureException(signOutErr);
        toast.error("Couldn't sign you out. Refresh the page and try again.");
        setIsDeleting(false);
      }
    } catch (err) {
      toast.error(formatClientErrorMessage(err, "Couldn't delete your account. Try again."));
      setIsDeleting(false);
    } finally {
      if (confirmOpen) setIsDeleting(false);
    }
  }

  return (
    <section id="profile-delete" aria-labelledby="profile-delete-title" className="dg-card">
      <div className="dg-card-header">
        <h2 id="profile-delete-title" className="dg-card-title">
          Delete account
        </h2>
      </div>
      <div className="dg-card-body flex flex-wrap items-center justify-between gap-3">
        <p className="m-0 min-w-0 flex-1 basis-60 text-[14px] text-[var(--dg-color-text-secondary)]">
          Permanently delete your account and leave every organization you belong to. If you&apos;re
          an organization&apos;s only Super Admin, make someone else a Super Admin first.
        </p>
        <Button
          type="button"
          onClick={() => setConfirmOpen(true)}
          disabled={isInSandbox}
          title={
            isInSandbox ? "Deleting your account isn't available in Practice Mode." : undefined
          }
          className="dg-btn dg-btn-danger dg-btn-sm"
        >
          <ButtonLoading loading={isDeleting} spinnerSize={14}>
            Delete account
          </ButtonLoading>
        </Button>
      </div>

      {confirmOpen && !stepUp.dialog && (
        <ConfirmDialog
          title="Delete your account?"
          variant="danger"
          confirmLabel="Delete account"
          isLoading={isDeleting}
          confirmDisabled={typed !== CONFIRM_PHRASE}
          onCancel={closeDialog}
          onConfirm={handleDelete}
          message={
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <span>
                Your account, profile and sessions are removed everywhere. Your name stays on past
                schedules, requests and activity logs. This can't be undone.
              </span>
              <label className="dg-label" htmlFor="delete-account-confirm-input">
                Type <strong>{CONFIRM_PHRASE}</strong> to confirm
              </label>
              <input
                id="delete-account-confirm-input"
                className="dg-input"
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                placeholder={CONFIRM_PHRASE}
                autoComplete="off"
                autoFocus
                disabled={isDeleting}
              />
            </div>
          }
        />
      )}
      {stepUp.dialog}
    </section>
  );
}
