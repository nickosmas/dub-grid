"use client";

import { ArrowRightLeft } from "lucide-react";
import { DubGridStackedLockup } from "@/components/Logo";
import { Button } from "@/components/Button";
import { ButtonLoading } from "@/components/ButtonSpinner";
import { PeopleIcon, ScheduleIcon } from "@/components/icons/NavIcons";
import GetTheAppCard from "./GetTheAppCard";
import OnboardingCard, { type OnboardingCardItem } from "./OnboardingCard";
import { useFinishOnboarding, useOnboardingOrgName } from "./useFinishOnboarding";

const STAFF_FEATURES: OnboardingCardItem[] = [
  {
    icon: <ScheduleIcon size={20} />,
    title: "Your schedule",
    desc: "Your shifts on Dashboard, everyone’s on Schedule.",
  },
  {
    icon: <ArrowRightLeft size={20} />,
    title: "Shift requests",
    desc: "Pick up, swap or call off a shift, and see the answer.",
  },
  {
    icon: <PeopleIcon size={20} />,
    title: "Your team",
    desc: "Who you work with, and who’s on today.",
  },
];

/** A staff member's whole onboarding: what is here, then the app. */
export default function StaffWelcomeStep({ onComplete }: { onComplete: () => Promise<void> }) {
  const orgName = useOnboardingOrgName();
  const { finish, finishing } = useFinishOnboarding(onComplete, "/dashboard");

  return (
    <div className="dg-onb-hero">
      <div className="dg-onb-hero-logo">
        <DubGridStackedLockup />
      </div>
      <h1 className="dg-onb-hero-title">Welcome to {orgName ?? "DubGrid"}</h1>
      <p className="dg-onb-hero-lede">Your shifts, your requests and your team, in one place.</p>

      <div className="dg-onb-list">
        {STAFF_FEATURES.map((feature) => (
          <OnboardingCard key={feature.title} {...feature} />
        ))}
        <GetTheAppCard />
      </div>

      <Button
        onClick={() => finish()}
        disabled={finishing}
        type="button"
        className="dg-btn dg-btn-primary dg-btn-lg dg-onb-hero-action"
      >
        <ButtonLoading loading={finishing}>Go to Dashboard</ButtonLoading>
      </Button>
    </div>
  );
}
