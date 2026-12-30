"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/Button";
import { ButtonLoading } from "@/components/ButtonSpinner";
import ConfirmDialog from "@/components/ConfirmDialog";
import CustomSelect from "@/components/CustomSelect";
import Modal from "@/components/Modal";
import { Banner } from "@/components/ui/Banner";
import CalendarDatePicker from "@/components/ui/calendar-date-picker";
import { PersonAvatar } from "@/components/ui/person-avatar";
import {
  addNote,
  changeNote,
  deleteNote,
  fetchNotes,
  finishFollowUp,
} from "@/features/gridmaster/client";
import { daysUntilDue, describeDue } from "@/features/gridmaster/data-requests";
import {
  canUseNotes,
  NOTE_LIMIT,
  type NoteAbout,
  type NoteInput,
  type PlatformNote,
  type TeamName,
} from "@/features/gridmaster/notes";
import { useUnsavedChangesPrompt } from "@/components/ui/use-unsaved-changes-prompt";
import { formatClientErrorMessage } from "@/lib/client-facing";
import { queryKeys } from "@/lib/query-keys";
import { formatDay, formatMoment } from "../person/person-format";
import { todayIso } from "./labels";
import { usePortal } from "./navigation";
import { PortalCard, PortalEmptyRow, PortalLoadingRows } from "./PortalCard";

const BODY_ID = "private-note";
const NOBODY = "";
const small = "dg-btn dg-btn-secondary dg-btn-sm";

function NoteEditor({
  note,
  team,
  saving,
  onSave,
  onClose,
}: {
  note: PlatformNote | null;
  team: TeamName[];
  saving: boolean;
  onSave: (note: NoteInput) => void;
  onClose: () => void;
}) {
  const { currentUserId } = usePortal();
  const before = note?.followUp;
  const [body, setBody] = useState(note?.body ?? "");
  const [holder, setHolder] = useState(before?.assignedTo.id ?? NOBODY);
  const [dueOn, setDueOn] = useState(before?.dueOn ?? "");
  const today = todayIso();
  // Someone who left the team still shows as who had it.
  const people =
    before && !team.some(({ id }) => id === before.assignedTo.id)
      ? [before.assignedTo, ...team]
      : team;
  const { requestClose, unsavedChangesDialog } = useUnsavedChangesPrompt({
    hasUnsavedChanges:
      body !== (note?.body ?? "") ||
      holder !== (before?.assignedTo.id ?? NOBODY) ||
      dueOn !== (before?.dueOn ?? ""),
    onDiscard: onClose,
  });
  const handleClose = () => {
    if (!saving && requestClose()) onClose();
  };
  const ready = body.trim() !== "" && (holder === NOBODY || dueOn !== "");

  return (
    <>
      <Modal
        title={note ? "Change note" : "Add note"}
        subtitle="Only the DubGrid team can see it."
        onClose={onClose}
        onRequestClose={() => !saving && requestClose()}
        footer={
          <div className="flex justify-end gap-2">
            <Button className="dg-btn dg-btn-secondary" onClick={handleClose}>
              Cancel
            </Button>
            <Button
              className="dg-btn dg-btn-primary"
              disabled={!ready || saving}
              onClick={() =>
                onSave({
                  body: body.trim(),
                  followUp: holder === NOBODY ? null : { assignedTo: holder, dueOn },
                })
              }
            >
              <ButtonLoading loading={saving}>Save</ButtonLoading>
            </Button>
          </div>
        }
      >
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={BODY_ID} className="dg-label">
              Note
            </label>
            <textarea
              id={BODY_ID}
              className="dg-input dg-input-multiline mt-0! resize-y"
              rows={4}
              maxLength={NOTE_LIMIT}
              value={body}
              onChange={(event) => setBody(event.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="dg-label">Who follows up</span>
            <CustomSelect
              ariaLabel="Who follows up"
              value={holder}
              options={[
                { value: NOBODY, label: "Nobody" },
                ...people.map(({ id, name }) => ({
                  value: id,
                  label: id === currentUserId ? "You" : name,
                })),
              ]}
              style={{ width: "100%" }}
              onChange={(next) => {
                setHolder(next);
                if (next === NOBODY) setDueOn("");
              }}
            />
          </div>
          {holder === NOBODY ? null : (
            <div className="flex flex-col gap-1.5">
              <span className="dg-label">By</span>
              <CalendarDatePicker
                label="By"
                value={dueOn}
                minDate={dueOn && dueOn < today ? dueOn : today}
                allowClear={false}
                onChange={setDueOn}
              />
            </div>
          )}
        </div>
      </Modal>
      {unsavedChangesDialog}
    </>
  );
}

function NoteRow({
  note,
  busy,
  onDone,
  onChange,
  onDelete,
}: {
  note: PlatformNote;
  busy: boolean;
  onDone: () => void;
  onChange: () => void;
  onDelete: () => void;
}) {
  const { currentUserId } = usePortal();
  const { followUp, createdBy } = note;
  const nameOf = ({ id, name }: TeamName) => (id === currentUserId ? "You" : name);
  const open = followUp && !followUp.doneAt;
  const today = todayIso();
  return (
    <div className="flex gap-3.5 px-5 py-3.5">
      <PersonAvatar
        person={{ id: createdBy.id, userId: createdBy.id }}
        name={createdBy.name}
        size={28}
      />
      <div className="min-w-0 flex-1">
        <p className="m-0 text-[13px] text-[var(--dg-color-text-muted)]">
          {nameOf(createdBy)}, {formatMoment(note.createdAt)}
        </p>
        <p className="m-0 mt-1 text-[14px] break-words whitespace-pre-wrap text-[var(--dg-color-text-primary)]">
          {note.body}
        </p>
        {followUp ? (
          <p
            className={`dg-tabular-nums m-0 mt-1.5 text-[13px] ${
              open && daysUntilDue(followUp.dueOn, today) <= 0
                ? "text-[var(--dg-color-warning-text)]"
                : "text-[var(--dg-color-text-muted)]"
            }`}
          >
            {open
              ? `${nameOf(followUp.assignedTo)} to follow up. ${describeDue(followUp.dueOn, today)}.`
              : `Followed up ${formatDay(followUp.doneAt!)}.`}
          </p>
        ) : null}
        {open || note.canChange ? (
          <div className="mt-2.5 flex flex-wrap gap-2">
            {open ? (
              <Button className={small} disabled={busy} onClick={onDone}>
                Mark as done
              </Button>
            ) : null}
            {note.canChange ? (
              <Button className="dg-btn dg-btn-ghost dg-btn-sm" disabled={busy} onClick={onChange}>
                Change
              </Button>
            ) : null}
            {note.canDelete ? (
              <Button className="dg-btn dg-btn-ghost dg-btn-sm" disabled={busy} onClick={onDelete}>
                Delete
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** What the DubGrid team wrote about one organization or person, for itself only. */
export function PortalNotes({ about }: { about: NoteAbout }) {
  const { access } = usePortal();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<PlatformNote | "new" | null>(null);
  const [deleting, setDeleting] = useState<PlatformNote | null>(null);
  const allowed = canUseNotes(access, "orgId" in about ? "organization" : "person");
  const query = useQuery({
    queryKey: queryKeys.gridmaster.notes(about),
    queryFn: () => fetchNotes(about),
    enabled: allowed,
    staleTime: 30_000,
  });
  const change = useMutation({
    mutationFn: ({ run }: { run: () => Promise<unknown>; done: string }) => run(),
    onSuccess: (_, { done }) => {
      toast.success(done);
      setEditing(null);
      setDeleting(null);
    },
    onError: (error) =>
      toast.error(formatClientErrorMessage(error, "Couldn't save that. Try again.")),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.gridmaster.notesAll() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.gridmaster.auditAll() });
    },
  });
  if (!allowed) return null;

  const notes = query.data?.notes ?? [];
  return (
    <PortalCard
      title="Private notes"
      actions={
        <Button className={small} disabled={!query.data} onClick={() => setEditing("new")}>
          Add note
        </Button>
      }
    >
      {query.error ? (
        <Banner tone="danger">
          {formatClientErrorMessage(query.error, "Couldn't load the notes.")}
        </Banner>
      ) : query.isLoading ? (
        <PortalLoadingRows rows={2} />
      ) : notes.length === 0 ? (
        <PortalEmptyRow>No notes yet. Only the DubGrid team sees what you add.</PortalEmptyRow>
      ) : (
        notes.map((note) => (
          <NoteRow
            key={note.id}
            note={note}
            busy={change.isPending}
            onDone={() =>
              change.mutate({ run: () => finishFollowUp(note.id), done: "Follow-up done" })
            }
            onChange={() => setEditing(note)}
            onDelete={() => setDeleting(note)}
          />
        ))
      )}
      {editing ? (
        <NoteEditor
          note={editing === "new" ? null : editing}
          team={query.data?.team ?? []}
          saving={change.isPending}
          onClose={() => setEditing(null)}
          onSave={(input) =>
            change.mutate(
              editing === "new"
                ? { run: () => addNote(about, input), done: "Note added" }
                : { run: () => changeNote(editing.id, input), done: "Note saved" },
            )
          }
        />
      ) : null}
      {deleting ? (
        <ConfirmDialog
          title="Delete this note?"
          message="It's gone for the whole team."
          variant="danger"
          confirmLabel="Delete note"
          isLoading={change.isPending}
          onCancel={() => setDeleting(null)}
          onConfirm={() =>
            change.mutate({ run: () => deleteNote(deleting.id), done: "Note deleted" })
          }
        />
      ) : null}
    </PortalCard>
  );
}
