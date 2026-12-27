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
import { UnsavedChangesBar } from "@/components/ui/UnsavedChangesBar";

const ruleTitleStyle: React.CSSProperties = {
  fontSize: "var(--dg-fs-body-sm)",
  fontWeight: 600,
  color: "var(--dg-color-text-primary)",
};

const ruleDescriptionStyle: React.CSSProperties = {
  fontSize: "var(--dg-type-field-title-size)",
  fontWeight: 400,
  color: "var(--dg-color-text-muted)",
  lineHeight: 1.5,
  marginTop: 3,
};

// `flex-start` keeps each rule's control at its content width instead of
// stretching it across the card.
const ruleRowStyle: React.CSSProperties = {
  display: "flex",
  flexDirection: "column",
  alignItems: "flex-start",
  gap: 10,
  padding: "18px 0",
  borderTop: "1px solid var(--dg-color-border-light)",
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

  useEffect(() => {
    resetForm();
  }, [resetForm, organization.coverageRuleConfig, organization.updatedAt]);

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
      toast.error(changeFailedMessage("We couldn't save that setting. Try again."));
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

  const visibilityOptions: { value: OpenShiftVisibilityMode; label: string }[] = [
    { value: "matched", label: "When it fits their availability" },
    { value: "always", label: "Always show" },
    { value: "hidden", label: "Hidden" },
  ];

  return (
    <SectionCard
      saveBar={
        <UnsavedChangesBar
          dirty={hasEdits}
          saving={saving}
          onDiscard={resetForm}
          onSave={() => (turnsOffApproval ? setConfirmOpen(true) : handleSave())}
        />
      }
    >
      <div style={{ display: "flex", flexDirection: "column" }}>
        <div
          data-schedule-rule-row
          style={{
            ...ruleRowStyle,
            flexDirection: "row",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 16,
            paddingTop: 0,
            borderTop: "none",
          }}
        >
          <div>
            <div style={ruleTitleStyle}>Block overlapping shifts</div>
            <div style={ruleDescriptionStyle}>
              Two shifts on the same day can't overlap. The shift editor also checks the day before
              and after.
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexShrink: 0 }}>
            <Switch
              checked={enforceConflictPrevention}
              onChange={setEnforceConflictPrevention}
              ariaLabel="Block overlapping shifts"
            />
          </div>
        </div>

        <div
          data-schedule-rule-row
          style={{
            ...ruleRowStyle,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 16,
          }}
        >
          <div>
            <div style={ruleTitleStyle}>Require approval for pickups and swaps</div>
            <div style={ruleDescriptionStyle}>
              {requestsNeedApproval
                ? "A manager approves each one before the schedule changes."
                : "The schedule changes as soon as a teammate claims a shift or accepts a request, and everyone who approves requests gets an alert. Call-offs, days with unpublished changes, and anyone passing 5 days or 40 hours of work still need approval."}
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexShrink: 0 }}>
            <Switch
              checked={requestsNeedApproval}
              onChange={setRequestsNeedApproval}
              ariaLabel="Require approval for pickups and swaps"
            />
          </div>
        </div>

        <div data-schedule-rule-row style={ruleRowStyle}>
          <div>
            <label htmlFor="pay-period-start-date" style={ruleTitleStyle}>
              Biweekly pay period start date
            </label>
            <div style={ruleDescriptionStyle}>
              Lines up the 2 Weeks view with your pay periods. Leave blank for calendar weeks.
            </div>
          </div>
          <div style={{ maxWidth: 260 }}>
            <CalendarDatePicker
              id="pay-period-start-date"
              value={payPeriodStartDate}
              onChange={setPayPeriodStartDate}
              label="Biweekly pay period start date"
              allowClear
            />
          </div>
        </div>

        <div data-schedule-rule-row style={ruleRowStyle}>
          <div>
            <label htmlFor="mentored-coverage-credit" style={ruleTitleStyle}>
              Mentored coverage credit
            </label>
            <div style={ruleDescriptionStyle}>
              How much a mentored person counts toward coverage.
            </div>
          </div>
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
        </div>

        <div data-schedule-rule-row style={ruleRowStyle}>
          <div>
            <label htmlFor="day-off-absence" style={ruleTitleStyle}>
              Day off absence
            </label>
            <div style={ruleDescriptionStyle}>
              The absence that means a regular day off. Auto-build writes it into the empty days of
              everyone it schedules.
              {dayOffDetected && " Picked from its name."}
            </div>
          </div>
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
        </div>

        <div data-schedule-rule-row style={ruleRowStyle}>
          <div>
            <label htmlFor="open-shift-coverage-visibility" style={ruleTitleStyle}>
              Show coverage shortages to staff
            </label>
            <div style={ruleDescriptionStyle}>
              Open shifts made when a published schedule is short. Schedulers always see them.
            </div>
          </div>
          <CustomSelect
            id="open-shift-coverage-visibility"
            value={coverageGapVisibility}
            onChange={setCoverageGapVisibility}
            options={visibilityOptions}
          />
        </div>

        <div data-schedule-rule-row style={{ ...ruleRowStyle, paddingBottom: 0 }}>
          <div>
            <label htmlFor="open-shift-calloff-visibility" style={ruleTitleStyle}>
              Show call-off vacancies to staff
            </label>
            <div style={ruleDescriptionStyle}>Open shifts left when someone calls off.</div>
          </div>
          <CustomSelect
            id="open-shift-calloff-visibility"
            value={calloffVisibility}
            onChange={setCalloffVisibility}
            options={visibilityOptions}
          />
        </div>

        {confirmOpen && (
          <ConfirmDialog
            title="Turn off approval for pickups and swaps?"
            message="New pickups and swaps will change the schedule without approval. Requests already waiting for approval still need an answer."
            confirmLabel="Save"
            variant="info"
            isLoading={saving}
            onConfirm={() => handleSave()}
            onCancel={() => setConfirmOpen(false)}
          />
        )}
      </div>
    </SectionCard>
  );
}
