"use client";

import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import type { Organization } from "@/types";
import { fetchShiftWithoutJobUsage, type ShiftWithoutJobUsage } from "@/features/settings/client";
import { saveOrganizationSettingsWithRecovery } from "@/features/organization/client";
import { changeFailedMessage } from "@/lib/organization-view-cookie";
import { changedElsewhereMessage } from "@dubgrid/domain";
import ConfirmDialog from "@/components/ConfirmDialog";
import { Switch } from "@/components/ui/switch";
import { DEFAULT_SHIFT_JOB_LABEL } from "./job-form";
import { JobCard } from "./JobCard";

/** Exported for Gridmaster, which sets the same rule from an organization's Settings tab. */
export function DefaultShiftCard({ toggle, children }: { toggle: ReactNode; children: ReactNode }) {
  return (
    <JobCard
      title="Allow shifts without a job"
      description="Staff can be scheduled with just a shift, like Day Shift."
      action={toggle}
    >
      {children}
    </JobCard>
  );
}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** What stays once every shift needs a job, counted when the counts have loaded. */
function requireJobPoints(usage: ShiftWithoutJobUsage | null): ReactNode[] {
  const points: ReactNode[] = [
    usage && usage.upcomingShifts > 0
      ? `${plural(usage.upcomingShifts, "upcoming shift", "upcoming shifts")} without a job stay on the schedule and count toward coverage. Change them if they need a job.`
      : "Shifts already scheduled without a job stay on the schedule and count toward coverage.",
  ];
  if (usage && usage.recurringDays > 0) {
    points.push(
      `${plural(usage.recurringDays, "recurring day uses", "recurring days use")} one and won't fill until you allow them again.`,
    );
  }
  if (usage && usage.coverageRequirements > 0) {
    points.push(
      `${plural(usage.coverageRequirements, "coverage requirement is", "coverage requirements are")} for one. ${usage.coverageRequirements === 1 ? "It still counts" : "They still count"}, and Auto-build won't fill ${usage.coverageRequirements === 1 ? "it" : "them"}.`,
    );
  }
  points.push(
    <>
      The <strong>{DEFAULT_SHIFT_JOB_LABEL}</strong> settings are hidden until you allow it again.
    </>,
  );
  return points;
}

export function DefaultShiftToggle({
  organization,
  onOrganizationSave,
  disabled,
}: {
  organization: Organization;
  onOrganizationSave: (o: Organization) => void;
  disabled: boolean;
}) {
  const [enabled, setEnabled] = useState(organization.defaultShiftEnabled);
  const [saving, setSaving] = useState(false);
  const [confirmingOff, setConfirmingOff] = useState(false);
  const [usage, setUsage] = useState<ShiftWithoutJobUsage | null>(null);

  useEffect(() => {
    setEnabled(organization.defaultShiftEnabled);
  }, [organization.defaultShiftEnabled]);

  // Turning them off says what stays; until the counts load it says so plainly.
  useEffect(() => {
    if (!confirmingOff) return;
    let cancelled = false;
    setUsage(null);
    fetchShiftWithoutJobUsage(organization.id)
      .then((next) => {
        if (!cancelled) setUsage(next);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [confirmingOff, organization.id]);

  const save = async (next: boolean) => {
    if (!organization.updatedAt) {
      toast.error(changedElsewhereMessage("these settings"));
      setConfirmingOff(false);
      return;
    }

    setSaving(true);
    if (next) setEnabled(true);
    try {
      const result = await saveOrganizationSettingsWithRecovery({
        baseline: organization,
        input: {
          orgId: organization.id,
          expectedUpdatedAt: organization.updatedAt,
          defaultShiftEnabled: next,
        },
      });
      setEnabled(result.organization.defaultShiftEnabled);
      onOrganizationSave(result.organization);
      toast[result.status === "saved" ? "success" : "info"](
        result.status === "saved"
          ? next
            ? "Shifts can now be scheduled without a job"
            : "Every shift now needs a job"
          : "This setting was refreshed to the latest saved value.",
      );
    } catch {
      setEnabled(organization.defaultShiftEnabled);
      toast.error(changeFailedMessage("Couldn't save that setting. Try again."));
    } finally {
      setSaving(false);
      setConfirmingOff(false);
    }
  };

  return (
    <>
      <Switch
        checked={enabled}
        onChange={(next) => (next ? save(true) : setConfirmingOff(true))}
        disabled={disabled || saving}
        ariaLabel="Allow shifts without a job"
      />
      {confirmingOff ? (
        <ConfirmDialog
          title="Require a job on every shift?"
          message="Nobody new can be scheduled with just a shift. Auto-build, recurring fills and open shifts stop using them."
          summary={{ points: requireJobPoints(usage) }}
          confirmLabel="Require a job"
          variant="warning"
          isLoading={saving}
          onConfirm={() => save(false)}
          onCancel={() => setConfirmingOff(false)}
        />
      ) : null}
    </>
  );
}
