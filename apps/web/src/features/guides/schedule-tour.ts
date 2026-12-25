import type { CoachStep } from "./coach-steps";
import { claimWords } from "./home-tour";

export interface ScheduleTourFacts {
  view: "day" | "week" | "twoWeeks" | "month";
  /** The view shows at least one shift or absence. */
  hasEntries: boolean;
  requestsWaiting: number;
  /** Without it, they look at the schedule for their own shifts. */
  canEditShifts: boolean;
  canPrint: boolean;
  /** False where the organization lets pickups and swaps go on the schedule by themselves. */
  approvalRequired?: boolean;
  /** The weeks name each shift in full rather than by code. Month always uses codes. */
  hasNames: boolean;
  /** A shift and its code; null when every code is simply its name. */
  coded: { code: string; name: string } | null;
}

/** A shift to explain codes with: the first whose code isn't simply its name. */
export function codedShift(
  shifts: Array<{ name: string; abbr?: string | null }>,
): ScheduleTourFacts["coded"] {
  for (const { name, abbr } of shifts) {
    const code = abbr?.trim();
    if (code && code.toLowerCase() !== name.toLowerCase()) return { code, name };
  }
  return null;
}

const BLOCKS = "Solid blocks are shifts and striped blocks are absences, such as vacation.";
/** Codes need explaining; names speak for themselves. */
const codeWords = ({ coded, hasNames }: ScheduleTourFacts) =>
  coded && !hasNames ? `${coded.code} is ${coded.name}. ` : "";

/** Month counts people by shift code, whatever the weeks show. */
export const monthWords = (coded: ScheduleTourFacts["coded"]) =>
  coded
    ? `${coded.code} 3 means 3 people are on ${coded.name}.`
    : "The number beside each shift is how many people are on it.";

function layoutStep(facts: ScheduleTourFacts): CoachStep {
  const { view, hasEntries } = facts;
  if (view === "day") {
    return {
      id: "layout",
      target: "schedule-day",
      side: "bottom",
      title: "How to read the day",
      body: "Each bar covers the hours someone works. Look down from any hour to see who’s working at that time. Staff who are absent all day are listed separately.",
    };
  }
  if (view === "month") {
    return {
      id: "layout",
      target: "schedule-month",
      side: "bottom",
      title: "How to read the month",
      body: `Each day shows how many people are on each shift. ${monthWords(facts.coded)} Click a day to see who’s working.`,
    };
  }
  return {
    id: "layout",
    target: "schedule-row",
    maxTargets: 5,
    side: "bottom",
    title: "How to read the schedule",
    body: hasEntries
      ? `${BLOCKS} ${codeWords(facts)}Click a block to see its times, job and notes.`
      : "Nothing is scheduled for these dates yet. Once it is, shifts appear as solid blocks, and absences such as vacation appear as striped blocks.",
  };
}

/** The toolbar from left to right. */
const TOOLBAR_STEPS: CoachStep[] = [
  {
    id: "period",
    target: "schedule-period",
    side: "bottom",
    title: "Dates",
    body: "This shows the dates you’re looking at. The arrows move you back or forward by a day, a week, two weeks or a month, depending on your view. Click Today to return to the current dates.",
  },
  {
    id: "view",
    target: "",
    finds: { mark: ".dg-view-picker" },
    side: "bottom",
    title: "Schedule views",
    body: "This changes how much of the schedule you see at once, from a single day to a whole month. To learn what each view is for, take the tour called Ways to view the schedule.",
  },
  {
    id: "areas",
    target: "schedule-focus-filter",
    side: "bottom",
    title: "Area filter",
    body: "Your schedule is divided into areas, each with its own staff. Click an area to see only that one, or click All to see every area again.",
  },
  {
    id: "sort",
    target: "",
    finds: { mark: "[data-toolbar-sort]" },
    side: "bottom",
    title: "Sort order",
    body: "This changes the order staff are listed in. Sort by seniority to use the order set in People, or by name to list them alphabetically.",
  },
  {
    id: "search",
    target: "",
    finds: { mark: '[data-toolbar-search], [aria-label="Search staff"]' },
    side: "bottom",
    title: "Search",
    body: "Type a name to find someone on the schedule quickly. The app highlights the people who match and keeps everyone else on screen, so you can still see who they’re working with.",
  },
];

const requestsStep = ({ canEditShifts, requestsWaiting }: ScheduleTourFacts): CoachStep => ({
  id: "requests",
  target: "schedule-requests",
  side: "bottom",
  title: "Shift requests",
  ...(canEditShifts && requestsWaiting > 0 ? { picture: "requests" } : {}),
  body: canEditShifts
    ? `Staff can ask to pick up, swap or call off a shift, and their requests are collected here. The schedule stays the same until a request is approved. ${
        requestsWaiting > 0
          ? "The number shows how many are waiting."
          : "No requests are waiting right now."
      }`
    : `When you ask to pick up, swap or call off a shift, you can follow your request here and see what was decided.${
        requestsWaiting > 0 ? " The number shows how many requests need your answer." : ""
      }`,
});

/** What someone who only reads the schedule needs, from the toolbar down to their row. */
function staffSteps(facts: ScheduleTourFacts): CoachStep[] {
  const isGrid = facts.view === "week" || facts.view === "twoWeeks";
  return [
    {
      id: "intro",
      target: "",
      isAlwaysShown: true,
      side: "bottom",
      title: "Schedule",
      body: "The Schedule shows who’s working and when. Shifts appear here as soon as your manager publishes them. You can also use this page to pick up open shifts and ask for changes to your own.",
    },
    ...TOOLBAR_STEPS,
    requestsStep(facts),
    {
      id: "open-shifts",
      target: "schedule-open-shifts",
      maxTargets: 1,
      picture: "open-shifts",
      side: "bottom",
      title: "Open shifts",
      body: `An open shift is one that still needs someone. Click it to see the details. ${claimWords(facts.approvalRequired !== false)}`,
    },
    isGrid
      ? {
          id: "own-row",
          target: "my-row",
          side: "bottom",
          title: "Your shifts",
          body: `This row is your own schedule. ${BLOCKS} ${codeWords(facts)}Click a shift to see its times, job and notes, or to request a change.`,
        }
      : layoutStep(facts),
  ];
}

/** Everything on the page for someone who builds the schedule, from top to bottom. */
function schedulerSteps(facts: ScheduleTourFacts): CoachStep[] {
  // Day and Month don't build a schedule.
  const isGrid = facts.view === "week" || facts.view === "twoWeeks";
  const steps: Array<CoachStep | false> = [
    {
      id: "intro",
      target: "",
      isAlwaysShown: true,
      side: "bottom",
      title: "Schedule",
      body: "The Schedule is where you plan who works and when. You make changes as a draft, which staff can’t see, and publish them when you’re ready.",
    },
    {
      id: "draft",
      target: "draft-banner",
      side: "bottom",
      title: "Draft changes",
      body: "This banner appears while you have changes that aren’t published. It counts what’s new, changed and removed. Publish shares the changes with staff, and Discard removes them.",
    },
    ...TOOLBAR_STEPS,
    {
      id: "builder",
      target: "schedule-builder",
      side: "bottom",
      title: "Schedule Builder",
      body: "Schedule Builder compares who’s scheduled with how many people each shift needs, so you can see where you’re short. Its Auto-build tool can then fill those shifts with staff who are qualified and free.",
    },
    requestsStep(facts),
    isGrid && {
      id: "tools",
      target: "toolbar-tools-btn",
      side: "bottom",
      title: "More tools",
      body: `This menu has tools for working with the whole schedule at once. You can ${facts.canPrint ? "print or export" : "export"} it, look back at past publishes, copy in shifts from a past or recurring schedule, or delete many shifts together.`,
    },
    {
      id: "open-shifts",
      target: "schedule-open-shifts",
      maxTargets: 1,
      picture: "open-shifts",
      side: "bottom",
      title: "Open shifts",
      body: "An open shift is one that doesn’t have enough people yet. The number shows how many are still needed. When enough staff are scheduled, the card goes away.",
    },
    layoutStep(facts),
    isGrid && {
      id: "staffing",
      target: "",
      finds: { mark: "[data-tally-row]" },
      side: "top",
      title: "Staffing totals",
      body: "The rows at the bottom count how many people are on each shift, one row per shift. Green means the shift has enough staff, and red means it’s short.",
    },
  ];
  return steps.filter((step) => step !== false);
}

/** The tour's steps, worded for what the Schedule shows now. A step whose target isn't on the page is left out. */
export function scheduleTourSteps(facts: ScheduleTourFacts): CoachStep[] {
  return facts.canEditShifts ? schedulerSteps(facts) : staffSteps(facts);
}
