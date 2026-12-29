"use client";

import { useState } from "react";
import { toast } from "sonner";
import ConfirmDialog from "@/components/ConfirmDialog";
import { CheckboxChoices } from "@/components/ui/checkbox-choices";
import { requireCredentialAssurance } from "@/features/account/client";
import { updateAppOnlyUser } from "@/features/organization/client";
import { useStepUpAction } from "@/hooks/useStepUpAction";
import { formatClientErrorMessage } from "@/lib/client-facing";

/** Puts someone on, or takes them off, one organization's administrative teams. */
export function ChangeTeamsDialog({
  org,
  userId,
  name,
  teams,
  current,
  onChanged,
  onClose,
}: {
  org: { id: string; name: string };
  userId: string;
  name: string;
  teams: { id: number; name: string }[];
  current: number[];
  onChanged: () => void;
  onClose: () => void;
}) {
  const stepUp = useStepUpAction();
  // An archived team can't be saved again, so only the ones on offer count.
  const before = teams.filter(({ id }) => current.includes(id)).map(({ id }) => id);
  const [chosen, setChosen] = useState(before);
  const [saving, setSaving] = useState(false);
  const changed =
    chosen.length !== before.length || chosen.some((teamId) => !before.includes(teamId));

  async function save() {
    setSaving(true);
    try {
      const completed = await stepUp.run(async (accessToken) => {
        await requireCredentialAssurance(accessToken);
        await updateAppOnlyUser(userId, org.id, { departmentIds: chosen }, accessToken);
      });
      if (!completed) return;
      toast.success("Administrative teams updated");
      onChanged();
      onClose();
    } catch (error) {
      toast.error(formatClientErrorMessage(error, "Couldn't change their teams. Try again."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      {!stepUp.dialog ? (
        <ConfirmDialog
          title={`Administrative teams for ${name} at ${org.name}`}
          message={
            <div className="flex flex-col gap-3">
              <CheckboxChoices
                aria-label="Administrative teams"
                items={teams.map((team) => ({ value: team.id, label: team.name }))}
                value={chosen}
                onChange={setChosen}
              />
              {before.length > 0 && chosen.length === 0 ? (
                <span>This takes them off every administrative team.</span>
              ) : null}
            </div>
          }
          confirmLabel="Save"
          variant="info"
          isLoading={saving}
          confirmDisabled={!changed}
          hasUnsavedChanges={changed}
          onConfirm={save}
          onCancel={onClose}
        />
      ) : null}
      {stepUp.dialog}
    </>
  );
}
