"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/Button";
import ConfirmDialog from "@/components/ConfirmDialog";
import { Banner } from "@/components/ui/Banner";
import {
  downloadHoldRecords,
  endLegalHold,
  fetchLegalHolds,
  startLegalHold,
} from "@/features/gridmaster/client";
import {
  HOLD_REASON_LIMIT,
  type HoldSubject,
  type LegalHold,
} from "@/features/gridmaster/legal-holds";
import { formatClientErrorMessage } from "@/lib/client-facing";
import { queryKeys } from "@/lib/query-keys";
import { formatDay } from "../person/person-format";
import { todayIso } from "./labels";
import { FactRow, PortalCard, PortalEmptyRow } from "./PortalCard";
import { useTeamAction } from "./useTeamAction";

const REASON_ID = "legal-hold-reason";
const small = "dg-btn dg-btn-secondary dg-btn-sm";

const by = (name: string | null) => (name ? ` by ${name}` : "");

function saveRecords(records: Blob) {
  const url = URL.createObjectURL(records);
  const link = document.createElement("a");
  link.href = url;
  link.download = `dubgrid-legal-hold-${todayIso()}.zip`;
  link.click();
  URL.revokeObjectURL(url);
}

/** Keeps a person's or organization's records while a legal case or investigation is open. */
export function LegalHoldCard({ about, name }: { about: HoldSubject; name: string }) {
  const queryClient = useQueryClient();
  const action = useTeamAction();
  const [dialog, setDialog] = useState<"start" | LegalHold | null>(null);
  const [reason, setReason] = useState("");
  const id = "userId" in about ? about.userId : about.orgId;
  const query = useQuery({
    queryKey: queryKeys.gridmaster.legalHolds(id),
    queryFn: () => fetchLegalHolds(about).then(({ holds }) => holds),
  });
  const holds = query.data ?? [];
  const open = holds.some(({ endedAt }) => endedAt === null);

  async function run(
    call: (accessToken: string) => Promise<unknown>,
    success: string,
    failure: string,
  ) {
    if (!(await action.run(call, success, failure))) return;
    setDialog(null);
    setReason("");
    void queryClient.invalidateQueries({ queryKey: queryKeys.gridmaster.legalHoldsAll() });
  }

  function confirmDialog() {
    if (!dialog || action.stepUpDialog) return null;
    const shared = { isLoading: action.busy, onCancel: () => setDialog(null) };
    if (dialog === "start") {
      return (
        <ConfirmDialog
          {...shared}
          title={`Start a legal hold on ${name}?`}
          variant="info"
          message={
            <div className="flex flex-col gap-4">
              <p className="m-0">
                Use this for an open legal case or investigation. Their records are kept and
                can&apos;t be deleted until you end it. They aren&apos;t told.
              </p>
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
                  maxLength={HOLD_REASON_LIMIT}
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                />
              </div>
            </div>
          }
          confirmLabel="Start legal hold"
          confirmDisabled={reason.trim() === ""}
          onConfirm={() =>
            run(
              (token) => startLegalHold(about, reason.trim(), token),
              "Legal hold started",
              "Couldn't start that legal hold. Try again.",
            )
          }
        />
      );
    }
    return (
      <ConfirmDialog
        {...shared}
        title={`End the legal hold on ${name}?`}
        variant="warning"
        message="Anything past its time limit is removed and can't be restored."
        confirmLabel="End legal hold"
        onConfirm={() =>
          run(
            (token) => endLegalHold(dialog.id, token),
            "Legal hold ended",
            "Couldn't end that legal hold. Try again.",
          )
        }
      />
    );
  }

  return (
    <PortalCard
      title="Legal hold"
      actions={
        open || !query.data ? null : (
          <Button className={small} onClick={() => setDialog("start")}>
            Start legal hold
          </Button>
        )
      }
    >
      {query.error ? (
        <Banner tone="danger">
          {formatClientErrorMessage(query.error, "Couldn't load the legal holds.")}
        </Banner>
      ) : holds.length === 0 ? (
        <PortalEmptyRow>{query.isLoading ? "Loading" : "None"}</PortalEmptyRow>
      ) : (
        holds.map((hold) => (
          <FactRow
            key={hold.id}
            label={hold.endedAt ? "Ended" : "On hold"}
            tone={hold.endedAt ? "neutral" : "warning"}
            actions={
              hold.endedAt ? null : (
                <>
                  <Button
                    className={small}
                    disabled={action.busy}
                    onClick={() =>
                      run(
                        async (token) => saveRecords(await downloadHoldRecords(hold.id, token)),
                        "Records downloaded",
                        "Couldn't prepare those records. Try again.",
                      )
                    }
                  >
                    Download records
                  </Button>
                  <Button className={small} disabled={action.busy} onClick={() => setDialog(hold)}>
                    End legal hold
                  </Button>
                </>
              )
            }
          >
            {hold.reason}
            <span className="block text-[13px] text-[var(--dg-color-text-muted)]">
              Started {formatDay(hold.startedAt)}
              {by(hold.startedBy)}
              {hold.endedAt ? `. Ended ${formatDay(hold.endedAt)}${by(hold.endedBy)}` : ""}
            </span>
          </FactRow>
        ))
      )}
      {confirmDialog()}
      {action.stepUpDialog}
    </PortalCard>
  );
}
