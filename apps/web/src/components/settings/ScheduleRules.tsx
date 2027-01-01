"use client";

import { changeFailedMessage } from "@/lib/organization-view-cookie";
import React, { useCallback, useEffect, useState } from "react";
import { AbsenceType, Organization } from "@/types";
import { resolveDayOffAbsenceType } from "@dubgrid/schedule-core";
import {
  changedElsewhereMessage,
  DEFAULT_OPEN_SHIFT_VISIBILITY,
  type OpenShiftVisibilityMode,
} from "@dubgrid/domain";
import { toast } from "sonner";
import { saveOrganizationSettingsWithRecovery } from "@/features/organization/client";
import CustomSelect from "@/components/CustomSelect";
import ConfirmDialog from "@/components/ConfirmDialog";
import CalendarDatePicker from "@/components/ui/calendar-date-picker";
import { Switch } from "@/components/ui/switch";
import { SectionCard } from "./shared";
import { UnsavedChangesBar, UnsavedChangesScope } from "@/components/ui/UnsavedChangesBar";
import { cn } from "@/lib/utils";

/** One rule: what it does at the left, its control at the right. */
function RuleRow({
  title,
  description,
  htmlFor,
  wraps = true,
  children,
}: {
  title: string;
  description: string;
  htmlFor: string;
  /** Puts the control under the words on a phone; a switch stays beside them. */
  wraps?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div data-schedule-rule-row className={cn("dg-rule-row", wraps && "dg-rule-row--wraps")}>
      <div className="dg-rule-row-text">
        <label htmlFor={htmlFor} className="dg-rule-row-title">
          {title}
        </label>
        <p className="dg-rule-row-description">{description}</p>
      </div>
      <div className="dg-rule-row-control">{children}</div>
    </div>
  );
}

function RuleCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <SectionCard noPadding>
      <div className="dg-card-header-bar">
        <h2 className="dg-card-title">{title}</h2>
      </div>
      <div className="dg-rule-list">{children}</div>
    </SectionCard>
  );
}

const VISIBILITY_OPTIONS: { value: OpenShiftVisibilityMode; label: string }[] = [
  { value: "matched", label: "Shifts that fit their schedule" },
  { value: "always", label: "All shifts they qualify for" },
  { value: "hidden", label: "None" },
];

const VISIBILITY_EFFECT: Record<OpenShiftVisibilityMode, string> = {
  matched: "Staff see the ones they qualify for that don't overlap their own shifts.",
  always: "Staff see every one they qualify for, even if it overlaps their own shifts.",
  hidden: "Staff don't see them.",
};

type DayOffChoice = number | "none";

export default function ScheduleRules({
  organization,
  absenceTypes = [],
  onOrganizationSave,
}: {
  organization: Organization;
  absenceTypes?: AbsenceType[];
  onOrganizationSave: (o: Organization) => void;
}) {
  const organizationMentoredCredit =
    organization.coverageRuleConfig?.mentoredCoverageCreditPercent ?? 100;
  const savedDayOff = organization.coverageRuleConfig?.dayOffAbsenceTypeId;
  const resolvedDayOff = resolveDayOffAbsenceType(organization.coverageRuleConfig, absenceTypes);
  const organizationDayOff: DayOffChoice = resolvedDayOff?.absenceType.id ?? "none";
  // Auto-build uses a detected absence whether or not it is saved, so it is not a change.
  const dayOffDetected = resolvedDayOff?.detected === true && savedDayOff === undefined;
  const [dayOffChoice, setDayOffChoice] = useState<DayOffChoice>(organizationDayOff);
  const [enforceConflictPrevention, setEnforceConflictPrevention] = useState(
    organization.enforceConflictPrevention,
  );
  const organizationRequestsNeedApproval = organization.requestsNeedApproval ?? true;
  const [requestsNeedApproval, setRequestsNeedApproval] = useState(
    organizationRequestsNeedApproval,
  );
  const [payPeriodStartDate, setPayPeriodStartDate] = useState(
    organization.payPeriodStartDate ?? "",
  );
  const [mentoredCoverageCreditPercent, setMentoredCoverageCreditPercent] = useState(
    organizationMentoredCredit,
  );
  const organizationCoverageGapVisibility =
    organization.openShiftVisibility?.coverageGap ?? DEFAULT_OPEN_SHIFT_VISIBILITY.coverageGap;
  const organizationCalloffVisibility =
    organization.openShiftVisibility?.calloff ?? DEFAULT_OPEN_SHIFT_VISIBILITY.calloff;
  const [coverageGapVisibility, setCoverageGapVisibility] = useState<OpenShiftVisibilityMode>(
    organizationCoverageGapVisibility,
  );
  const [calloffVisibility, setCalloffVisibility] = useState<OpenShiftVisibilityMode>(
    organizationCalloffVisibility,
  );
  const [saving, setSaving] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const resetForm = useCallback(() => {
    setEnforceConflictPrevention(organization.enforceConflictPrevention);
    setRequestsNeedApproval(organizationRequestsNeedApproval);
    setPayPeriodStartDate(organization.payPeriodStartDate ?? "");
    setMentoredCoverageCreditPercent(organizationMentoredCredit);
    setDayOffChoice(organizationDayOff);
    setCoverageGapVisibility(organizationCoverageGapVisibility);
    setCalloffVisibility(organizationCalloffVisibility);
  }, [
    organizationMentoredCredit,
    organizationDayOff,
    organization.enforceConflictPrevention,
    organizationRequestsNeedApproval,
    organization.payPeriodStartDate,
    organizationCoverageGapVisibility,
    organizationCalloffVisibility,
  ]);

  // Only a changed rule resets the form. Another section's save keeps edits made here.
  useEffect(() => {
    resetForm();
  }, [resetForm]);

  const hasEdits =
    enforceConflictPrevention !== organization.enforceConflictPrevention ||
    requestsNeedApproval !== organizationRequestsNeedApproval ||
    payPeriodStartDate !== (organization.payPeriodStartDate ?? "") ||
    mentoredCoverageCreditPercent !== organizationMentoredCredit ||
    dayOffChoice !== organizationDayOff ||
    coverageGapVisibility !== organizationCoverageGapVisibility ||
    calloffVisibility !== organizationCalloffVisibility;

  const turnsOffApproval = organizationRequestsNeedApproval && !requestsNeedApproval;

  const handleSave = useCallback(async () => {
    if (!organization.updatedAt) {
      toast.error(changedElsewhereMessage("these settings"));
      return;
    }

    setSaving(true);
    try {
      const result = await saveOrganizationSettingsWithRecovery({
        baseline: organization,
        input: {
          orgId: organization.id,
          expectedUpdatedAt: organization.updatedAt,
          enforceConflictPrevention,
          requestsNeedApproval,
          payPeriodStartDate: payPeriodStartDate || null,
          coverageRuleConfig: {
            ...(organization.coverageRuleConfig ?? {}),
            mentoredCoverageCreditPercent,
            dayOffAbsenceTypeId: dayOffChoice === "none" ? null : dayOffChoice,
          },
          openShiftVisibility: {
            coverageGap: coverageGapVisibility,
            calloff: calloffVisibility,
          },
        },
      });
      onOrganizationSave(result.organization);
      if (result.status === "changed_elsewhere") {
        setEnforceConflictPrevention(result.organization.enforceConflictPrevention);
        setRequestsNeedApproval(result.organization.requestsNeedApproval ?? true);
        setPayPeriodStartDate(result.organization.payPeriodStartDate ?? "");
        setMentoredCoverageCreditPercent(
          result.organization.coverageRuleConfig?.mentoredCoverageCreditPercent ?? 100,
        );
        setDayOffChoice(
          resolveDayOffAbsenceType(result.organization.coverageRuleConfig, absenceTypes)
            ?.absenceType.id ?? "none",
        );
        setCoverageGapVisibility(
          result.organization.openShiftVisibility?.coverageGap ??
            DEFAULT_OPEN_SHIFT_VISIBILITY.coverageGap,
        );
        setCalloffVisibility(
          result.organization.openShiftVisibility?.calloff ?? DEFAULT_OPEN_SHIFT_VISIBILITY.calloff,
        );
        toast.info("Schedule rules were refreshed to the latest saved values.");
      } else {
        toast.success("Schedule rules saved");
      }
    } catch (err) {
      toast.error(changeFailedMessage("Couldn't save that setting. Try again."));
    } finally {
      setSaving(false);
      setConfirmOpen(false);
    }
  }, [
    calloffVisibility,
    coverageGapVisibility,
    dayOffChoice,
    enforceConflictPrevention,
    mentoredCoverageCreditPercent,
    onOrganizationSave,
    requestsNeedApproval,
    organization.coverageRuleConfig,
    organization.id,
    organizationMentoredCredit,
    organization.updatedAt,
    payPeriodStartDate,
  ]);

  return (
    <UnsavedChangesScope>
      <RuleCard title="Building the schedule">
        <RuleRow
          title="Block overlapping shifts"
          description="Stops anyone from being scheduled for two shifts at the same time."
          htmlFor="block-overlapping-shifts"
          wraps={false}
        >
          <Switch
            id="block-overlapping-shifts"
            checked={enforceConflictPrevention}
            onChange={setEnforceConflictPrevention}
            ariaLabel="Block overlapping shifts"
          />
        </RuleRow>
        <RuleRow
          title="Day off absence"
          description="Auto-build puts this on people's empty days, up to 2 a week. Choose None to leave them empty."
          htmlFor="day-off-absence"
        >
          <CustomSelect
            id="day-off-absence"
            value={dayOffChoice}
            onChange={setDayOffChoice}
            options={[
              ...absenceTypes
                .filter((type) => !type.archivedAt)
                .map((type) => ({
                  value: type.id as DayOffChoice,
                  label: `${type.name} (${type.label})`,
                })),
              { value: "none" as DayOffChoice, label: "None" },
            ]}
          />
        </RuleRow>
        <RuleRow
          title="Mentored staff in coverage"
          description="How much a mentored person counts toward the staff a shift needs."
          htmlFor="mentored-coverage-credit"
        >
          <CustomSelect
            id="mentored-coverage-credit"
            value={mentoredCoverageCreditPercent}
            onChange={setMentoredCoverageCreditPercent}
            options={[
              { value: 100, label: "Counts fully" },
              { value: 50, label: "Counts as half" },
              { value: 0, label: "Does not count" },
            ]}
          />
        </RuleRow>
        <RuleRow
          title="Pay period start"
          description="Lines up the 2 Weeks view with your pay periods. Leave it blank to follow calendar weeks."
          htmlFor="pay-period-start-date"
        >
          <CalendarDatePicker
            id="pay-period-start-date"
            value={payPeriodStartDate}
            onChange={setPayPeriodStartDate}
            label="Pay period start"
            allowClear
          />
        </RuleRow>
      </RuleCard>

      <RuleCard title="Pickups and swaps">
        <RuleRow
          title="Require approval for pickups and swaps"
          description={
            requestsNeedApproval
              ? "A manager approves each one before the schedule changes."
              : "The schedule changes at once, and approvers get an alert. Call-offs, days with unpublished changes, and anyone passing 5 days or 40 hours still need approval."
          }
          htmlFor="require-request-approval"
          wraps={false}
        >
          <Switch
            id="require-request-approval"
            checked={requestsNeedApproval}
            onChange={setRequestsNeedApproval}
            ariaLabel="Require approval for pickups and swaps"
          />
        </RuleRow>
        <RuleRow
          title="Show coverage shortages to staff"
          description={`Shifts that still need staff. ${VISIBILITY_EFFECT[coverageGapVisibility]}`}
          htmlFor="open-shift-coverage-visibility"
        >
          <CustomSelect
            id="open-shift-coverage-visibility"
            value={coverageGapVisibility}
            onChange={setCoverageGapVisibility}
            options={VISIBILITY_OPTIONS}
          />
        </RuleRow>
        <RuleRow
          title="Show called-off shifts to staff"
          description={`Shifts left open by a call-off. ${VISIBILITY_EFFECT[calloffVisibility]}`}
          htmlFor="open-shift-calloff-visibility"
        >
          <CustomSelect
            id="open-shift-calloff-visibility"
            value={calloffVisibility}
            onChange={setCalloffVisibility}
            options={VISIBILITY_OPTIONS}
          />
        </RuleRow>
      </RuleCard>

      <UnsavedChangesBar
        dirty={hasEdits}
        saving={saving}
        onDiscard={resetForm}
        onSave={() => (turnsOffApproval ? setConfirmOpen(true) : handleSave())}
      />

      {confirmOpen && (
        <ConfirmDialog
          title="Turn off approval for pickups and swaps?"
          message="New pickups and swaps change the schedule without approval. Requests already waiting still need an answer."
          confirmLabel="Save"
          variant="info"
          isLoading={saving}
          onConfirm={() => handleSave()}
          onCancel={() => setConfirmOpen(false)}
        />
      )}
    </UnsavedChangesScope>
  );
}
