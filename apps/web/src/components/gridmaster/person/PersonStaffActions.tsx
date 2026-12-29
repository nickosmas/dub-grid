"use client";

import {
  changedElsewhereMessage,
  canMarkInactive,
  describeStatusAction,
  statusUndoAction,
  UNNAMED_ABSENCE,
} from "@dubgrid/domain";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/Button";
import { MaybeHint } from "@/components/ui/hint";
import { markAwayBlockedReason } from "@/features/gridmaster/gridmaster-hints";
import ConfirmDialog from "@/components/ConfirmDialog";
import {
  activateEmployee,
  deactivateEmployee,
  EmployeeContactConflictError,
  EmployeeProfileConflictError,
  EmployeeStatusConflictError,
  removeEmployee,
  updateEmployee,
} from "@/features/employees/client";
import type { GridmasterStaffRecord } from "@/features/gridmaster/person-record";
import { formatClientErrorMessage } from "@/lib/client-facing";
import { requireCredentialAssurance } from "@/features/account/client";
import { useStepUpAction } from "@/hooks/useStepUpAction";
import type { Employee } from "@/types";

type StatusChange = "activate" | "deactivate" | "remove";

const CONFLICT_MESSAGE = changedElsewhereMessage("their details");

function toEmployee(record: GridmasterStaffRecord): Employee {
  const {
    orgId: _orgId,
    createdBy: _createdBy,
    updatedBy: _updatedBy,
    updatedAt: _updatedAt,
    ...employee
  } = record;
  return employee;
}

/** What a change here leaves alone, named while that stays short. */
function unaffected(names: readonly string[]): string[] {
  if (names.length === 0) return [];
  return names.length > 3
    ? [`Nothing changes at their ${names.length} other organizations.`]
    : [`Nothing changes at ${new Intl.ListFormat("en-US").format(names)}.`];
}

/** The shared copy speaks to one organization's managers; here each sentence names it. */
function naming(organizationName: string, points: readonly string[]): string[] {
  return points.map((point) => point.replace(/\bsign in\b/, `sign in to ${organizationName}`));
}

/** Status and record edits for one staff record, through the People routes. */
export function PersonStaffActions({
  employee,
  organizationName,
  otherOrganizationNames = [],
  onChanged,
}: {
  employee: GridmasterStaffRecord;
  /** Where this staff record is, and so the only place these actions reach. */
  organizationName: string;
  /** The person's other organizations, which stay as they are. */
  otherOrganizationNames?: readonly string[];
  onChanged: () => void;
}) {
  const [statusChange, setStatusChange] = useState<StatusChange | null>(null);
  const [statusNote, setStatusNote] = useState("");
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({
    firstName: employee.firstName,
    lastName: employee.lastName,
    phone: employee.phone,
    email: employee.email,
    contactNotes: employee.contactNotes,
  });
  const [busy, setBusy] = useState(false);
  const stepUp = useStepUpAction();
  const linked = Boolean(employee.userId);

  function handleFailure(error: unknown, fallback: string) {
    if (
      error instanceof EmployeeProfileConflictError ||
      error instanceof EmployeeStatusConflictError
    ) {
      toast.error(CONFLICT_MESSAGE);
      onChanged();
      return;
    }
    toast.error(formatClientErrorMessage(error, fallback));
  }

  async function handleStatus() {
    if (!statusChange) return;
    setBusy(true);
    try {
      const note = statusNote.trim() || undefined;
      if (statusChange === "activate") {
        await activateEmployee(employee.id, employee.orgId, employee.version);
      } else {
        // Deactivating or removing a staff record needs fresh proof (F-96).
        const completed = await stepUp.run(async (accessToken) => {
          await requireCredentialAssurance(accessToken);
          if (statusChange === "deactivate") {
            await deactivateEmployee(
              employee.id,
              note,
              employee.orgId,
              employee.version,
              accessToken,
            );
          } else {
            await removeEmployee(employee.id, employee.orgId, employee.version, note, accessToken);
          }
        });
        if (!completed) return;
      }
      toast.success(`Staff status updated at ${organizationName}`);
      setStatusChange(null);
      setStatusNote("");
      onChanged();
    } catch (error) {
      handleFailure(error, "Couldn't update their status. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSave(): Promise<boolean> {
    const firstName = draft.firstName.trim();
    const lastName = draft.lastName.trim();
    if (!firstName || !lastName) {
      toast.error("Enter a first and last name.");
      return false;
    }
    setBusy(true);
    try {
      await updateEmployee(
        {
          ...toEmployee(employee),
          firstName,
          lastName,
          phone: draft.phone.trim(),
          contactNotes: draft.contactNotes.trim(),
          // A linked record's email is the sign-in email; it changes from Account.
          email: linked ? employee.email : draft.email.trim(),
        },
        employee.orgId,
        employee.version,
      );
      toast.success(`Staff record saved at ${organizationName}`);
      setEditing(false);
      onChanged();
      return true;
    } catch (error) {
      if (error instanceof EmployeeContactConflictError) {
        toast.error(formatClientErrorMessage(error, "Those contact details are already in use."));
        return false;
      }
      handleFailure(error, "Couldn't save that staff record. Try again.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  const statusOptions: StatusChange[] =
    employee.status === "active" ? ["deactivate", "remove"] : ["activate", "remove"];
  const plannedFrom =
    employee.plannedStatus === "away" && employee.plannedFrom ? employee.plannedFrom : null;
  // Any change here replaces a planned last day (51g2) or suspension (51g3), and says so.
  const plannedLastDayFrom =
    (employee.plannedStatus === "removed" || employee.plannedStatus === "suspended") &&
    employee.plannedFrom
      ? employee.plannedFrom
      : null;
  // Away only takes someone off the schedule, so it skips management-only people,
  // someone with an away planned already has one (51g1), and a suspended person
  // is reinstated first, since Away would end the suspension. The button stays,
  // disabled, with the reason.
  const markAwayBlocked = markAwayBlockedReason({
    onSchedule: canMarkInactive(employee.focusAreaIds),
    awayPlanned: plannedFrom != null,
    suspended: Boolean(employee.suspendedAt),
  });
  const available = statusOptions.filter(
    (option) => !(option === "remove" && employee.status === "removed"),
  );
  const fullName = `${employee.firstName} ${employee.lastName}`.trim();
  const copyFor = (change: StatusChange) =>
    describeStatusAction(
      change === "deactivate"
        ? "markAway"
        : change === "remove"
          ? "archive"
          : (statusUndoAction(employee.status) ?? "markActive"),
      fullName,
      {
        hasAccount: linked,
        plannedFrom: plannedLastDayFrom ?? (change === "remove" ? plannedFrom : null),
        plannedStatus: employee.plannedStatus ?? null,
        // Mark active takes their away absence off the days ahead.
        currentAbsenceName:
          employee.awayUntil && employee.awayAbsenceTypeId != null ? UNNAMED_ABSENCE : null,
      },
    );

  return (
    <>
      <Button
        className="dg-btn dg-btn-secondary dg-btn-sm"
        onClick={() => {
          setDraft({
            firstName: employee.firstName,
            lastName: employee.lastName,
            phone: employee.phone,
            email: employee.email,
            contactNotes: employee.contactNotes,
          });
          setEditing(true);
        }}
        disabled={busy}
      >
        Edit staff record
      </Button>
      {available.map((option) => {
        const blocked = option === "deactivate" ? markAwayBlocked : null;
        return (
          <MaybeHint key={option} content={blocked}>
            <Button
              className="dg-btn dg-btn-secondary dg-btn-sm"
              onClick={() => setStatusChange(option)}
              disabled={busy || blocked != null}
            >
              {copyFor(option).label}
            </Button>
          </MaybeHint>
        );
      })}

      {statusChange && !stepUp.dialog && (
        <ConfirmDialog
          title={copyFor(statusChange).title.replace(/\?$/, ` at ${organizationName}?`)}
          message={
            <div className="flex flex-col gap-3">
              {copyFor(statusChange).message ? <span>{copyFor(statusChange).message}</span> : null}
              {statusChange !== "activate" ? (
                <textarea
                  className="dg-input dg-input-multiline mt-0! resize-y"
                  aria-label="Status note"
                  placeholder="Note (optional)"
                  value={statusNote}
                  onChange={(event) => setStatusNote(event.target.value)}
                  rows={2}
                />
              ) : null}
            </div>
          }
          summary={{
            points: [
              ...naming(organizationName, [
                ...copyFor(statusChange).points,
                ...copyFor(statusChange).unchanged,
              ]),
              ...unaffected(otherOrganizationNames),
            ],
          }}
          confirmLabel={copyFor(statusChange).label}
          variant={statusChange === "activate" ? "info" : "danger"}
          isLoading={busy}
          onConfirm={handleStatus}
          onCancel={() => {
            setStatusChange(null);
            setStatusNote("");
          }}
          hasUnsavedChanges={statusNote.trim().length > 0}
        />
      )}

      {editing && (
        <ConfirmDialog
          title={`Edit staff record at ${organizationName}`}
          message={
            <div className="flex flex-col gap-3">
              <input
                className="dg-input"
                aria-label="Staff first name"
                placeholder="First name"
                value={draft.firstName}
                onChange={(event) => setDraft({ ...draft, firstName: event.target.value })}
              />
              <input
                className="dg-input"
                aria-label="Staff last name"
                placeholder="Last name"
                value={draft.lastName}
                onChange={(event) => setDraft({ ...draft, lastName: event.target.value })}
              />
              <input
                className="dg-input"
                aria-label="Staff phone"
                placeholder="Phone"
                value={draft.phone}
                onChange={(event) => setDraft({ ...draft, phone: event.target.value })}
              />
              {linked ? (
                <span className="text-[12px] text-[var(--dg-color-text-muted)]">
                  Their email is their sign-in email. Change it from Account.
                </span>
              ) : (
                <input
                  className="dg-input"
                  type="email"
                  aria-label="Staff email"
                  placeholder="Email"
                  value={draft.email}
                  onChange={(event) => setDraft({ ...draft, email: event.target.value })}
                />
              )}
              <textarea
                className="dg-input dg-input-multiline mt-0! resize-y"
                aria-label="Contact notes"
                placeholder="Contact notes"
                value={draft.contactNotes}
                onChange={(event) => setDraft({ ...draft, contactNotes: event.target.value })}
                rows={2}
              />
            </div>
          }
          confirmLabel="Save staff record"
          variant="info"
          isLoading={busy}
          onConfirm={handleSave}
          onCancel={() => setEditing(false)}
          hasUnsavedChanges={
            draft.firstName !== employee.firstName ||
            draft.lastName !== employee.lastName ||
            (draft.phone ?? "") !== (employee.phone ?? "") ||
            (draft.email ?? "") !== (employee.email ?? "") ||
            (draft.contactNotes ?? "") !== (employee.contactNotes ?? "")
          }
          unsavedSave={handleSave}
        />
      )}
      {stepUp.dialog}
    </>
  );
}
