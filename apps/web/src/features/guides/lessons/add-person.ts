import { clickNamed, type Lesson } from "./lesson";
import { withArticle } from "@/lib/organization-words";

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
      title: "Add a staff member",
      body: "Everyone you schedule needs a staff record, and this is where you create one.",
      act: "Click Add.",
      done: { appears: hasAddMenu ? "people-add-scheduled" : "add-staff" },
    },
    ...(hasAddMenu
      ? [
          {
            id: "kind",
            part: "Open Add",
            target: "people-add-scheduled",
            side: "left",
            title: "Choose who you’re adding",
            body: "Scheduled staff work shifts. An administrative team is for people who don’t.",
            act: "Click Scheduled staff.",
            done: { appears: "add-staff" },
          } as const,
        ]
      : []),
    {
      id: "name",
      part: "Say who they are",
      target: "add-staff-row",
      side: "bottom",
      title: "Enter their name",
      body: `You only need a name and ${withArticle(areaNoun)} to add someone. Use any name you like, since this person is only for practice.`,
      act: "Type a first and last name.",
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
      title: "Add more details",
      body: "Certifications determine which jobs they can work. If they haven’t started yet, you can set their first day. Their email is used to invite them to the app.",
      act: "Add any details you like, then click Next.",
      isOptional: true,
    },
    {
      id: "add",
      part: "Add them",
      target: "add-staff-submit",
      side: "top",
      title: "Save the new person",
      body: "The Add another person button lets you enter more people first. This button then adds them all at once.",
      act: "Click this button.",
      words: () => ({ act: clickNamed("add-staff-submit") }),
      done: { leaves: ["add-staff"] },
    },
    {
      id: "listed",
      part: "Add them",
      target: "people-search",
      side: "bottom",
      title: "Find them in your list",
      body: "Searching by name is the quickest way to find someone. The new person can be scheduled right away.",
    },
  ],
  recap: {
    title: "That’s how to add someone",
    lines: [
      `You only need a name and ${withArticle(areaNoun)} to add someone.`,
      "Enter their email to invite them to the app.",
    ],
  },
});
