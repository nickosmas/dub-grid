"use client";

import { ADMINISTRATIVE_TEAM_LABELS, DEFAULT_ORGANIZATION_LABELS } from "@dubgrid/domain";
import type { Department, FocusArea } from "@/types";
import { useWizardMode } from "@/components/onboarding/WizardModeContext";
import { DepartmentSection } from "./departments/DepartmentSection";
import { DepartmentWizardSection } from "./departments/DepartmentWizardSection";

interface DepartmentsSettingsProps {
  departments: Department[];
  focusAreas: FocusArea[];
  orgId: string;
  focusAreaLabel: string;
  departmentLabel: string;
  canManageFocusAreas: boolean;
  onDepartmentsChange: (departments: Department[]) => void;
  onFocusAreasChange: (focusAreas: FocusArea[]) => void;
}

export default function DepartmentsSettings({
  departmentLabel,
  canManageFocusAreas,
  ...props
}: DepartmentsSettingsProps) {
  const isWizardMode = useWizardMode();
  const Section = isWizardMode ? DepartmentWizardSection : DepartmentSection;
  const scheduledLabel = departmentLabel || DEFAULT_ORGANIZATION_LABELS.department;
  const shared = { ...props, canEdit: canManageFocusAreas, departmentLabel: scheduledLabel };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <Section
        {...shared}
        type="scheduled"
        title={scheduledLabel}
        description="Shown on the schedule."
      />
      <Section
        {...shared}
        type="management"
        title={ADMINISTRATIVE_TEAM_LABELS.plural}
        description="App access without shifts, like HR or Reception."
      />
    </div>
  );
}
