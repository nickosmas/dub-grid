import type { SectionId } from "@/components/settings/nav-config";
import type { CoachStep } from "./coach-steps";

export interface SettingsTourFacts {
  /** The sections this person can open. */
  sections: SectionId[];
  /** What this organization calls them, such as "roles" and "certifications". */
  rolesLabel: string;
  certificationsLabel: string;
}

type SettingsStep = Omit<CoachStep, "id" | "view"> & { section: SectionId };

/** Settings, one section after another: what each changes on other pages. */
export function settingsTourSteps({
  sections,
  rolesLabel,
  certificationsLabel,
}: SettingsTourFacts): CoachStep[] {
  const steps: SettingsStep[] = [
    {
      section: "org-labels",
      target: "settings-title",
      side: "bottom",
      title: "Labels change words, not how things work",
      body: "Use the names your staff already know. They replace ours across the app.",
    },
    {
      section: "org-display",
      target: "settings-staff-see",
      side: "top",
      title: "These change only what staff see",
      body: "People who edit or publish the schedule still see everything.",
    },
    {
      section: "schedule-rules",
      target: "settings-day-off",
      side: "top",
      title: "A day off isn’t counted as an absence",
      body: "Reports leave it out. Choose None if you’d rather Auto-build left those days empty.",
    },
    {
      section: "schedule-jobs",
      target: "settings-title",
      side: "bottom",
      title: "A job decides who can work it",
      body: `Each job has its own ${rolesLabel} and ${certificationsLabel} that qualify someone. Auto-build never schedules anyone else on it.`,
    },
    {
      section: "schedule-absence-types",
      target: "settings-title",
      side: "bottom",
      title: "Removing one keeps its history",
      body: "Past days still show an absence you’ve used and removed. Nobody can be given it again.",
    },
    {
      section: "schedule-coverage",
      target: "settings-title",
      side: "bottom",
      title: "These numbers decide which shifts are short",
      body: "The schedule and Auto-build both go by them. Changing a number doesn’t move anyone.",
    },
    {
      section: "org-billing",
      target: "settings-title",
      side: "bottom",
      title: "Someone suspended still takes a seat",
      body: "Someone away takes one only if they can manage. Someone offboarded never does.",
    },
  ];
  return steps
    .filter(({ section }) => sections.includes(section))
    .map(({ section, ...step }) => ({ ...step, id: section, view: `settings-${section}` }));
}
