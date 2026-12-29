"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import AddEmployeeModal, { type NewEmployeeData } from "@/components/AddEmployeeModal";
import { Button } from "@/components/Button";
import { insertEmployees } from "@/features/employees/client";
import type { NewStaffInvite } from "@/features/employees/client/new-staff-invites";
import { useInviteNewStaff } from "@/features/employees/client/use-invite-new-staff";
import { fetchCertifications, fetchFocusAreas } from "@/features/settings/client";
import { formatClientErrorMessage } from "@/lib/client-facing";
import { queryKeys } from "@/lib/query-keys";
import type { Organization } from "@/types";
import { plural } from "../portal/labels";
import { usePortal } from "../portal/navigation";

async function downloadStaff(orgId: string): Promise<void> {
  const response = await fetch(`/api/export?type=staff&orgId=${encodeURIComponent(orgId)}`);
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.error || "Couldn't export the staff list. Try again.");
  }
  const disposition = response.headers.get("Content-Disposition") ?? "";
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = /filename="([^"]+)"/.exec(disposition)?.[1] ?? "staff-export.csv";
  link.click();
  URL.revokeObjectURL(url);
}

/** Add staff on the organization's own form, and take its staff list as a spreadsheet. */
export function StaffListActions({
  organization,
  onAdded,
}: {
  organization: Organization;
  onAdded: () => void;
}) {
  const orgId = organization.id;
  const { can } = usePortal();
  const canAdd = can("organizations.manage") && !organization.archivedAt;
  const invites = useInviteNewStaff(orgId);
  const [open, setOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const choices = useQuery({
    queryKey: [...queryKeys.gridmaster.orgConfig(orgId), "staff-choices"],
    queryFn: async () => {
      const [focusAreas, certifications] = await Promise.all([
        fetchFocusAreas(orgId),
        fetchCertifications(orgId),
      ]);
      return { focusAreas, certifications };
    },
    enabled: canAdd,
    staleTime: 30_000,
  });

  async function add(people: NewEmployeeData[], asked: NewStaffInvite[]) {
    let added;
    try {
      const outcome = await insertEmployees(people, orgId);
      added = outcome.employees;
      const { failed } = outcome;
      if (failed.length > 0) {
        toast.error(
          added.length === 0
            ? failed[0]!.error
            : `Added ${added.length} of ${people.length} people. ${failed[0]!.error}`,
        );
      } else {
        toast.success(`${plural(added.length, "person", "people")} added to ${organization.name}`);
      }
    } catch (error) {
      toast.error(formatClientErrorMessage(error, "Couldn't add them. Try again."));
      return;
    }
    // Nothing was added, so the form keeps what was typed.
    if (added.length === 0) return;
    setOpen(false);
    onAdded();

    const result = await invites.inviteAddedPeople(added, asked);
    if (result.status === "cancelled") {
      toast.info("No invitations were sent. Invite them from their pages.");
    } else if (result.status === "error") {
      toast.error(result.message);
    } else {
      if (result.failed.length > 0) {
        toast.error(
          `Couldn't invite ${result.failed.join(", ")}. Try again from ${result.failed.length === 1 ? "their page" : "their pages"}.`,
        );
      }
      if (result.sent > 0) toast.success(`${plural(result.sent, "invitation")} sent`);
    }
    if (asked.length > 0) onAdded();
  }

  async function exportList() {
    setExporting(true);
    try {
      await downloadStaff(orgId);
    } catch (error) {
      toast.error(formatClientErrorMessage(error, "Couldn't export the staff list. Try again."));
    } finally {
      setExporting(false);
    }
  }

  if (!canAdd && !can("organizations.export")) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {canAdd ? (
        <Button
          className="dg-btn dg-btn-secondary"
          disabled={!choices.data}
          onClick={() => setOpen(true)}
        >
          Add staff
        </Button>
      ) : null}
      {can("organizations.export") ? (
        <Button className="dg-btn dg-btn-secondary" loading={exporting} onClick={exportList}>
          Download staff list
        </Button>
      ) : null}
      {open && choices.data ? (
        <AddEmployeeModal
          focusAreas={choices.data.focusAreas}
          certifications={choices.data.certifications}
          focusAreaLabel={organization.focusAreaLabel}
          certificationLabel={organization.certificationLabel}
          canGrantElevatedRoles
          organizationName={organization.name}
          onAdd={add}
          onClose={() => setOpen(false)}
        />
      ) : null}
      {invites.dialog}
    </div>
  );
}
