import type { Lesson } from "./lesson";

export interface AddPersonFacts {
  /** Add offers a choice of scheduled staff or an administrative team. */
  hasAddMenu: boolean;
  areaNoun: string;
}

const SAMPLE = { first: "Jamie", last: "Rivera" };

export const addPersonLesson = ({ hasAddMenu, areaNoun }: AddPersonFacts): Lesson => ({
  steps: [
    {
      id: "open",
      part: "Open Add",
      target: "people-add",
      side: "bottom",
      title: "You can add several people at once",
      body: hasAddMenu
        ? "Open Add, then say which kind of person you’re adding."
        : "Open Add to see how.",
      done: { appears: hasAddMenu ? "people-add-scheduled" : "add-staff" },
    },
    ...(hasAddMenu
      ? [
          {
            id: "kind",
            part: "Open Add",
            target: "people-add-scheduled",
            side: "left",
            title: "Not everyone needs to be on the schedule",
            body: "An administrative team uses the app without working shifts. Choose Scheduled staff this time.",
            done: { appears: "add-staff" },
          } as const,
        ]
      : []),
    {
      id: "name",
      part: "Say who they are",
      target: "add-staff-row",
      side: "bottom",
      title: `A name and a ${areaNoun} are enough`,
      body: "Everything else can wait. Type a first and last name.",
      fills: {
        values: {
          "[data-field='first-name']": SAMPLE.first,
          "[data-field='last-name']": SAMPLE.last,
        },
        ready: "add-staff-submit",
      },
    },
    {
      id: "rest",
      part: "Say who they are",
      target: "add-staff-row",
      side: "bottom",
      title: "Certification decides which jobs they can work",
      body: "First day keeps them off the schedule until then. An email invites them to the app.",
    },
    {
      id: "add",
      part: "Add them",
      target: "add-staff-submit",
      side: "top",
      title: "Rows left empty are skipped",
      body: "So it doesn’t matter if you add one person or three. Save this one.",
      done: { leaves: ["add-staff"] },
    },
    {
      id: "listed",
      part: "Add them",
      target: "people-search",
      side: "bottom",
      title: "New people join at the end of the list",
      body: "Search is the quickest way to find them. You can schedule them right away.",
    },
  ],
  recap: {
    title: "That’s how to add someone",
    lines: [
      `Add needs a name and a ${areaNoun}. The rest can come later.`,
      "With an email, you can invite them to the app as you add them.",
    ],
  },
});
