import type { Lesson } from "./lesson";

const TOOL = "Choose a tool";
const IMPORT = "Import the shifts";
const CHECK = "Check the draft";

export const fillWeekLesson: Lesson = {
  steps: [
    {
      id: "tools",
      part: TOOL,
      target: "toolbar-tools-btn",
      side: "bottom",
      title: "Open More tools",
      body: "Instead of adding shifts one at a time, you can fill a week from a schedule you already have.",
      act: "Click More tools.",
      done: { appears: "toolbar-import" },
    },
    {
      id: "import",
      part: IMPORT,
      target: "toolbar-import",
      side: "left",
      title: "Import the previous schedule",
      body: "This copies the shifts from the week before into the week you’re looking at.",
      act: "Click Import Previous Schedule.",
      done: { appears: "import-confirm" },
    },
    {
      id: "confirm",
      part: IMPORT,
      target: "import-confirm",
      side: "bottom",
      title: "Confirm the import",
      body: "Only empty days are filled, so anything already scheduled stays as it is. Staff who are no longer active or qualified are skipped.",
      act: "Click Import.",
      done: { leaves: ["import-confirm"] },
    },
    {
      id: "draft",
      part: CHECK,
      target: "draft-banner",
      side: "bottom",
      title: "Review your draft",
      body: "The copied shifts are now in your draft. Absences are copied too, so remove any that shouldn’t repeat, such as vacation, before you publish.",
    },
  ],
  recap: {
    title: "That’s how to fill a week",
    lines: [
      "Use More tools to fill a week from the previous schedule or from recurring schedules.",
      "Only empty days are filled, and staff can’t see them until you publish.",
    ],
  },
};
