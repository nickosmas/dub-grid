"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/Button";
import CustomSelect from "@/components/CustomSelect";
import ConfirmDialog from "@/components/ConfirmDialog";
import { SpanTabs } from "@/components/ui/span-tabs";
import { startOrganizationView } from "@/features/gridmaster/client";
import { useStepUpAction } from "@/hooks/useStepUpAction";
import { markAuthTransition } from "@/lib/auth-transition";
import { formatClientErrorMessage } from "@/lib/client-facing";
import type { OrganizationViewRole } from "@/lib/organization-view-cookie";

const MIN_REASON_LENGTH = 10;

const ROLES: { value: OrganizationViewRole; label: string }[] = [
  { value: "super_admin", label: "Super Admin" },
  { value: "admin", label: "Admin" },
  { value: "user", label: "User" },
];

/** Opens the real app in an organization with nothing changeable: as a role, or as one person. */
export function ViewAppButton({
  orgId,
  organizationName,
  person,
  organizations = [],
  primary = false,
}: {
  orgId: string;
  organizationName: string;
  person?: { userId: string; name: string };
  /** Every organization the person can sign in to; more than one asks which to open. */
  organizations?: { id: string; name: string }[];
  primary?: boolean;
}) {
  const queryClient = useQueryClient();
  const stepUp = useStepUpAction();
  const [open, setOpen] = useState(false);
  const [role, setRole] = useState<OrganizationViewRole>("super_admin");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [chosenId, setChosenId] = useState<string | null>(null);
  const chosen = organizations.find(({ id }) => id === (chosenId ?? orgId)) ?? {
    id: orgId,
    name: organizationName,
  };

  async function start() {
    if (reason.trim().length < MIN_REASON_LENGTH) {
      toast.error("Add a reason, at least 10 characters.");
      return;
    }
    setBusy(true);
    try {
      const completed = await stepUp.run(async (accessToken) => {
        await startOrganizationView(
          {
            orgId: chosen.id,
            reason: reason.trim(),
            ...(person ? { targetUserId: person.userId } : { role }),
          },
          accessToken,
        );
      });
      if (!completed) {
        setBusy(false);
        return;
      }
      markAuthTransition();
      queryClient.clear();
      window.location.replace("/schedule");
    } catch (error) {
      toast.error(formatClientErrorMessage(error, "Couldn't start the session. Try again."));
      setBusy(false);
    }
  }

  return (
    <>
      <Button
        className={`dg-btn ${primary ? "dg-btn-primary" : "dg-btn-secondary"}`}
        onClick={() => setOpen(true)}
      >
        View app
      </Button>
      {open && !stepUp.dialog ? (
        <ConfirmDialog
          title={person ? `View the app as ${person.name}` : `View ${organizationName}`}
          message={
            <div className="flex flex-col gap-4">
              <span>
                {person
                  ? `This opens ${chosen.name} with ${person.name}'s access. Changes are disabled, and ${person.name} is notified by email.`
                  : "This opens the app with the access you select. Changes are disabled, and the session ends after 30 minutes."}
              </span>
              {organizations.length > 1 ? (
                <CustomSelect
                  ariaLabel="Organization"
                  value={chosen.id}
                  options={organizations.map(({ id, name }) => ({ value: id, label: name }))}
                  onChange={setChosenId}
                />
              ) : null}
              {person ? null : (
                <SpanTabs aria-label="View as" value={role} onChange={setRole} items={ROLES} />
              )}
              <textarea
                className="dg-input dg-input-multiline mt-0! resize-y"
                aria-label="Reason"
                placeholder="Reason"
                maxLength={500}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
            </div>
          }
          confirmLabel="View app"
          variant="info"
          isLoading={busy}
          onConfirm={start}
          onCancel={() => setOpen(false)}
          hasUnsavedChanges={Boolean(reason.trim())}
        />
      ) : null}
      {stepUp.dialog}
    </>
  );
}
