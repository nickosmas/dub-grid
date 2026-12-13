"use client";

import { DubGridLogo } from "@/components/Logo";
import StepperBar from "./StepperBar";
import type { StepConfig } from "./useOnboardingState";

interface WizardShellProps {
  steps: StepConfig[];
  currentStepIndex: number;
  /** Every step reads as done, for the completion screen. */
  stepsComplete?: boolean;
  /** Centers the step in the page, for the welcome, done and one-page steps. */
  centerContent?: boolean;
  children: React.ReactNode;
}

/** The onboarding surface: the wordmark, the step bar when there are steps, and the step. */
export default function WizardShell({
  steps,
  currentStepIndex,
  stepsComplete,
  centerContent,
  children,
}: WizardShellProps) {
  return (
    <div className="dg-onb-shell">
      <div className="dg-onb-topbar">
        <div className="dg-onb-brand">
          <DubGridLogo size={28} />
          DubGrid
        </div>
      </div>

      {steps.length > 1 && (
        <div className="dg-onb-stepper">
          <StepperBar steps={steps} currentStepIndex={currentStepIndex} complete={stepsComplete} />
        </div>
      )}

      <div className={`dg-onb-body${centerContent ? " dg-onb-body--center" : ""}`}>
        <div className="dg-onb-content">{children}</div>
      </div>
    </div>
  );
}
