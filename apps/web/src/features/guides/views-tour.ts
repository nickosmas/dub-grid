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
      title: "Schedule views",
      body: "You can look at the same schedule in several ways, from a single day to a whole month. Each view suits a different task. Click Next to see what each one is for.",
    },
    {
      id: "day",
      view: "day",
      target: "schedule-day",
      side: "bottom",
      title: "Day view",
      body: canEditShifts
        ? "Day shows one day as a timeline, so you can see who’s working at any hour and who comes on next. You can add open shifts here. To make other changes, use 1 Week."
        : "Day shows one day as a timeline, so you can see who’s working at any hour and who comes on next.",
    },
    {
      id: "week",
      view: "week",
      target: "schedule-row",
      maxTargets: 4,
      side: "bottom",
      title: "1 Week view",
      body: canEditShifts
        ? "1 Week shows seven days, with the most room for each one. That makes it the easiest view for editing the schedule. Click a day to add, change or remove a shift."
        : "1 Week shows seven days, with the most room for each one. Click a shift to see its times, job and notes.",
    },
    hasTwoWeeks && {
      id: "twoWeeks",
      view: "twoWeeks",
      target: "schedule-row",
      maxTargets: 4,
      side: "bottom",
      title: "2 Weeks view",
      body: hasPayPeriod
        ? "2 Weeks shows a full pay period, so you can check shifts and days off across all of it. If some days don’t fit on your screen, scroll sideways to see them."
        : "2 Weeks shows two weeks together, so you can check how shifts and days off are spread out. If some days don’t fit on your screen, scroll sideways to see them.",
    },
    {
      id: "month",
      view: "month",
      target: "schedule-month",
      finds: { mark: '[data-tour="schedule-month"][data-tour-filled]:not([data-past])' },
      side: "bottom",
      title: "Month view",
      body: `Month shows how many people are on each shift every day, which helps you plan ahead. ${monthWords(coded)} Click a day to see who’s working${
        canEditShifts ? ", then click Open this week to make changes" : ""
      }.`,
    },
  ];
  return steps.filter((step) => step !== false);
}
