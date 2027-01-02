import { capitalizeFirst } from "@dubgrid/domain";
import type { CoachStep } from "./coach-steps";

export interface PeopleTourFacts {
  /** What the organization calls the areas people work in, such as "focus area". */
  areaNoun: string;
  certificationsLabel: string;
  canViewRecurring: boolean;
}

/** The People list from top to bottom, for someone who manages staff. */
export function peopleTourSteps({
  areaNoun,
  certificationsLabel,
  canViewRecurring,
}: PeopleTourFacts): CoachStep[] {
  const steps: Array<CoachStep | false> = [
    {
      id: "intro",
      target: "",
      isAlwaysShown: true,
      side: "bottom",
      title: "People",
      body: "People is your staff directory. Everyone you schedule has a record here with their contact details, qualifications and access to the app. This is also where you add new staff and invite them.",
    },
    {
      id: "sections",
      target: "people-sections",
      side: "right",
      title: "Sections",
      body: "People is divided into sections. We’ll start with the Directory, which lists your staff, and then open the others.",
    },
    {
      id: "group",
      target: "",
      finds: { mark: ".dg-people-group" },
      side: "bottom",
      title: "Choose a list",
      body: "Your directory has two lists. On the schedule is everyone who works shifts. The other is for people who use the app without working shifts. Switch between them here.",
    },
    {
      id: "summary",
      target: "",
      finds: { mark: "[data-stat-card]", within: ".grid" },
      side: "bottom",
      title: "Staff totals",
      body: "These cards count your staff: who can be scheduled, who is away, and who has joined the app. Click a count to list only those people, and click it again to show everyone.",
    },
    {
      id: "certifications",
      target: "people-certifications",
      side: "bottom",
      title: capitalizeFirst(certificationsLabel),
      body: `This card counts your staff by their ${certificationsLabel}, so you can see what your team is qualified for. Click one to list only those people.`,
    },
    {
      id: "search",
      target: "people-search",
      side: "bottom",
      title: "Search",
      body: "If you know who you’re looking for, type their name here to go straight to them.",
    },
    {
      id: "find",
      target: "people-filter",
      side: "bottom",
      title: "Filters",
      body: `Filters narrow the list to the staff you’re looking for. You can combine them, for example to find everyone in one ${areaNoun} with a certain certification.`,
    },
    {
      id: "tabs",
      target: "people-tabs",
      side: "bottom",
      title: "Staff status",
      body: "Your staff are grouped by status. Active staff can be scheduled, and away staff can’t be until they return. Offboarded staff have left, but their records are kept and you can restore them.",
    },
    {
      id: "reorder",
      target: "",
      finds: { mark: '[aria-label="Reorder"]' },
      side: "bottom",
      title: "Seniority order",
      body: "Click Reorder to arrange your staff by seniority. The schedule can list people in this order, and so can this page.",
    },
    {
      id: "import",
      target: "people-import",
      side: "bottom",
      title: "Import staff",
      body: "If your staff are already in a spreadsheet, you can add them all at once instead of typing each one. Click Import and choose your file. You’ll review the list before it’s saved.",
    },
    {
      id: "export",
      target: "people-export",
      side: "bottom",
      title: "Export staff",
      body: "Export saves your staff list as a spreadsheet, so you can keep a copy or use it somewhere else.",
    },
    {
      id: "add",
      target: "people-add",
      side: "bottom",
      title: "Add staff",
      body: "This is where you create a record for each new staff member, so you can schedule them. Enter their email while you’re adding them if you also want to invite them to the app.",
    },
    {
      id: "sort",
      target: "",
      finds: { mark: '[data-tour="people-sort"]' },
      side: "bottom",
      title: "Sort the list",
      body: "Click a column heading with an arrow to put the list in that order. Click it again to turn the order around. ID sorts by seniority.",
    },
    {
      id: "list",
      view: "people",
      target: "staff-row",
      maxTargets: 3,
      side: "bottom",
      title: "Staff list",
      body: "Everyone on your staff is listed here with their work details. Click a person to view or edit those details. From there, click View full profile to see their schedule, access and history.",
    },
    {
      id: "select",
      view: "people",
      target: "people-select",
      side: "right",
      title: "Edit several people at once",
      body: "When more than one person needs the same change, you can make it in one go. Check the box next to each name, then choose the change you want to make.",
    },
    {
      id: "requests",
      view: "people-requests",
      target: "people-requests-title",
      side: "bottom",
      title: "Account requests",
      body: "Staff can ask you to correct their name or to delete their account. Those still waiting are under Waiting, and the ones already answered are under History. Requests about shifts are on the Schedule instead.",
    },
    canViewRecurring && {
      id: "recurring",
      view: "people-recurring",
      target: "people-recurring-title",
      side: "bottom",
      title: "Recurring schedules",
      body: "This is where you set each person’s regular week. It doesn’t change the schedule by itself. To add those shifts, go to the Schedule, open More tools and choose Fill from Recurring Schedules.",
    },
  ];
  return steps.filter((step) => step !== false);
}
