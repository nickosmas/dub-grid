"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/Button";
import ConfirmDialog from "@/components/ConfirmDialog";
import { deleteUnusedAccounts } from "@/features/gridmaster/client";
import { DELETE_ACCOUNTS_LIMIT } from "@/features/gridmaster/deleted-accounts";
import { queryKeys } from "@/lib/query-keys";
import { plural } from "./labels";
import { useTeamAction } from "./useTeamAction";

const REASON_ID = "delete-accounts-reason";

/** Deletes the accounts picked in the list, once a reason is given. */
export function DeleteAccounts({
  chosen,
  terminated,
  automatic,
  onDone,
}: {
  chosen: string[];
  /** The list holds terminated accounts, whose emails stay blocked. */
  terminated: boolean;
  /** Accounts that are due go by themselves. Terminated ones never do. */
  automatic: boolean;
  onDone: () => void;
}) {
  const queryClient = useQueryClient();
  const action = useTeamAction();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const accounts = plural(chosen.length, "account");
  const tooMany = chosen.length > DELETE_ACCOUNTS_LIMIT;

  async function handleDelete() {
    const done = await action.run(
      (accessToken) => deleteUnusedAccounts(chosen, reason.trim(), accessToken),
      ({ deleted, inUse, onHold, failed }) => {
        if (inUse.length > 0) {
          toast.warning(
            `${plural(inUse.length, "account")} can be used again, so we kept ${inUse.length === 1 ? "it" : "them"}.`,
          );
        }
        if (onHold.length > 0) {
          toast.warning(
            `${plural(onHold.length, "account")} on a legal hold, so we kept ${onHold.length === 1 ? "it" : "them"}.`,
          );
        }
        if (failed.length > 0) {
          toast.error(`Couldn't delete ${plural(failed.length, "account")}. Try again.`);
        }
        return deleted.length > 0 ? `${plural(deleted.length, "account")} deleted` : null;
      },
      "Couldn't delete those accounts. Try again.",
    );
    if (!done) return;
    setOpen(false);
    setReason("");
    onDone();
    void queryClient.invalidateQueries({ queryKey: queryKeys.gridmaster.allUsers() });
    void queryClient.invalidateQueries({ queryKey: queryKeys.gridmaster.personAll() });
  }

  return (
    <div className="flex min-h-9 flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <p className="m-0 text-[14px] text-[var(--dg-color-text-muted)]">
        {tooMany
          ? `Select up to ${DELETE_ACCOUNTS_LIMIT} accounts at a time.`
          : chosen.length > 0
            ? `${accounts} selected`
            : automatic && !terminated
              ? "Accounts are deleted automatically once they are due. Select any to delete them now."
              : "Nothing here is deleted automatically. Select accounts to delete them."}
      </p>
      {chosen.length > 0 ? (
        <Button
          className="dg-btn dg-btn-danger"
          disabled={tooMany || action.busy}
          onClick={() => setOpen(true)}
        >
          Delete {accounts}
        </Button>
      ) : null}
      {open && !action.stepUpDialog ? (
        <ConfirmDialog
          title={`Delete ${accounts}?`}
          variant="danger"
          message={
            <div className="flex flex-col gap-4">
              <p className="m-0">This can&apos;t be undone.</p>
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor={REASON_ID}
                  className="text-[13px] font-medium text-[var(--dg-color-text-secondary)]"
                >
                  Reason
                </label>
                <textarea
                  id={REASON_ID}
                  className="dg-input dg-input-multiline mt-0! resize-y"
                  rows={2}
                  maxLength={500}
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                />
              </div>
            </div>
          }
          summary={{
            points: [
              `We email ${chosen.length === 1 ? "them" : "each person"} that the account was deleted.`,
              "Their name, email and history stay under Deleted.",
              "Organizations still see their past staff and who made each change.",
              terminated
                ? `${chosen.length === 1 ? "Their email stays" : "Their emails stay"} blocked.`
                : `${chosen.length === 1 ? "Their email" : "Their emails"} can be invited again.`,
            ],
          }}
          confirmLabel={`Delete ${accounts}`}
          confirmDisabled={reason.trim() === ""}
          isLoading={action.busy}
          onConfirm={handleDelete}
          onCancel={() => setOpen(false)}
        />
      ) : null}
      {action.stepUpDialog}
    </div>
  );
}
