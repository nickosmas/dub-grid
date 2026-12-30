"use client";

import { useId, useRef, useState } from "react";
import { getRequiredStaffEmailError, normalizeRequiredStaffEmail } from "@dubgrid/contracts";
import {
  LOCKED_EMAIL_TITLE,
  MOVE_EMAIL_STEPS_TITLE,
  describeLockedEmail,
  describeMoveEmailMistake,
  describeMoveEmailSteps,
} from "@dubgrid/domain";
import { toast } from "sonner";
import { useAuth } from "@/components/AuthProvider";
import { Button } from "@/components/Button";
import { ButtonLoading } from "@/components/ButtonSpinner";
import Modal from "@/components/Modal";
import { useUnsavedChangesPrompt } from "@/components/ui/use-unsaved-changes-prompt";
import { requireCredentialAssurance } from "@/features/account/client";
import { EmployeeContactConflictError, moveEmployeeToNewEmail } from "@/features/employees/client";
import { useStepUpAction } from "@/hooks/useStepUpAction";
import { formatClientErrorMessage } from "@/lib/client-facing";
import { cn } from "@/lib/utils";
import type { Employee } from "@/types";

/** Shared with the app, so both offer the move to the same people. */
export { canOfferMoveToNewEmail } from "@dubgrid/domain";

interface MoveEmailDialogProps {
  employee: Employee;
  orgId: string;
  orgName: string | null | undefined;
  /** Without it the dialog only says whose email it is to change. */
  canMove: boolean;
  onMoved: (employee: Employee) => void;
  onClose: () => void;
}

/**
 * Opens from a joined person's locked email: why it can't be changed here, then,
 * for someone who lost their mailbox, the same dialog grows into the move.
 */
export function MoveEmailDialog({
  employee,
  orgId,
  orgName,
  canMove,
  onMoved,
  onClose,
}: MoveEmailDialogProps) {
  const { user: viewer } = useAuth();
  const stepUp = useStepUpAction();
  const formId = useId();
  const emailErrorId = useId();
  const emailRef = useRef<HTMLInputElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [email, setEmail] = useState("");
  const [saving, setSaving] = useState(false);
  // Holds only for the address the server refused, so editing it clears this.
  const [refusedEmailError, setRefusedEmailError] = useState<string | null>(null);
  const emailError = email.trim()
    ? (getRequiredStaffEmailError(email) ??
      describeMoveEmailMistake(email, {
        firstName: employee.firstName,
        currentEmail: employee.email,
        viewerEmail: viewer?.email,
      }) ??
      refusedEmailError)
    : null;
  const { requestClose, unsavedChangesDialog } = useUnsavedChangesPrompt({
    hasUnsavedChanges: email.trim().length > 0,
    onDiscard: onClose,
  });

  function close() {
    if (!saving && requestClose()) onClose();
  }

  async function handleMove() {
    setSaving(true);
    try {
      await stepUp.run(async (accessToken) => {
        await requireCredentialAssurance(accessToken);
        const nextEmail = normalizeRequiredStaffEmail(email);
        const result = await moveEmployeeToNewEmail({
          orgId,
          empId: employee.id,
          email: nextEmail,
          expectedVersion: employee.version,
        });
        onMoved(result.employee);
        if (result.invited) toast.success(`Invite sent to ${nextEmail}.`);
        else toast.warning("They were moved, but the invite didn't send. Send it from their page.");
        onClose();
      });
    } catch (err) {
      if (err instanceof EmployeeContactConflictError) {
        setRefusedEmailError(err.message);
        return;
      }
      toast.error(formatClientErrorMessage(err, "Couldn't move them to that email. Try again."));
    } finally {
      setSaving(false);
    }
  }

  const footer = (
    <div className="flex justify-end gap-3">
      <Button
        ref={cancelRef}
        type="button"
        className="dg-btn dg-btn-secondary"
        disabled={saving}
        onClick={close}
      >
        {expanded ? "Cancel" : "Close"}
      </Button>
      {expanded ? (
        <Button
          type="submit"
          form={formId}
          className="dg-btn dg-btn-primary border-none! bg-[var(--dg-color-warning)]!"
          disabled={saving || !email.trim() || Boolean(emailError)}
        >
          <ButtonLoading loading={saving} spinnerSize={16}>
            Move and invite
          </ButtonLoading>
        </Button>
      ) : canMove ? (
        <Button
          type="button"
          className="dg-btn dg-btn-secondary"
          onClick={() => {
            setExpanded(true);
            // The field is inert until this render lands.
            requestAnimationFrame(() => emailRef.current?.focus({ preventScroll: true }));
          }}
        >
          Move to a new email
        </Button>
      ) : null}
    </div>
  );

  return (
    <>
      {!stepUp.dialog ? (
        <Modal
          title={LOCKED_EMAIL_TITLE}
          showCloseButton={false}
          disableOverlayClose={saving || email.trim().length > 0}
          initialFocus={cancelRef}
          onClose={onClose}
          onRequestClose={() => !saving && requestClose()}
          style={{ maxWidth: 480, width: "100%" }}
          footer={footer}
        >
          <p className="m-0 text-[length:var(--dg-fs-body-sm)] leading-normal text-[var(--dg-color-text-secondary)]">
            {describeLockedEmail(employee.firstName, canMove)}
          </p>
          <div
            inert={!expanded}
            className={cn(
              "grid transition-[grid-template-rows] duration-300 ease-out motion-reduce:transition-none",
              expanded ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
            )}
          >
            <div className="min-h-0 overflow-hidden">
              <form
                id={formId}
                noValidate
                className="flex flex-col gap-4 pt-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (!saving && email.trim() && !emailError) void handleMove();
                }}
              >
                <div>
                  <dl className="m-0 rounded-[var(--dg-radius-xl)] border border-[var(--dg-color-border)] bg-[var(--dg-color-field)] pl-3.5 text-[length:var(--dg-fs-body-sm)] focus-within:border-[var(--dg-color-border-focus)]">
                    <div className="flex h-10 items-center border-b border-[var(--dg-color-border)]">
                      <dt className="w-12 shrink-0 text-[var(--dg-color-text-muted)]">From</dt>
                      <dd className="m-0 min-w-0 truncate pr-3.5 text-[var(--dg-color-text-muted)]">
                        {employee.email}
                      </dd>
                    </div>
                    <div className="flex h-10 items-center">
                      <dt className="w-12 shrink-0 text-[var(--dg-color-text-muted)]">To</dt>
                      <dd className="m-0 h-full min-w-0 flex-1">
                        <input
                          ref={emailRef}
                          type="email"
                          aria-label="New email"
                          aria-invalid={emailError ? true : undefined}
                          aria-describedby={emailError ? emailErrorId : undefined}
                          placeholder="New email"
                          autoComplete="off"
                          value={email}
                          disabled={saving}
                          onChange={(event) => {
                            setEmail(event.target.value);
                            setRefusedEmailError(null);
                          }}
                          className="h-full w-full border-0 bg-transparent p-0 pr-3.5 text-[var(--dg-color-text-primary)] outline-none placeholder:text-[var(--dg-color-text-subtle)]"
                        />
                      </dd>
                    </div>
                  </dl>
                  {emailError ? (
                    <p id={emailErrorId} role="alert" className="dg-form-error">
                      {emailError}
                    </p>
                  ) : null}
                </div>
                <h3 className="m-0 text-[length:var(--dg-fs-body-sm)] font-semibold text-[var(--dg-color-text-primary)]">
                  {MOVE_EMAIL_STEPS_TITLE}
                </h3>
                <ol className="m-0 flex list-none flex-col gap-3 p-0 text-[length:var(--dg-fs-body-sm)] leading-snug">
                  {describeMoveEmailSteps(employee.firstName, orgName).map((step, index) => (
                    <li key={step.title} className="flex gap-3">
                      <span
                        aria-hidden="true"
                        className="grid size-6 shrink-0 place-items-center rounded-full bg-[var(--dg-color-border)] text-[13px] font-semibold text-[var(--dg-color-text-primary)]"
                      >
                        {index + 1}
                      </span>
                      <span className="pt-0.5">
                        <span className="block font-semibold text-[var(--dg-color-text-primary)]">
                          {step.title}
                        </span>
                        <span className="text-[var(--dg-color-text-muted)]">{step.detail}</span>
                      </span>
                    </li>
                  ))}
                </ol>
              </form>
            </div>
          </div>
        </Modal>
      ) : null}
      {unsavedChangesDialog}
      {stepUp.dialog}
    </>
  );
}
