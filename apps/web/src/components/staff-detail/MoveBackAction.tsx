"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { MOVE_BACK_LABEL, describeMoveBack } from "@dubgrid/domain";
import { toast } from "sonner";
import { Button } from "@/components/Button";
import ConfirmDialog from "@/components/ConfirmDialog";
import { requireCredentialAssurance } from "@/features/account/client";
import { fetchMoveBackEmail, moveEmployeeBackToOldEmail } from "@/features/employees/client";
import { useStepUpAction } from "@/hooks/useStepUpAction";
import { formatClientErrorMessage } from "@/lib/client-facing";
import type { Employee } from "@/types";

interface MoveBackActionProps {
  employee: Employee;
  orgId: string;
  pendingInviteEmail: string | null;
  onMovedBack: (employee: Employee) => void;
}

/** Offered under the invite of someone who was moved to a new email and hasn't joined with it. */
export function MoveBackAction({
  employee,
  orgId,
  pendingInviteEmail,
  onMovedBack,
}: MoveBackActionProps) {
  const stepUp = useStepUpAction();
  const [confirming, setConfirming] = useState(false);
  const { data } = useQuery({
    queryKey: ["employees", orgId, employee.id, "moveBack", employee.version],
    queryFn: () => fetchMoveBackEmail(orgId, employee.id),
  });
  const oldEmail = data?.email;
  if (!oldEmail) return stepUp.dialog;

  const copy = describeMoveBack(oldEmail, pendingInviteEmail);

  async function moveBack() {
    try {
      await stepUp.run(async (accessToken) => {
        await requireCredentialAssurance(accessToken);
        const result = await moveEmployeeBackToOldEmail({
          orgId,
          empId: employee.id,
          expectedVersion: employee.version,
        });
        setConfirming(false);
        toast.success(`Moved back to ${result.employee.email}.`);
        onMovedBack(result.employee);
      });
    } catch (err) {
      setConfirming(false);
      toast.error(formatClientErrorMessage(err, "Couldn't move them back. Try again."));
    }
  }

  return (
    <>
      <Button
        type="button"
        className="dg-btn dg-btn-sm dg-btn-secondary w-full"
        onClick={() => setConfirming(true)}
      >
        {MOVE_BACK_LABEL}
      </Button>
      {confirming && !stepUp.dialog ? (
        <ConfirmDialog
          title={copy.title}
          message={copy.message}
          summary={{ points: copy.points }}
          confirmLabel={copy.confirmLabel}
          variant="warning"
          onConfirm={moveBack}
          onCancel={() => setConfirming(false)}
        />
      ) : null}
      {stepUp.dialog}
    </>
  );
}
