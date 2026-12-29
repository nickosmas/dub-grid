"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/Button";
import { Banner } from "@/components/ui/Banner";
import ConfirmDialog from "@/components/ConfirmDialog";
import CalendarDatePicker from "@/components/ui/calendar-date-picker";
import { SpanTabs } from "@/components/ui/span-tabs";
import {
  closeDataRequest,
  downloadDataCopy,
  erasePersonData,
  fetchDataRequests,
  recordDataRequest,
} from "@/features/gridmaster/client";
import {
  DATA_REQUEST_KINDS,
  daysUntilDue,
  describeDue,
  type DataRequest,
  type DataRequestKind,
} from "@/features/gridmaster/data-requests";
import { formatClientErrorMessage } from "@/lib/client-facing";
import { queryKeys } from "@/lib/query-keys";
import { todayIso } from "../portal/labels";
import { usePortal } from "../portal/navigation";
import { FactRow, PortalCard, PortalEmptyRow } from "../portal/PortalCard";
import { useTeamAction } from "../portal/useTeamAction";
import { formatDay } from "./person-format";

const NOTE_ID = "data-request-note";
const small = "dg-btn dg-btn-secondary dg-btn-sm";
type Dialog = { is: "record" } | { is: "sent" | "refuse" | "erase"; request: DataRequest } | null;

function saveFile(copy: { exported_at: string }) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(copy, null, 2)], { type: "application/json" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = `dubgrid-data-export-${copy.exported_at.slice(0, 10)}.json`;
  link.click();
  URL.revokeObjectURL(url);
}

function describeClosed(request: DataRequest): string {
  const day = request.closedAt ? formatDay(request.closedAt) : "";
  if (request.status === "refused") return `Turned down ${day}`;
  return request.kind === "copy" ? `Sent ${day}` : `Deleted ${day}`;
}

/** What someone asked us to do with their data, and doing it. */
export function PersonDataRequests({
  userId,
  name,
  erased,
  onChanged,
}: {
  userId: string;
  name: string;
  /** Their data is already gone, so there is nothing left to ask for. */
  erased: boolean;
  onChanged: () => void;
}) {
  const { go } = usePortal();
  const queryClient = useQueryClient();
  const action = useTeamAction();
  const [dialog, setDialog] = useState<Dialog>(null);
  const [kind, setKind] = useState<DataRequestKind>("copy");
  const [requestedOn, setRequestedOn] = useState(todayIso);
  const [note, setNote] = useState("");
  const query = useQuery({
    queryKey: queryKeys.gridmaster.dataRequests(userId),
    queryFn: () => fetchDataRequests(userId).then(({ requests }) => requests),
  });
  const requests = query.data ?? [];
  const today = todayIso();
  const close = () => setDialog(null);

  async function run<Result>(
    call: (accessToken: string) => Promise<Result>,
    success: string | ((result: Result) => string | null),
    failure: string,
  ) {
    const done = await action.run(call, success, failure);
    if (!done) return false;
    setDialog(null);
    setNote("");
    void queryClient.invalidateQueries({ queryKey: queryKeys.gridmaster.dataRequestsAll() });
    return true;
  }

  async function handleErase(request: DataRequest) {
    const done = await run(
      (token) => erasePersonData(request.id, token),
      "Their data is deleted",
      "Couldn't delete their data. Try again.",
    );
    if (!done) return;
    void queryClient.invalidateQueries({ queryKey: queryKeys.gridmaster.allUsers() });
    onChanged();
    go({ page: "people" });
  }

  function confirmDialog() {
    if (!dialog || action.stepUpDialog) return null;
    const shared = { isLoading: action.busy, onCancel: close };
    if (dialog.is === "record") {
      return (
        <ConfirmDialog
          {...shared}
          title="Record a data request"
          variant="info"
          message={
            <div className="flex flex-col gap-4">
              <p className="m-0">
                Check that {name} asked from their own email. It&apos;s due 30 days after they
                asked.
              </p>
              <SpanTabs<DataRequestKind>
                aria-label="What they asked for"
                className="w-full [&>button]:flex-1"
                items={[
                  { value: "copy", label: "A copy" },
                  { value: "erase", label: "Deletion" },
                ]}
                value={kind}
                onChange={setKind}
              />
              <div className="flex flex-col gap-1.5">
                <span className="text-[13px] font-medium text-[var(--dg-color-text-secondary)]">
                  Asked on
                </span>
                <CalendarDatePicker
                  label="Asked on"
                  value={requestedOn}
                  maxDate={today}
                  allowClear={false}
                  onChange={setRequestedOn}
                />
              </div>
            </div>
          }
          confirmLabel="Record request"
          onConfirm={() =>
            run(
              (token) => recordDataRequest({ kind, userId, requestedOn }, token),
              "Request recorded",
              "Couldn't record that request. Try again.",
            )
          }
        />
      );
    }
    const { request } = dialog;
    if (dialog.is === "sent") {
      return (
        <ConfirmDialog
          {...shared}
          title={`Did you send ${name} their copy?`}
          variant="info"
          message={request.email ? `Email it to ${request.email} only.` : undefined}
          confirmLabel="Mark as sent"
          onConfirm={() =>
            run(
              (token) => closeDataRequest(request.id, { status: "done" }, token),
              "Request closed",
              "Couldn't close that request. Try again.",
            )
          }
        />
      );
    }
    if (dialog.is === "refuse") {
      return (
        <ConfirmDialog
          {...shared}
          title="Turn down this request?"
          variant="warning"
          message={
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor={NOTE_ID}
                className="text-[13px] font-medium text-[var(--dg-color-text-secondary)]"
              >
                Reason
              </label>
              <textarea
                id={NOTE_ID}
                className="dg-input dg-input-multiline mt-0! resize-y"
                rows={2}
                maxLength={500}
                value={note}
                onChange={(event) => setNote(event.target.value)}
              />
            </div>
          }
          confirmLabel="Turn down"
          confirmDisabled={note.trim() === ""}
          onConfirm={() =>
            run(
              (token) =>
                closeDataRequest(request.id, { status: "refused", note: note.trim() }, token),
              "Request closed",
              "Couldn't close that request. Try again.",
            )
          }
        />
      );
    }
    return (
      <ConfirmDialog
        {...shared}
        title={`Delete ${name}'s data?`}
        variant="danger"
        message="This can't be undone."
        summary={{
          points: [
            "Their account, email, phone and contact notes are gone for good.",
            "Their name stays on past schedules, requests and activity logs.",
            "We email them that the account was deleted.",
          ],
        }}
        confirmLabel="Delete data"
        onConfirm={() => handleErase(request)}
      />
    );
  }

  const bothOpen = (["copy", "erase"] as const).every((wanted) =>
    requests.some((request) => request.kind === wanted && request.status === "open"),
  );
  return (
    <PortalCard
      title="Data requests"
      actions={
        erased || bothOpen ? null : (
          <Button
            className={small}
            onClick={() => {
              setRequestedOn(todayIso());
              setDialog({ is: "record" });
            }}
          >
            Record request
          </Button>
        )
      }
    >
      {query.error ? (
        <Banner tone="danger">
          {formatClientErrorMessage(query.error, "Couldn't load their data requests.")}
        </Banner>
      ) : requests.length === 0 ? (
        <PortalEmptyRow>
          {query.isLoading ? "Loading" : "They haven't asked for a copy or deletion."}
        </PortalEmptyRow>
      ) : (
        requests.map((request) => {
          const open = request.status === "open";
          return (
            <FactRow
              key={request.id}
              label={DATA_REQUEST_KINDS[request.kind]}
              tone={open && daysUntilDue(request.dueOn, today) <= 7 ? "warning" : "neutral"}
              actions={
                open ? (
                  <>
                    {request.kind === "copy" ? (
                      <Button
                        className={small}
                        disabled={action.busy}
                        onClick={() =>
                          run(
                            async (token) => saveFile(await downloadDataCopy(request.id, token)),
                            "Copy downloaded",
                            "Couldn't make that copy. Try again.",
                          )
                        }
                      >
                        Download copy
                      </Button>
                    ) : (
                      <Button
                        className="dg-btn dg-btn-danger dg-btn-sm"
                        disabled={action.busy}
                        onClick={() => setDialog({ is: "erase", request })}
                      >
                        Delete data
                      </Button>
                    )}
                    {request.kind === "copy" && request.copiedAt ? (
                      <Button className={small} onClick={() => setDialog({ is: "sent", request })}>
                        Mark as sent
                      </Button>
                    ) : null}
                    <Button className={small} onClick={() => setDialog({ is: "refuse", request })}>
                      Turn down
                    </Button>
                  </>
                ) : null
              }
            >
              {open ? describeDue(request.dueOn, today) : describeClosed(request)}
              <span className="block text-[13px] text-[var(--dg-color-text-muted)]">
                Asked {formatDay(request.requestedOn)}
                {request.note ? `. ${request.note}` : ""}
              </span>
            </FactRow>
          );
        })
      )}
      {confirmDialog()}
      {action.stepUpDialog}
    </PortalCard>
  );
}
