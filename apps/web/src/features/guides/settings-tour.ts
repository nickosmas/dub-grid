import type { SectionId } from "@/components/settings/nav-config";
import { capitalizeFirst } from "@dubgrid/domain";
import type { CoachStep, PageView } from "./coach-steps";

export interface SettingsTourFacts {
  /** The sections this person can open, in the sidebar's order. */
  sections: SectionId[];
  areasLabel: string;
  rolesLabel: string;
  certificationsLabel: string;
}

/** The page itself, its sidebar, then every section from the top of the sidebar to the bottom. */
export function settingsTourSteps({ sections, ...labels }: SettingsTourFacts): CoachStep[] {
  const words = sectionWords(labels);
  return [
    {
      id: "intro",
      target: "",
      isAlwaysShown: true,
      side: "bottom",
      title: "Settings",
      body: "This is where you set up DubGrid for your organization. Your choices here shape the schedule, your staff list and what people can see. We’ll go through each section in order.",
    },
    {
      id: "sidebar",
      target: "settings-sidebar",
      side: "right",
      title: "Find a setting",
      body: "Settings are grouped by topic, starting with your organization, then your staff and your schedule. Click a section to open it.",
    },
    ...sections.map((section) => ({
      id: section,
      view: `settings-${section}` as PageView,
      target: "settings-title",
      side: "bottom" as const,
      ...words[section],
    })),
  ];
}

function sectionWords({
  areasLabel,
  rolesLabel,
  certificationsLabel,
}: Omit<SettingsTourFacts, "sections">): Record<SectionId, { title: string; body: string }> {
  return {
    "org-general": {
      title: "Organization Details",
      body: "These are the basic details of your organization, such as its name and time zone. The time zone matters most, because every shift and publish time follows it.",
    },
    "org-labels": {
      title: "Labels",
      body: `Labels are the names the app uses for ${areasLabel}, ${rolesLabel} and ${certificationsLabel}. Change them to the words your staff already use, and the new names appear throughout the app.`,
    },
    "staff-departments": {
      title: "Departments",
      body: `Departments organize your staff. Scheduled departments appear on the schedule and can be divided into ${areasLabel}. Administrative teams are for people who use the app but don’t work shifts, such as HR.`,
    },
    "staff-roles": {
      title: `${capitalizeFirst(rolesLabel)}`,
      body: `These are the ${rolesLabel} your staff can hold. Give them to people on their staff page, and use them to decide who qualifies for each job.`,
    },
    "staff-certifications": {
      title: `${capitalizeFirst(certificationsLabel)}`,
      body: `These are the ${certificationsLabel} your staff can hold. They appear next to each name on the schedule, and a job can require one before someone is assigned to it.`,
    },
    "org-display": {
      title: "Schedule Display",
      body: "These settings control how the schedule looks. You can show shifts as short codes or full names, and decide how much detail staff see about changes after you publish.",
    },
    "schedule-rules": {
      title: "Schedule Rules",
      body: "These rules decide how scheduling works. Set whether pickups and swaps need approval, when your pay period starts, how mentored staff count toward coverage, which absence means a day off, and whether staff see shifts that are short.",
    },
    "schedule-shifts": {
      title: "Shifts",
      body: "Shifts are the blocks of time people work, such as a day shift or a night shift. Set each one’s name, code, color and hours here, then choose from them when you build the schedule.",
    },
    "schedule-jobs": {
      title: "Jobs",
      body: `A job is the work someone does during a shift. For each job, choose the ${rolesLabel} and ${certificationsLabel} that qualify someone for it. The schedule uses these to decide who can be assigned.`,
    },
    "schedule-absence-types": {
      title: "Absence Types",
      body: "Absence types are the reasons someone isn’t working, such as vacation or sick time. Add the ones your organization uses, and you can choose from them when you edit the schedule.",
    },
    "schedule-coverage": {
      title: "Coverage",
      body: "Coverage is how many people you need on each shift. Once you set these numbers, the schedule shows which shifts are short, and Auto-build knows how many people to add.",
    },
    "staff-indicators": {
      title: "Schedule Notes",
      body: "Schedule notes are short labels you can add to a shift, such as a reminder or a special duty. Each has its own color and appears on the schedule as a dot. Create the ones you need here.",
    },
    "org-billing": {
      title: "Subscription",
      body: "This shows your plan, your seats and past payments. Active and suspended staff each use a seat, and offboarded staff don’t. Offboard people who have left to free up their seats.",
    },
    "org-activity": {
      title: "Activity Log",
      body: "The Activity Log records changes to your schedule, staff and settings, with who made each one and when. Search or filter it when you need to find out what happened.",
    },
    "org-danger": {
      title: "Delete Organization",
      body: "This closes your organization’s account. Everyone loses access and billing stops. It can be restored for 90 days, and after that your schedules, requests, staff records and activity log are permanently deleted.",
    },
  };
}
