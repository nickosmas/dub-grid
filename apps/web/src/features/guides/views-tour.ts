import type { CoachStep } from "./coach-steps";
import { monthWords, type ScheduleTourFacts } from "./schedule-tour";

export type ScheduleView = ScheduleTourFacts["view"];

export interface ViewsTourFacts extends Pick<ScheduleTourFacts, "canEditShifts" | "coded"> {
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
  coded,
}: ViewsTourFacts): CoachStep[] {
  const steps: Array<CoachStep | false> = [
    {
      id: "choose",
      target: "",
      finds: { mark: ".dg-view-picker" },
      side: "bottom",
      title: "Each view answers a different question",
      body: "Select Next to see what each one is best for.",
    },
    {
      id: "day",
      view: "day",
      target: "schedule-day",
      side: "bottom",
      title: "Day answers who’s on right now",
      body: canEditShifts
        ? "It goes hour by hour, so you also see who’s next. You can add open shifts here, and change everything else in the other views."
        : "It goes hour by hour, so you also see who’s next.",
    },
    {
      id: "week",
      view: "week",
      target: "schedule-row",
      maxTargets: 4,
      side: "bottom",
      title: "1 Week gives each day the most room",
      body: canEditShifts
        ? "It’s the easiest one to make changes in. Open any shift for its times, job and notes."
        : "Open any shift for its times, job and notes.",
    },
    hasTwoWeeks && {
      id: "twoWeeks",
      view: "twoWeeks",
      target: "schedule-row",
      maxTargets: 4,
      side: "bottom",
      title: hasPayPeriod
        ? "2 Weeks shows a whole pay period"
        : "2 Weeks shows how days off spread out",
      body: hasPayPeriod
        ? "If the days don’t all fit, scroll sideways to see the rest."
        : "It’s the easiest way to spot someone working too many days in a row.",
    },
    {
      id: "month",
      view: "month",
      target: "schedule-month",
      finds: { mark: '[data-tour="schedule-month"][data-tour-filled]:not([data-past])' },
      side: "bottom",
      title: "Month is for looking ahead",
      body: `${monthWords(coded)} Open a day to see who’s working${
        canEditShifts ? ", then Open this week to make changes" : ""
      }.`,
    },
    {
      id: "period",
      target: "schedule-period",
      side: "bottom",
      title: "Today brings you back from any date",
      body: "The arrows move by the view you’re in: a day, a week, two weeks or a month.",
    },
    {
      id: "areas",
      target: "schedule-focus-filter",
      side: "bottom",
      title: "Hide the areas you don’t need",
      body: "Choose one to see only its rows. All brings the rest back.",
    },
    {
      id: "sort",
      target: "",
      finds: { mark: "[data-toolbar-sort]" },
      side: "bottom",
      title: "Seniority follows the order set in People",
      body: "You can sort by name instead.",
    },
    {
      id: "search",
      target: "",
      finds: { mark: '[data-toolbar-search], [aria-label="Search staff"]' },
      side: "bottom",
      title: "Search never hides anyone",
      body: "It highlights the people who match, so you still see who works beside them.",
    },
  ];
  return steps.filter((step) => step !== false);
}
