import type { CoachStep } from "./coach-steps";

export interface ScheduleTourFacts {
  view: "day" | "week" | "twoWeeks" | "month";
  /** The view shows at least one shift or absence. */
  hasEntries: boolean;
  requestsWaiting: number;
  /** Without it, they look at the schedule for their own shifts. */
  canEditShifts: boolean;
  /** They can fill the schedule from recurring schedules. */
  canFillRecurring: boolean;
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

const BLOCKS = "Solid is a shift, striped is an absence";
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
      title: "Day shows who’s on at any hour",
      body: "Look straight down from an hour to see everyone working then. Anyone absent all day is listed separately.",
    };
  }
  if (view === "month") {
    return {
      id: "layout",
      target: "schedule-month",
      side: "bottom",
      title: "Open a day to see everyone working",
      body: monthWords(facts.coded),
    };
  }
  return {
    id: "layout",
    target: "schedule-row",
    maxTargets: 5,
    side: "bottom",
    title: hasEntries ? BLOCKS : "Nothing is scheduled here yet",
    body: hasEntries
      ? `${codeWords(facts)}Open any of them for its times, job and notes.`
      : "Once it is, a solid block is a shift and a striped one is an absence.",
  };
}

/** What someone who only reads the schedule needs: their row, open shifts, their requests. */
function staffSteps(facts: ScheduleTourFacts): CoachStep[] {
  const { view, requestsWaiting } = facts;
  const isGrid = view === "week" || view === "twoWeeks";
  return [
    ...(isGrid
      ? [
          {
            id: "own-row",
            target: "my-row",
            side: "bottom",
            title: BLOCKS,
            body: `This row is yours. ${codeWords(facts)}Open any day for its times, job and notes.`,
          } as const,
        ]
      : [layoutStep(facts)]),
    {
      id: "open-shifts",
      target: "schedule-open-shifts",
      maxTargets: 1,
      side: "bottom",
      title: "You can ask for a shift that’s still short",
      body: "Open one of these to claim it, or to see what it requires.",
      picture: "open-shifts",
    },
    {
      id: "requests",
      target: "schedule-requests",
      side: "bottom",
      title:
        requestsWaiting > 0
          ? "The number is how many need your answer"
          : "Follow what you’ve asked for here",
      body:
        requestsWaiting > 0
          ? "Your own pickups, swaps and call-offs are here too, with what was decided."
          : "Pickups, swaps and call-offs, with what was decided.",
    },
  ];
}

function schedulerSteps(facts: ScheduleTourFacts): CoachStep[] {
  // Day and Month don't build a schedule.
  const isGrid = facts.view === "week" || facts.view === "twoWeeks";
  const steps: Array<CoachStep | false> = [
    layoutStep(facts),
    {
      id: "open-shifts",
      target: "schedule-open-shifts",
      maxTargets: 1,
      side: "bottom",
      title: "These shifts still need people",
      picture: "open-shifts",
      body: "A card goes away once enough people are scheduled.",
    },
    {
      id: "requests",
      target: "schedule-requests",
      side: "bottom",
      ...(facts.requestsWaiting > 0 ? { picture: "requests" } : {}),
      title:
        facts.requestsWaiting > 0
          ? "The number is how many are waiting"
          : "No requests are waiting right now",
      body:
        facts.requestsWaiting > 0
          ? "The schedule doesn’t change until a pickup, swap or call-off is answered."
          : "When staff ask to pick up, swap or call off a shift, a number shows here.",
    },
    {
      id: "builder",
      target: "schedule-builder",
      side: "bottom",
      title: "Schedule Builder finds the gaps for you",
      body: "It compares who’s scheduled with how many people each shift needs, then can fill what’s missing.",
    },
    isGrid && {
      id: "tools",
      target: "toolbar-tools-btn",
      side: "bottom",
      title: "You don’t have to start from an empty schedule",
      body: facts.canFillRecurring
        ? "More tools can fill it from recurring schedules, or import the previous one."
        : "More tools can import the previous one.",
    },
  ];
  return steps.filter((step) => step !== false);
}

/** The tour's steps, worded for what the Schedule shows now. A step whose target isn't on the page is left out. */
export function scheduleTourSteps(facts: ScheduleTourFacts): CoachStep[] {
  return facts.canEditShifts ? schedulerSteps(facts) : staffSteps(facts);
}
