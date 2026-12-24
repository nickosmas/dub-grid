import type { Lesson } from "./lesson";

const COPY = "Copy a shift";
const PASTE = "Paste it";
const DRAG = "Drag it";

const SHIFT = '[role="gridcell"][data-holds-shift]:not([data-past])';
const FREE_DAY = '[role="gridcell"][data-addable][data-empty="true"]:not([data-past])';
/** One person with both, since a copied shift goes only to someone qualified for it. */
const inRowWith = (other: string, cell: string) => `[role="row"]:has(${other}) ${cell}`;

export const copyShiftLesson: Lesson = {
  steps: [
    {
      id: "open",
      part: COPY,
      target: "schedule-row",
      finds: { mark: inRowWith(FREE_DAY, SHIFT) },
      pressAs: "contextmenu",
      side: "bottom",
      title: "Right-click a day for more",
      body: "You can copy, paste or clear it without opening it. Right-click this shift.",
      done: { appears: "shift-copy" },
    },
    {
      id: "copy",
      part: COPY,
      target: "shift-copy",
      side: "right",
      title: "There’s a shortcut for this",
      body: "Point at a shift and press ⌘C, or Ctrl+C on Windows. Choose Copy this time.",
      done: { leaves: ["shift-copy"] },
    },
    {
      id: "free",
      part: PASTE,
      target: "schedule-row",
      finds: { mark: inRowWith(SHIFT, FREE_DAY) },
      pressAs: "contextmenu",
      side: "bottom",
      title: "You can paste it more than once",
      body: "It goes on any day, for anyone qualified to work it. Right-click this empty day.",
      done: { appears: "shift-paste" },
    },
    {
      id: "paste",
      part: PASTE,
      target: "shift-paste",
      side: "right",
      title: "Pasting asks before it replaces a shift",
      body: "This day is empty, so it won’t. The shortcut is ⌘V, or Ctrl+V on Windows. Choose Paste.",
      done: { leaves: ["shift-paste"] },
    },
    {
      id: "drag",
      part: DRAG,
      target: "schedule-row",
      finds: { mark: SHIFT },
      side: "bottom",
      title: "Dragging replaces without asking",
      body: "Drag a shift to move it, or hold Shift as you drag to copy it. Dropped on a day that has a shift, it takes its place.",
    },
  ],
  recap: {
    title: "That’s how to copy and move shifts",
    lines: [
      "Copy and paste asks before it replaces a shift. Dragging doesn’t.",
      "Schedule notes stay behind, so add them again if you need them.",
    ],
  },
};
