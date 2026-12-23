"use client";

import { useState } from "react";
import { describeShiftRequestMark, describeShiftRequestNoteRecipients } from "@dubgrid/domain";
import { PencilLine } from "lucide-react";
import ConfirmDialog from "@/components/ConfirmDialog";
import {
  ApprovalDraftWarning,
  hasApprovalWarning,
  loadApprovalDraftWarning,
  NO_APPROVAL_WARNING,
  type ApprovalWarningContent,
} from "@/components/shift-requests/approval-draft-warning";
import { Button } from "@/components/Button";
import { RequestFace } from "@/components/shift-requests/RequestFace";
import type { AvatarPerson } from "@/components/ui/person-avatar";
import type { ShiftRequest } from "@/types";
import { FootLink, IconTile, RowList, TeamCard, TileRow } from "./TeamParts";
import { describeRequestMeta, describeRequestTitle, describeUnpublished } from "./teamModel";

const SHOWN = 5;

interface PendingAnswer {
  approve: boolean;
  warning: ApprovalWarningContent;
}

function RequestRow({
  request,
  shiftName,
  areaName,
  person,
  orgId,
  currentEmpId,
  onResolve,
}: {
  request: ShiftRequest;
  shiftName: string;
  areaName: string | null;
  person: AvatarPerson;
  orgId: string;
  currentEmpId: string | null;
  onResolve?: (id: string, approved: boolean, note?: string) => Promise<boolean>;
}) {
  const [pending, setPending] = useState<PendingAnswer | null>(null);
  // One optional note to the people on the request, as on the requests board.
  const [note, setNote] = useState("");
  const [running, setRunning] = useState(false);
  const title = describeRequestTitle(request);
  const meta = describeRequestMeta(request.requesterShiftDate, shiftName, areaName);
  const notePlaceholder = `Note to ${describeShiftRequestNoteRecipients(request)}? (Optional)`;

  async function ask(approve: boolean) {
    const warning = approve
      ? await loadApprovalDraftWarning(orgId, request, currentEmpId)
      : NO_APPROVAL_WARNING;
    setNote("");
    setPending({ approve, warning });
  }

  async function answer() {
    if (!pending || running || !onResolve) return;
    setRunning(true);
    try {
      await onResolve(request.id, pending.approve, note.trim() || undefined);
      setPending(null);
    } finally {
      setRunning(false);
    }
  }

  return (
    <>
      {pending ? (
        <ConfirmDialog
          title={`${pending.approve ? "Approve" : "Decline"} ${title}?`}
          message={
            <>
              {hasApprovalWarning(pending.warning) ? (
                <ApprovalDraftWarning warning={pending.warning} />
              ) : (
                meta
              )}
              <textarea
                aria-label={notePlaceholder}
                className="dg-input dg-input-multiline"
                maxLength={500}
                placeholder={notePlaceholder}
                value={note}
                onChange={(event) => setNote(event.target.value)}
              />
            </>
          }
          hasUnsavedChanges={note.trim() !== ""}
          confirmLabel={pending.approve ? "Approve" : "Decline"}
          variant={hasApprovalWarning(pending.warning) ? "warning" : "info"}
          isLoading={running}
          onCancel={() => {
            if (!running) setPending(null);
          }}
          onConfirm={() => answer()}
        />
      ) : null}
      <TileRow
        lead={
          <RequestFace
            person={{ ...person, name: request.requesterName }}
            mark={describeShiftRequestMark(request)}
            size={36}
          />
        }
        title={title}
        meta={meta}
        href={onResolve ? undefined : `/schedule?requests=approval`}
        ariaLabel={`${title}, ${meta}`}
        end={
          onResolve ? (
            <span style={{ display: "flex", flexShrink: 0, gap: 6 }}>
              <Button
                type="button"
                className="dg-btn dg-btn-secondary"
                disabled={running}
                onClick={() => ask(true)}
                aria-label={`Approve ${title}`}
              >
                Approve
              </Button>
              <Button
                type="button"
                className="dg-btn dg-btn-ghost"
                disabled={running}
                onClick={() => ask(false)}
                aria-label={`Decline ${title}`}
              >
                Decline
              </Button>
            </span>
          ) : null
        }
      />
    </>
  );
}

/**
 * What waits on a manager: each request to answer, the day first, then any
 * changes not published. Short shifts have their own card. Nothing when
 * nothing waits.
 */
export default function TeamNeedsYouCard({
  requests,
  draftTotal,
  orgId,
  currentEmpId,
  shiftNameOf,
  areaNameOf,
  personOf,
  onResolve,
}: {
  requests: ShiftRequest[];
  draftTotal: number;
  orgId: string;
  currentEmpId: string | null;
  shiftNameOf: (request: ShiftRequest) => string;
  areaNameOf: (focusAreaId: number | null) => string | null;
  personOf: (empId: string) => AvatarPerson;
  onResolve?: (id: string, approved: boolean, note?: string) => Promise<boolean>;
}) {
  const unpublished = describeUnpublished(draftTotal);
  const count = requests.length + (unpublished ? 1 : 0);
  if (count === 0) return null;
  const shown = requests.slice(0, SHOWN);
  const shownCount = shown.length + (unpublished ? 1 : 0);
  const countLabel = shownCount < count ? `${shownCount} of ${count}` : String(count);
  return (
    <TeamCard title="Needs you" count={countLabel} testId="team-needs-you">
      <RowList>
        {shown.map((request) => (
          <RequestRow
            key={request.id}
            request={request}
            shiftName={shiftNameOf(request)}
            areaName={areaNameOf(request.requesterFocusAreaId)}
            person={personOf(request.requesterEmpId)}
            orgId={orgId}
            currentEmpId={currentEmpId}
            onResolve={onResolve}
          />
        ))}
        {unpublished ? (
          <TileRow
            lead={
              <IconTile tone="gray">
                <PencilLine size={17} strokeWidth={2} />
              </IconTile>
            }
            title={unpublished}
            meta="Staff see them once they're published"
            end={<FootLink href="/schedule">Review and publish</FootLink>}
          />
        ) : null}
      </RowList>
      {requests.length > SHOWN ? (
        <div style={{ padding: "8px 0 6px" }}>
          <FootLink href="/schedule?requests=approval">See all</FootLink>
        </div>
      ) : null}
    </TeamCard>
  );
}
