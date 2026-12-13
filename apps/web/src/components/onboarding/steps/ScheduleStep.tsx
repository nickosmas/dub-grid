"use client";

import { useConfirmLeave } from "@/components/NavigationGuardProvider";
import { pluralLabelNoun, singularLabelNoun, DEFAULT_ORGANIZATION_LABELS } from "@dubgrid/domain";
import { useState, useCallback } from "react";
import StepLayout from "../StepLayout";
import CompositeSection from "./CompositeSection";
import { DisplayModeSample, DISPLAY_MODES } from "@/components/settings/DisplayMode";
import { Button } from "@/components/Button";
import ShiftCategoriesSettings from "@/components/settings/ShiftCategories";
import JobsSettings from "@/components/settings/Jobs";
import { useOrganizationData } from "@/hooks";
import { saveOrganizationSettingsWithRecovery } from "@/features/organization/client";
import { toast } from "sonner";
import * as Sentry from "@/lib/sentry";
import type { ShiftDisplayMode } from "@/types";

interface ScheduleStepProps {
  onNext: () => void;
  onBack: () => void;
}

/**
 * Schedule = display mode + shift categories + jobs on one screen.
 * Replaces DisplayModeStep, ShiftsStep, JobsStep.
 */
export default function ScheduleStep({ onNext, onBack }: ScheduleStepProps) {
  const {
    org,
    shiftCategories,
    focusAreas,
    jobs,
    orgRoles,
    certifications,
    departments,
    setOrg,
    setShiftCategories,
    setJobs,
  } = useOrganizationData({ includeAssignmentDefinitionCompatibility: false });

  const [selectedMode, setSelectedMode] = useState<ShiftDisplayMode>(
    org?.shiftDisplayMode ?? "code",
  );
  const [savingMode, setSavingMode] = useState(false);

  const saveDisplayMode = useCallback(async () => {
    if (!org) return true;
    if (selectedMode === org.shiftDisplayMode) return true;
    setSavingMode(true);
    try {
      if (!org.updatedAt) {
        throw new Error("Organization settings are out of date. Refresh and try again.");
      }
      const result = await saveOrganizationSettingsWithRecovery({
        baseline: org,
        input: {
          orgId: org.id,
          expectedUpdatedAt: org.updatedAt,
          shiftDisplayMode: selectedMode,
        },
      });
      setOrg(result.organization);
      if (result.status === "changed_elsewhere") {
        setSelectedMode(result.organization.shiftDisplayMode);
        toast.info("Display settings were refreshed to the latest saved value.");
        return false;
      }
      return true;
    } catch (err) {
      Sentry.captureException(err);
      toast.error("We couldn't save that display setting. Try again.");
      return false;
    } finally {
      setSavingMode(false);
    }
  }, [org, selectedMode, setOrg]);

  // Continue saves the display mode only; a shift or job row left open with
  // edits asks to be saved or discarded before the step moves on.
  const confirmLeave = useConfirmLeave();
  const handleNext = useCallback(async () => {
    const ok = await saveDisplayMode();
    if (ok) confirmLeave(onNext);
  }, [confirmLeave, saveDisplayMode, onNext]);

  if (!org) return null;

  const hasCategories = shiftCategories.length > 0;
  const hasJobs = jobs.length > 0;

  return (
    <StepLayout
      title="Schedule"
      onNext={handleNext}
      onBack={onBack}
      nextDisabled={savingMode || !hasCategories || !hasJobs}
      nextLoading={savingMode}
      wide
    >
      <CompositeSection title="Display mode">
        <div className="dg-onb-modes" role="radiogroup" aria-label="Display mode">
          {DISPLAY_MODES.map((mode) => {
            const isActive = selectedMode === mode.id;
            return (
              <Button
                key={mode.id}
                type="button"
                role="radio"
                aria-checked={isActive}
                onClick={() => setSelectedMode(mode.id)}
                className={`dg-onb-mode${isActive ? " is-active" : ""}`}
              >
                <span className="dg-onb-mode-head">
                  <span className="dg-onb-radio" aria-hidden="true" />
                  <span className="dg-onb-mode-title">{mode.title}</span>
                </span>
                <span className="dg-onb-mode-desc">{mode.description}</span>
                <DisplayModeSample mode={mode.id} shiftCategories={shiftCategories} jobs={jobs} />
              </Button>
            );
          })}
        </div>
      </CompositeSection>

      <CompositeSection
        title="Shifts"
        description={`The shifts worked in each ${singularLabelNoun(org.focusAreaLabel || DEFAULT_ORGANIZATION_LABELS.focusArea)}, such as Day, Evening and Night.`}
      >
        <ShiftCategoriesSettings
          shiftCategories={shiftCategories}
          focusAreas={focusAreas}
          orgId={org.id}
          onChange={setShiftCategories}
          canManageScheduleDefinitions={true}
        />
      </CompositeSection>

      <CompositeSection
        title="Jobs"
        description={`Responsibilities such as Supervisor, Mentor or Nurse, placed on the departments, ${pluralLabelNoun(org.focusAreaLabel || DEFAULT_ORGANIZATION_LABELS.focusArea)} and shifts where they apply.`}
      >
        <JobsSettings
          jobs={jobs}
          orgId={org.id}
          orgRoles={orgRoles}
          certifications={certifications}
          departments={departments}
          focusAreas={focusAreas}
          shiftCategories={shiftCategories}
          roleLabel={org.roleLabel || "Roles"}
          certificationLabel={org.certificationLabel || "Certifications"}
          onChange={setJobs}
          canManageScheduleDefinitions={true}
        />
      </CompositeSection>

      {(!hasCategories || !hasJobs) && (
        <p className="dg-onb-requirement">
          {!hasCategories
            ? "Add at least one shift to continue."
            : "Add at least one job to continue."}
        </p>
      )}
    </StepLayout>
  );
}
