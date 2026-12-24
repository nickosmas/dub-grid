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
      title: "Two tools can fill an empty week",
      body: "Recurring schedules add the shifts you’ve set to repeat. Importing copies the week before. Open the menu to see both.",
      done: { appears: "toolbar-import" },
    },
    {
      id: "import",
      part: IMPORT,
      target: "toolbar-import",
      side: "left",
      title: "Only empty days are filled",
      body: "Anything already on the week stays as it is. Choose Import Previous Schedule.",
      done: { appears: "import-confirm" },
    },
    {
      id: "confirm",
      part: IMPORT,
      target: "import-confirm",
      side: "bottom",
      title: "Not every shift may come across",
      body: "Anyone no longer active or qualified is skipped, and you’re told how many. Choose Import.",
      done: { leaves: ["import-confirm"] },
    },
    {
      id: "draft",
      part: CHECK,
      target: "draft-banner",
      side: "bottom",
      title: "Last week’s absences come too",
      body: "Look for time off that shouldn’t repeat before you publish. Until then, it’s only a draft.",
    },
  ],
  recap: {
    title: "That’s how to fill a week",
    lines: [
      "Import a week that went well, or fill from recurring schedules.",
      "Both leave filled days alone, and staff see nothing until you publish.",
    ],
  },
};
