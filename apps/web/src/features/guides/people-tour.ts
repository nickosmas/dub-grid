import type { CoachStep } from "./coach-steps";

export interface PeopleTourFacts {
  /** They manage staff; without it the list is a directory to read. */
  canManage: boolean;
  /** They see each person's status, contact details and access. */
  canViewDetails: boolean;
  /** What the organization calls the areas people work in, such as "focus area". */
  areaNoun: string;
}

/** The People list, for whoever is reading it. */
export function peopleTourSteps({
  canManage,
  canViewDetails,
  areaNoun,
}: PeopleTourFacts): CoachStep[] {
  if (!canManage) {
    return [
      {
        id: "list",
        target: "staff-row",
        maxTargets: 3,
        side: "bottom",
        title: "Everyone you work with is here",
        body: canViewDetails
          ? `Each row shows a person’s ${areaNoun}, certification and contact details.`
          : `Each row shows a person’s ${areaNoun} and certification.`,
      },
      {
        id: "search",
        target: "people-search",
        side: "bottom",
        title: "Find someone by name",
        body: "The list narrows as you type.",
      },
    ];
  }
  return [
    {
      id: "tabs",
      target: "people-tabs",
      side: "bottom",
      title: "People are grouped by status",
      body: "Active people can be scheduled. Away people can’t for now. Offboarded people have left, and their records stay here.",
    },
    {
      id: "list",
      target: "staff-row",
      maxTargets: 3,
      side: "bottom",
      title: "Each row is a person",
      body: "Select one to see and change their status and details. View full profile has their schedule, access and history.",
    },
    {
      id: "select",
      target: "people-select",
      side: "right",
      title: "Change several people at once",
      body: "Tick more than one person, and the changes you can make to all of them appear.",
    },
    {
      id: "find",
      target: "people-filter",
      side: "bottom",
      title: "Narrow the list",
      body: `Filter by ${areaNoun}, certification, access and more. The number on the button is how many filters are on.`,
    },
    {
      id: "add",
      target: "people-add",
      side: "bottom",
      title: "Add people here",
      body: "You can add several at once, and invite them to the app as you do.",
    },
    {
      id: "import",
      target: "people-import",
      side: "bottom",
      title: "Bring in a list you already have",
      body: "Import adds people from a spreadsheet file. You check them before anything is saved.",
    },
  ];
}
