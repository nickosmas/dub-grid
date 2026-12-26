"use client";

import {
  DashboardIcon,
  PeopleIcon,
  ScheduleIcon,
  SettingsIcon,
  ShieldIcon,
} from "@/components/icons/NavIcons";
import { DubGridStackedLockup } from "@/components/Logo";
import OnboardingCard, { type OnboardingCardItem } from "./OnboardingCard";
import { useOnboardingOrgName } from "./useFinishOnboarding";
import { WelcomeActions } from "./WelcomeActions";

const PEOPLE: OnboardingCardItem = {
  icon: <PeopleIcon size={20} />,
  title: "People",
  desc: "Your staff directory, invitations, and each person's details.",
};
const SETTINGS: OnboardingCardItem = {
  icon: <SettingsIcon size={20} />,
  title: "Settings",
  desc: "Departments, shifts, jobs, and how your organization works.",
};

const ADMIN_PAGES: OnboardingCardItem[] = [
  {
    icon: <DashboardIcon size={20} />,
    title: "Dashboard",
    desc: "Coverage, shift totals, and shortcuts for today.",
  },
  {
    icon: <ScheduleIcon size={20} />,
    title: "Schedule",
    desc: "View, edit, and publish your team's shifts.",
  },
  PEOPLE,
  SETTINGS,
];

const SUPER_ADMIN_PAGES: OnboardingCardItem[] = [
  {
    icon: <DashboardIcon size={20} />,
    title: "Dashboard and insights",
    desc: "Coverage, staffing, and shortcuts for today.",
  },
  {
    icon: <ScheduleIcon size={20} />,
    title: "Schedule",
    desc: "Build and publish schedules, with recurring schedules and overlap checks.",
  },
  PEOPLE,
  SETTINGS,
  {
    icon: <ShieldIcon size={20} />,
    title: "Admin management",
    desc: "Invite Admins and choose what each one can do.",
  },
];

/** An Admin's or Super Admin's whole onboarding: their role, and the pages they'll use. */
export default function OrientationStep({
  superAdmin,
  onComplete,
}: {
  superAdmin: boolean;
  onComplete: () => Promise<void>;
}) {
  const orgName = useOnboardingOrgName();
  const pages = superAdmin ? SUPER_ADMIN_PAGES : ADMIN_PAGES;
  const role = superAdmin
    ? "You’re a Super Admin here, with full access."
    : "You’re an Admin here.";

  return (
    <div className="dg-onb-hero">
      <div className="dg-onb-hero-logo">
        <DubGridStackedLockup />
      </div>
      <h1 className="dg-onb-hero-title">Welcome to {orgName ?? "DubGrid"}</h1>
      <p className="dg-onb-hero-lede">{role} These are the pages you’ll use.</p>

      <div className="dg-onb-list">
        {pages.map((page) => (
          <OnboardingCard key={page.title} {...page} />
        ))}
      </div>

      <WelcomeActions onComplete={onComplete} />
    </div>
  );
}
