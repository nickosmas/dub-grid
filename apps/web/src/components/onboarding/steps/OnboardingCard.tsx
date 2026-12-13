import type { ReactNode } from "react";

export interface OnboardingCardItem {
  icon: ReactNode;
  title: string;
  desc: string;
}

/** One row of an onboarding list: an icon tile, a title and a line under it. */
export default function OnboardingCard({
  icon,
  title,
  desc,
  aside,
}: OnboardingCardItem & { aside?: ReactNode }) {
  return (
    <div className="dg-onb-card">
      <div className="dg-onb-card-icon">{icon}</div>
      <div className="dg-onb-card-body">
        <div className="dg-onb-card-title">{title}</div>
        <div className="dg-onb-card-desc">{desc}</div>
      </div>
      {aside}
    </div>
  );
}
