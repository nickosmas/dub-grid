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
      title: "New people start here",
      body: hasAddMenu
        ? "Add asks whether they’ll be on the schedule or on an administrative team."
        : "Add opens a window with room for several people.",
      done: { appears: hasAddMenu ? "people-add-scheduled" : "add-staff" },
    },
    ...(hasAddMenu
      ? [
          {
            id: "kind",
            part: "Open Add",
            target: "people-add-scheduled",
            side: "left",
            title: "Scheduled staff work shifts",
            body: "An administrative team can use the app without being on the schedule.",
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
      title: "The rest decides what they can work",
      body: "Certification limits which jobs they qualify for. First day keeps them off the schedule until then. An email lets you invite them.",
    },
    {
      id: "add",
      part: "Add them",
      target: "add-staff-submit",
      side: "top",
      title: "Add saves everyone you filled in",
      body: "Rows left empty are skipped.",
      done: { leaves: ["add-staff"] },
    },
    {
      id: "listed",
      part: "Add them",
      target: "people-search",
      side: "bottom",
      title: "They’re on the list now",
      body: "New people join at the end, so search for them by name. You can schedule them right away, and add more about them on their page.",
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
