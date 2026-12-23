"use client";

import { Button } from "@/components/Button";
import { ButtonLoading } from "@/components/ButtonSpinner";
import {
  DashboardIcon,
  PeopleIcon,
  ScheduleIcon,
  SettingsIcon,
  ShieldIcon,
} from "@/components/icons/NavIcons";
import { guidesFor } from "@/features/guides/guides";
import { openGuideList } from "@/features/guides/guide-store";
import { usePermissions } from "@/hooks";
import OnboardingCard, { type OnboardingCardItem } from "./OnboardingCard";
import { useFinishOnboarding, useOnboardingOrgName } from "./useFinishOnboarding";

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
  const { finish, finishing } = useFinishOnboarding(onComplete, "/dashboard");
  const canLearn = guidesFor(usePermissions()).length > 0;
  const pages = superAdmin ? SUPER_ADMIN_PAGES : ADMIN_PAGES;
  const role = superAdmin
    ? "You’re a super admin here, with full access."
    : "You’re an administrator here.";

  return (
    <div className="dg-onb-step">
      <div className="dg-onb-step-header">
        <h1 className="dg-onb-title">Welcome to {orgName ?? "DubGrid"}</h1>
        <p className="dg-onb-description">{role} These are the pages you’ll use.</p>
      </div>

      <div className="dg-onb-step-content dg-onb-list">
        {pages.map((page) => (
          <OnboardingCard key={page.title} {...page} />
        ))}
      </div>

      <div className={canLearn ? "dg-onb-nav dg-onb-nav--pair" : "dg-onb-nav dg-onb-nav--end"}>
        <Button
          onClick={() => finish()}
          disabled={finishing}
          type="button"
          className={canLearn ? "dg-btn dg-btn-secondary" : "dg-btn dg-btn-primary"}
        >
          <ButtonLoading loading={finishing}>Go to Dashboard</ButtonLoading>
        </Button>
        {canLearn && (
          <Button
            onClick={() => finish(openGuideList)}
            disabled={finishing}
            type="button"
            className="dg-btn dg-btn-primary"
          >
            Learn DubGrid
          </Button>
        )}
      </div>
    </div>
  );
}
