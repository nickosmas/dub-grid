"use client";

import { usePortal } from "./portal/navigation";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  createPlatformFeatureFlag,
  fetchPlatformFeatureFlags,
  updatePlatformFeatureFlag,
} from "@/features/gridmaster/client";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/Button";
import { Banner } from "@/components/ui/Banner";
import ConfirmDialog from "@/components/ConfirmDialog";
import { useUnsavedChangesPrompt } from "@/components/ui/use-unsaved-changes-prompt";
import Modal from "@/components/Modal";
import { formatClientErrorMessage, formatClientLabel } from "@/lib/client-facing";
import { queryKeys } from "@/lib/query-keys";
import type { PlatformFeatureFlag } from "@/types";
import { ButtonLoading } from "@/components/ButtonSpinner";
import { PlatformHealth } from "./portal/PlatformHealth";
import {
  PortalCard,
  PortalEmptyRow,
  PortalHeading,
  PortalLoadingRows,
  PortalRow,
} from "./portal/PortalCard";

const JOB_PREFIX = "cron_";

// Plain-language label + explanation for each flag, shown instead of the raw
// database key/description (which are written for engineers debugging a
// route, not for someone deciding whether to flip a switch). Falls back to a
// title-cased key and the server's own description for any flag added here
// later without an entry below, so nothing renders blank.
const FLAG_INFO: Record<string, { label: string; description: string }> = {
  stripe: {
    label: "Billing & Checkout",
    description:
      "Payments, checkout, and the billing portal for every organization. Turning this off stops any organization from starting or managing a paid plan.",
  },
  sentry: {
    label: "Error Reporting",
    description:
      "Sends crash and error reports to the engineering team. Turning this off doesn't affect any organization, it only stops error tracking.",
  },
  posthog: {
    label: "Product Analytics",
    description:
      "Collects product usage data for the team. Turning this off doesn't affect any organization, it only stops analytics collection.",
  },
  resend_email: {
    label: "Outbound Email",
    description:
      "Sends invitations, notifications, and billing emails to organizations. Turning this off means those emails silently fail to send, though the action that triggers them (like inviting someone) still works.",
  },
  csv_import: {
    label: "Employee CSV Import",
    description:
      "Lets organizations bulk-import employees from a spreadsheet. Turning this off disables the Import button for everyone.",
  },
  csv_export: {
    label: "CSV Export",
    description:
      "Lets organizations export staff and schedule data as a spreadsheet. Turning this off disables the Export button for everyone.",
  },
  mobile_api: {
    label: "Mobile App",
    description:
      "Powers the entire mobile app. Turning this off makes the mobile app completely unusable for every organization until it's turned back on. Use with caution.",
  },
  cron_trial_expiry: {
    label: "Trial Expiry Reminders",
    description:
      "A daily background job that alerts organizations about ending trials and billing locks. Turning this off stops trial reminders, trial-ended alerts and lock alerts. Access is unchanged.",
  },
  cron_expire_requests: {
    label: "Shift Request Auto-Expiry",
    description:
      "A background job that automatically closes old, unanswered shift requests. Turning this off means unanswered requests stay open instead of expiring automatically.",
  },
  cron_return_from_away: {
    label: "Return From Away",
    description:
      "A daily background job that applies dated status changes: returns from Away, planned Away starts, offboarding after a last day, suspensions starting and ending, and planned restores. It also updates staff emails to match sign-in emails. Turning this off leaves everyone in their current status until it is changed manually.",
  },
  cron_purge_archived_orgs: {
    label: "Archived Organization Deletion",
    description:
      "A daily background job that permanently deletes organizations 90 days after they were archived. Turning this off keeps them until it's turned back on.",
  },
  cron_reconcile_org_domains: {
    label: "Organization Address Check",
    description: "A background job that no longer runs. This switch changes nothing.",
  },
  cron_sandbox_cleanup: {
    label: "Practice Mode Cleanup",
    description:
      "A background job that clears out old Practice Mode data. Turning this off just delays cleanup; it doesn't affect anyone practicing now.",
  },
  reports: {
    label: "Reports",
    description:
      "The Reports page and its exports for every organization. Turning this off hides the Reports tab and blocks report generation for everyone.",
  },
  printing: {
    label: "Schedule Printing",
    description:
      "The print-schedule option in the schedule toolbar. Turning this off hides that option; it does not affect a browser's own Ctrl+P print.",
  },
};

const KEY_FORMAT_ERROR = "Use lowercase letters, numbers, and underscores only.";
const KEY_FORMAT_PATTERN = /^[a-z0-9_]+$/;

function getFlagInfo(flag: PlatformFeatureFlag): { label: string; description: string } {
  return (
    FLAG_INFO[flag.key] ?? { label: formatClientLabel(flag.key), description: flag.description }
  );
}

export default function PlatformFeatureFlagsView() {
  const { can } = usePortal();
  const queryClient = useQueryClient();
  const [pendingFlag, setPendingFlag] = useState<PlatformFeatureFlag | null>(null);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [newKey, setNewKey] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [newEnabled, setNewEnabled] = useState(true);
  // A suggested control opens filled in, which isn't anything typed yet.
  const [addBaseline, setAddBaseline] = useState({ key: "", description: "" });

  const flagsQuery = useQuery({
    queryKey: queryKeys.gridmaster.platformFlags(),
    queryFn: fetchPlatformFeatureFlags,
  });

  const mutation = useMutation({
    mutationFn: updatePlatformFeatureFlag,
    onSuccess: () => {
      toast.success("Feature updated");
      void queryClient.invalidateQueries({ queryKey: queryKeys.gridmaster.platformFlags() });
    },
    onError: (err: unknown) => {
      toast.error(formatClientErrorMessage(err, "We couldn't change that feature. Try again."));
      void queryClient.invalidateQueries({ queryKey: queryKeys.gridmaster.platformFlags() });
    },
    onSettled: () => setPendingFlag(null),
  });

  const createMutation = useMutation({
    mutationFn: createPlatformFeatureFlag,
    onSuccess: () => {
      toast.success("Feature added");
      void queryClient.invalidateQueries({ queryKey: queryKeys.gridmaster.platformFlags() });
      closeAddModal();
    },
    onError: (err: unknown) => {
      toast.error(formatClientErrorMessage(err, "We couldn't add that feature. Try again."));
    },
  });

  const flags = flagsQuery.data?.flags ?? [];
  const pendingInfo = pendingFlag ? getFlagInfo(pendingFlag) : null;
  const existingKeys = new Set(flags.map((flag) => flag.key));
  const suggestedKeys = Object.keys(FLAG_INFO).filter((key) => !existingKeys.has(key));
  const keyError = newKey.length > 0 && !KEY_FORMAT_PATTERN.test(newKey) ? KEY_FORMAT_ERROR : null;

  function closeAddModal() {
    setAddModalOpen(false);
    setNewKey("");
    setNewDescription("");
    setNewEnabled(true);
  }

  const { requestClose: requestAddClose, unsavedChangesDialog: addLeaveDialog } =
    useUnsavedChangesPrompt({
      hasUnsavedChanges:
        addModalOpen && (newKey !== addBaseline.key || newDescription !== addBaseline.description),
      onDiscard: closeAddModal,
    });
  const cancelAdd = () => {
    if (requestAddClose()) closeAddModal();
  };

  function openAddModal(prefill?: { key: string; description: string }) {
    setAddBaseline({ key: prefill?.key ?? "", description: prefill?.description ?? "" });
    setNewKey(prefill?.key ?? "");
    setNewDescription(prefill?.description ?? "");
    setNewEnabled(true);
    setAddModalOpen(true);
  }

  function handleCreateSubmit() {
    if (!newKey.trim() || !newDescription.trim() || keyError) return;
    createMutation.mutate({
      key: newKey.trim(),
      description: newDescription.trim(),
      enabled: newEnabled,
    });
  }

  const row = (flag: PlatformFeatureFlag) => {
    const info = getFlagInfo(flag);
    return (
      <PortalRow
        key={flag.key}
        title={info.label}
        subtitle={info.description}
        meta={flag.enabled ? "On" : "Off"}
        actions={
          <Switch
            checked={flag.enabled}
            disabled={
              mutation.isPending ||
              // Turning billing off for everyone is an Owner's decision.
              (flag.key === "stripe" && flag.enabled && !can("billing.switch"))
            }
            ariaLabel={`${info.label}: ${info.description}`}
            onChange={() => setPendingFlag(flag)}
          />
        }
      />
    );
  };
  const features = flags.filter((flag) => !flag.key.startsWith(JOB_PREFIX));
  const jobs = flags.filter((flag) => flag.key.startsWith(JOB_PREFIX));

  return (
    <div className="flex flex-col gap-[18px]">
      <PortalHeading
        title="Features and jobs"
        subtitle="A switch here affects every organization at once."
        actions={
          <Button className="dg-btn dg-btn-primary" onClick={() => openAddModal()}>
            Add a feature
          </Button>
        }
      />
      {flagsQuery.error ? (
        <Banner tone="danger">
          {formatClientErrorMessage(flagsQuery.error, "We couldn't load features. Try again.")}
        </Banner>
      ) : null}
      <PlatformHealth />
      <PortalCard title="Features">
        {flagsQuery.isLoading ? (
          <PortalLoadingRows />
        ) : features.length === 0 ? (
          <PortalEmptyRow>No features yet.</PortalEmptyRow>
        ) : (
          features.map(row)
        )}
      </PortalCard>
      <PortalCard title="Jobs">
        {flagsQuery.isLoading ? (
          <PortalLoadingRows />
        ) : jobs.length === 0 ? (
          <PortalEmptyRow>No jobs yet.</PortalEmptyRow>
        ) : (
          jobs.map(row)
        )}
      </PortalCard>
      {flagsQuery.data && suggestedKeys.length > 0 ? (
        <PortalCard title="Not set up yet">
          {suggestedKeys.map((key) => (
            <PortalRow
              key={key}
              title={FLAG_INFO[key]!.label}
              subtitle={FLAG_INFO[key]!.description}
              actions={
                <Button
                  className="dg-btn dg-btn-secondary dg-btn-sm"
                  onClick={() => openAddModal({ key, description: FLAG_INFO[key]!.description })}
                >
                  Add
                </Button>
              }
            />
          ))}
        </PortalCard>
      ) : null}

      {pendingFlag && pendingInfo && (
        <ConfirmDialog
          title={
            pendingFlag.enabled ? `Turn off ${pendingInfo.label}?` : `Turn on ${pendingInfo.label}?`
          }
          message={pendingInfo.description}
          summary={{
            points: [
              pendingFlag.enabled
                ? "Every organization on the platform is affected."
                : "It is restored for every organization on the platform.",
              "The change takes effect immediately.",
            ],
          }}
          confirmLabel={pendingFlag.enabled ? "Turn it off" : "Turn it on"}
          variant={pendingFlag.enabled ? "danger" : "warning"}
          isLoading={mutation.isPending}
          onConfirm={() => {
            return mutation.mutateAsync({
              key: pendingFlag.key,
              enabled: !pendingFlag.enabled,
              expectedUpdatedAt: pendingFlag.updatedAt,
            });
          }}
          onCancel={() => setPendingFlag(null)}
        />
      )}

      {addModalOpen && (
        <Modal
          title="Add a feature"
          onClose={closeAddModal}
          onRequestClose={requestAddClose}
          style={{ maxWidth: 480 }}
          footer={
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <Button className="dg-btn dg-btn-secondary" onClick={cancelAdd}>
                Cancel
              </Button>
              <Button
                className="dg-btn dg-btn-primary"
                onClick={handleCreateSubmit}
                disabled={
                  createMutation.isPending || !newKey.trim() || !newDescription.trim() || !!keyError
                }
              >
                <ButtonLoading loading={createMutation.isPending}>Add a feature</ButtonLoading>
              </Button>
            </div>
          }
        >
          <div style={{ display: "grid", gap: 14 }}>
            <label style={{ display: "grid", gap: 6 }}>
              <span
                style={{
                  fontSize: "var(--dg-fs-label)",
                  fontWeight: 600,
                  color: "var(--dg-color-text-primary)",
                }}
              >
                Key
              </span>
              <input
                className="dg-input"
                value={newKey}
                onChange={(event) => setNewKey(event.target.value.toLowerCase())}
                placeholder="e.g. reports"
                autoFocus
              />
              <span
                style={{
                  fontSize: "var(--dg-fs-footnote)",
                  color: keyError ? "var(--dg-color-danger-text)" : "var(--dg-color-text-muted)",
                }}
              >
                {keyError ??
                  "Lowercase letters, numbers, and underscores only. Must match exactly what the code checks for."}
              </span>
            </label>
            <label style={{ display: "grid", gap: 6 }}>
              <span
                style={{
                  fontSize: "var(--dg-fs-label)",
                  fontWeight: 600,
                  color: "var(--dg-color-text-primary)",
                }}
              >
                Description
              </span>
              <textarea
                className="dg-input"
                value={newDescription}
                onChange={(event) => setNewDescription(event.target.value)}
                placeholder="What this controls, and what turning it off affects"
                rows={3}
              />
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={newEnabled}
                onChange={(event) => setNewEnabled(event.target.checked)}
                style={{ width: 16, height: 16 }}
              />
              <span
                style={{ fontSize: "var(--dg-fs-label)", color: "var(--dg-color-text-primary)" }}
              >
                Start enabled
              </span>
            </label>
          </div>
        </Modal>
      )}
      {addLeaveDialog}
    </div>
  );
}
