import type { CoachStep } from "./coach-steps";

export interface PeopleTourFacts {
  /** What the organization calls the areas people work in, such as "focus area". */
  areaNoun: string;
}

/** The People list, for someone who manages staff. */
export function peopleTourSteps({ areaNoun }: PeopleTourFacts): CoachStep[] {
  return [
    {
      id: "tabs",
      target: "people-tabs",
      side: "bottom",
      title: "People who leave stay on record",
      body: "They move to Offboarded with their history, and you can restore them. Away people can’t be scheduled until they’re back.",
    },
    {
      id: "list",
      target: "staff-row",
      maxTargets: 3,
      side: "bottom",
      title: "Details decide who can work what",
      body: "Select them to change those details or their status. View full profile adds their schedule, access and history.",
    },
    {
      id: "select",
      target: "people-select",
      side: "right",
      title: "Change several people in one go",
      body: "Tick everyone it applies to, such as a group leaving on the same day.",
    },
    {
      id: "find",
      target: "people-filter",
      side: "bottom",
      title: "Filters work together",
      body: `Use more than one to find, say, everyone in one ${areaNoun} with a certain certification.`,
    },
    {
      id: "add",
      target: "people-add",
      side: "bottom",
      title: "You can add and invite people in one step",
      body: "Give someone an email as you add them, and they get an invitation to the app.",
    },
    {
      id: "import",
      target: "people-import",
      side: "bottom",
      title: "A spreadsheet saves you the typing",
      body: "Import reads your staff from a file. You check them before anything is saved.",
    },
  ];
}
