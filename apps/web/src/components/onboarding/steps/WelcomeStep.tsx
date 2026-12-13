"use client";

import { DubGridStackedLockup } from "@/components/Logo";
import { Button } from "@/components/Button";
import { DashboardIcon, ScheduleIcon, PeopleIcon, ShieldIcon } from "@/components/icons/NavIcons";
import OnboardingCard, { type OnboardingCardItem } from "./OnboardingCard";
import { useOnboardingOrgName } from "./useFinishOnboarding";

const SETUP_FEATURES: OnboardingCardItem[] = [
  {
    icon: <DashboardIcon size={20} />,
    title: "Dashboard and insights",
    desc: "Coverage and staffing for the current period",
  },
  { icon: <ScheduleIcon size={20} />, title: "Scheduling", desc: "Build and publish schedules" },
  {
    icon: <PeopleIcon size={20} />,
    title: "Staff management",
    desc: "Your staff and their details",
  },
  {
    icon: <ShieldIcon size={20} />,
    title: "Full control",
    desc: "Set up your organization and choose what each Admin can do",
  },
];

/** The first page of first setup: what is about to happen, and how long it takes. */
export default function WelcomeStep({ onNext }: { onNext: () => void }) {
  const orgName = useOnboardingOrgName();

  return (
    <div className="dg-onb-hero">
      <div className="dg-onb-hero-logo">
        <DubGridStackedLockup />
      </div>
      <h1 className="dg-onb-hero-title">Let’s set up {orgName ?? "your organization"}</h1>
      <p className="dg-onb-hero-lede">
        Four short steps, about five minutes. You can change any of it later in Settings.
      </p>

      <div className="dg-onb-cards">
        {SETUP_FEATURES.map((feature) => (
          <OnboardingCard key={feature.title} {...feature} />
        ))}
      </div>

      <Button
        onClick={onNext}
        type="button"
        className="dg-btn dg-btn-primary dg-btn-lg dg-onb-hero-action"
      >
        Start setup
      </Button>
    </div>
  );
}
