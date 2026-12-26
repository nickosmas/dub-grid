"use client";

import { useConfirmLeave } from "@/components/NavigationGuardProvider";
import { useMemo, useRef } from "react";
import { useOnboardingState, type StepConfig } from "./useOnboardingState";
import WizardShell from "./WizardShell";

import WelcomeStep from "./steps/WelcomeStep";
import IdentityStep from "./steps/IdentityStep";
import StructureStep from "./steps/StructureStep";
import ScheduleStep from "./steps/ScheduleStep";
import InviteTeamStep from "./steps/InviteTeamStep";
import CompletionStep from "./steps/CompletionStep";
import OrientationStep from "./steps/OrientationStep";
import StaffWelcomeStep from "./steps/StaffWelcomeStep";

interface OnboardingWizardProps {
  role: string;
  orgId: string;
  userId: string;
  isOrgSetup: boolean;
}

const SUPER_ADMIN_STEPS: StepConfig[] = [
  { id: "welcome", label: "Welcome" },
  { id: "identity", label: "Identity" },
  { id: "structure", label: "Structure" },
  { id: "schedule", label: "Schedule" },
  { id: "invite-team", label: "Invite team" },
  { id: "completion", label: "Done" },
];

// Orientation is one page per role: everything it says fits on it, so it has
// no step bar and nothing to skip.
const ADMIN_STEPS: StepConfig[] = [{ id: "orientation", label: "Welcome" }];
const SA_ORIENTATION_STEPS: StepConfig[] = [{ id: "sa-orientation", label: "Welcome" }];
const USER_STEPS: StepConfig[] = [{ id: "staff-welcome", label: "Welcome" }];

const CENTERED_STEPS = new Set([
  "welcome",
  "completion",
  "staff-welcome",
  "orientation",
  "sa-orientation",
]);

export default function OnboardingWizard({
  role,
  orgId,
  userId,
  isOrgSetup,
}: OnboardingWizardProps) {
  // Freeze the variant at mount: as the user fills in shifts/jobs during
  // ScheduleStep, setupStatus.isComplete can flip true, which would otherwise
  // re-render the wizard from the config flow into the orientation flow and
  // clamp the user from Schedule straight past the rest of setup.
  const isOrgSetupAtMountRef = useRef(isOrgSetup);
  const effectiveIsOrgSetup = isOrgSetupAtMountRef.current;

  // The role is frozen for the same reason. usePermissions re-resolves on the
  // organization_memberships change event, which is exactly what a promotion
  // fires, so an unfrozen role swapped one flow for another mid-wizard.
  const roleAtMountRef = useRef(role);
  const effectiveRole = roleAtMountRef.current;

  const { steps, variant } = useMemo(() => {
    if (effectiveRole === "super_admin") {
      return effectiveIsOrgSetup
        ? { steps: SA_ORIENTATION_STEPS, variant: "sa-orientation" }
        : { steps: SUPER_ADMIN_STEPS, variant: "sa-config" };
    }
    if (effectiveRole === "admin") return { steps: ADMIN_STEPS, variant: "admin" };
    return { steps: USER_STEPS, variant: "user" };
  }, [effectiveRole, effectiveIsOrgSetup]);
  const { currentStepIndex, currentStep, goNext, goBack, completeOnboarding } = useOnboardingState(
    userId,
    orgId,
    steps,
    variant,
  );
  // Back drops the step's unsaved edits; Continue saves them, so it isn't guarded here.
  const confirmLeave = useConfirmLeave();
  const back = () => confirmLeave(goBack);

  function renderStep() {
    switch (currentStep.id) {
      case "welcome":
        return <WelcomeStep onNext={goNext} />;
      case "identity":
        return <IdentityStep onNext={goNext} onBack={back} />;
      case "structure":
        return <StructureStep onNext={goNext} onBack={back} />;
      case "schedule":
        return <ScheduleStep onNext={goNext} onBack={back} />;
      case "invite-team":
        return <InviteTeamStep onNext={goNext} onBack={back} />;
      case "completion":
        return <CompletionStep onComplete={completeOnboarding} />;
      case "orientation":
        return <OrientationStep superAdmin={false} onComplete={completeOnboarding} />;
      case "sa-orientation":
        return <OrientationStep superAdmin onComplete={completeOnboarding} />;
      case "staff-welcome":
        return <StaffWelcomeStep onComplete={completeOnboarding} />;
      default:
        return null;
    }
  }

  return (
    <WizardShell
      steps={steps}
      currentStepIndex={currentStepIndex}
      stepsComplete={currentStep.id === "completion"}
      centerContent={CENTERED_STEPS.has(currentStep.id)}
    >
      {renderStep()}
    </WizardShell>
  );
}
