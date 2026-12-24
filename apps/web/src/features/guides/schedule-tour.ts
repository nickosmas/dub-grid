import type { CoachStep } from "./coach-steps";

export interface ScheduleTourFacts {
  view: "day" | "week" | "twoWeeks" | "month";
  /** The view shows at least one shift or absence. */
  hasEntries: boolean;
  requestsWaiting: number;
  /** Without it, they look at the schedule for their own shifts. */
  canEditShifts: boolean;
  /** A shift and its code, when the Schedule shows codes; null when it shows names. */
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

const PERIOD = {
  day: { title: "This is the day you’re looking at", arrows: "days" },
  week: { title: "This is the week you’re looking at", arrows: "weeks" },
  twoWeeks: { title: "These are the two weeks you’re looking at", arrows: "weeks" },
  month: { title: "This is the month you’re looking at", arrows: "months" },
} as const;

/** Blocks that show codes say what one means; names speak for themselves. */
const shiftBlocks = (whose: string, coded: ScheduleTourFacts["coded"]) =>
  coded
    ? `Solid blocks are ${whose}, shown by code: ${coded.code} is ${coded.name}.`
    : `Solid blocks are ${whose}.`;

function layoutStep({ view, hasEntries, coded }: ScheduleTourFacts): CoachStep {
  if (view === "day") {
    return {
      id: "layout",
      target: "schedule-day",
      side: "bottom",
      title: "Each row is a person, across the hours of the day",
      body: "A bar starts and ends when the shift does. People absent all day are listed on their own.",
    };
  }
  if (view === "month") {
    return {
      id: "layout",
      target: "schedule-month",
      side: "bottom",
      title: "Each box is a day",
      body: "It shows who works each shift that day. Opening one shows everyone in full.",
    };
  }
  return {
    id: "layout",
    target: "schedule-row",
    maxTargets: 5,
    side: "bottom",
    ...(hasEntries ? { picture: "rows" } : {}),
    title: "Each row is a person, each column a day",
    body: hasEntries
      ? `${shiftBlocks("shifts", coded)} Striped blocks are absences. A blank day has nothing scheduled.`
      : "Nothing is scheduled here yet. Shifts will show as solid blocks, and absences as striped ones.",
  };
}

/** What someone who only reads the schedule needs: their row, open shifts, their requests. */
function staffSteps({ view, requestsWaiting, coded }: ScheduleTourFacts): CoachStep[] {
  const isGrid = view === "week" || view === "twoWeeks";
  return [
    ...(isGrid
      ? [
          {
            id: "own-row",
            target: "my-row",
            side: "bottom",
            title: "This is your row",
            body: `${shiftBlocks("your shifts", coded)} Striped blocks are absences. Open any day to see it in full.`,
          } as const,
        ]
      : []),
    {
      id: "open-shifts",
      target: "schedule-open-shifts",
      maxTargets: 1,
      side: "bottom",
      title: "This row shows where people are needed",
      body: "Each card is a shift that’s still short. Open one to ask for it, or to see what it requires.",
      picture: "open-shifts",
    },
    {
      id: "requests",
      target: "schedule-requests",
      side: "bottom",
      title: "Your requests are here",
      body:
        requestsWaiting > 0
          ? "Pickups, swaps and call-offs. The number is how many need your answer."
          : "Pickups, swaps and call-offs, with what was decided.",
    },
  ];
}

function schedulerSteps(facts: ScheduleTourFacts): CoachStep[] {
  return [
    layoutStep(facts),
    {
      id: "open-shifts",
      target: "schedule-open-shifts",
      maxTargets: 1,
      side: "bottom",
      title: "This row shows where you need people",
      picture: "open-shifts",
      body: "Each card is a shift that’s still short, on the day it’s needed.",
    },
    {
      id: "requests",
      target: "schedule-requests",
      side: "bottom",
      ...(facts.requestsWaiting > 0 ? { picture: "requests" } : {}),
      title: "Requests from staff wait here",
      body:
        facts.requestsWaiting > 0
          ? "Pickups, swaps and call-offs. The number is how many are waiting."
          : "Pickups, swaps and call-offs. None are waiting right now.",
    },
  ];
}

/** The tour's steps, worded for what the Schedule shows now. A step whose target isn't on the page is left out. */
export function scheduleTourSteps(facts: ScheduleTourFacts): CoachStep[] {
  const period = PERIOD[facts.view];
  return [
    {
      id: "period",
      target: "schedule-period",
      side: "bottom",
      title: period.title,
      body: `The arrows move to earlier or later ${period.arrows}.`,
      ...(facts.view === "week" || facts.view === "twoWeeks" ? { picture: "period" } : {}),
    },
    ...(facts.canEditShifts ? schedulerSteps(facts) : staffSteps(facts)),
  ];
}
