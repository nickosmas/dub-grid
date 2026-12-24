"use client";

import { Check } from "lucide-react";
import { Button } from "@/components/Button";
import { ButtonLoading } from "@/components/ButtonSpinner";
import { useFinishOnboarding, useOnboardingOrgName } from "./useFinishOnboarding";

/** The end of first setup: the organization is ready, and the next two things in order. */
export default function CompletionStep({ onComplete }: { onComplete: () => Promise<void> }) {
  const orgName = useOnboardingOrgName();
  const { finish, finishing } = useFinishOnboarding(onComplete, "/people");

  return (
    <div className="dg-onb-hero">
      <div className="dg-onb-done-mark" aria-hidden="true">
        <Check size={40} strokeWidth={3} />
      </div>
      <h1 className="dg-onb-hero-title">{orgName ?? "Your organization"} is ready</h1>
      <p className="dg-onb-hero-lede">
        Next, add your staff on People. Then build your first schedule.
      </p>
      <Button
        onClick={() => finish()}
        disabled={finishing}
        type="button"
        className="dg-btn dg-btn-primary dg-btn-lg"
      >
        <ButtonLoading loading={finishing}>Go to People</ButtonLoading>
      </Button>
    </div>
  );
}
