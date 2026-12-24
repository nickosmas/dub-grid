import type { CoachStep } from "./coach-steps";
import type { ScheduleTourFacts } from "./schedule-tour";

export type ScheduleView = ScheduleTourFacts["view"];

export interface ViewsTourFacts extends Pick<ScheduleTourFacts, "canEditShifts"> {
  /** The window is wide enough to show two weeks at once. */
  hasTwoWeeks: boolean;
  /** Two-week periods line up with the organization's pay period. */
  hasPayPeriod: boolean;
}

/** What each way to view the schedule is for; the page changes to it as its step opens. */
export function viewsTourSteps({
  canEditShifts,
  hasTwoWeeks,
  hasPayPeriod,
}: ViewsTourFacts): CoachStep[] {
  const steps: Array<CoachStep | false> = [
    {
      id: "choose",
      target: "",
      finds: { mark: ".dg-view-picker" },
      side: "bottom",
      title: "Choose how much you see",
      body: `The schedule has ${hasTwoWeeks ? "four" : "three"} views. Select Next to see each one.`,
    },
    {
      id: "day",
      view: "day",
      target: "schedule-day",
      side: "bottom",
      title: "Day shows who works, hour by hour",
      body: canEditShifts
        ? "Use it to see who’s on now and who’s next. You can add open shifts here, and change everything else in the other views."
        : "Use it to see who’s on now and who’s next.",
    },
    {
      id: "week",
      view: "week",
      target: "schedule-row",
      maxTargets: 4,
      side: "bottom",
      title: "1 Week gives each day the most room",
      body: canEditShifts
        ? "Use it to change shifts, and to read full names, times and notes."
        : "Use it to read full names, times and notes.",
    },
    hasTwoWeeks && {
      id: "twoWeeks",
      view: "twoWeeks",
      target: "schedule-row",
      maxTargets: 4,
      side: "bottom",
      title: "2 Weeks shows both weeks side by side",
      body: hasPayPeriod
        ? "It matches your pay period, so you can see all of someone’s shifts in it at once."
        : "Use it to see how someone’s shifts and days off spread out.",
    },
    {
      id: "month",
      view: "month",
      target: "schedule-month",
      finds: { mark: '[data-tour="schedule-month"][data-tour-filled]:not([data-past])' },
      side: "bottom",
      title: "Month shows how many people work each day",
      body: canEditShifts
        ? "It’s for reading. Open a day to see everyone, then Open this week to make changes."
        : "Open a day to see everyone working.",
    },
    {
      id: "period",
      target: "schedule-period",
      side: "bottom",
      title: "The arrows move earlier or later",
      body: "They move by the view you’re in: a day, a week, two weeks or a month. Today brings you back.",
    },
    {
      id: "areas",
      target: "schedule-focus-filter",
      side: "bottom",
      title: "Look at one area at a time",
      body: "Choose an area to see only its rows. All brings the rest back.",
    },
    {
      id: "sort",
      target: "",
      finds: { mark: "[data-toolbar-sort]" },
      side: "bottom",
      title: "Change the order of the rows",
      body: "Sort people by seniority or by name.",
    },
    {
      id: "search",
      target: "",
      finds: { mark: '[data-toolbar-search], [aria-label="Search staff"]' },
      side: "bottom",
      title: "Find someone quickly",
      body: "Type a name, and the people who match are highlighted.",
    },
  ];
  return steps.filter((step) => step !== false);
}
