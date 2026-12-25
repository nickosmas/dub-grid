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
      title: "Open the shift menu",
      body: "Right-clicking a day gives you quick actions, so you don’t have to open the full panel.",
      act: "Right-click this shift.",
      done: { appears: "shift-copy" },
    },
    {
      id: "copy",
      part: COPY,
      target: "shift-copy",
      side: "right",
      title: "Copy the shift",
      body: "Once it’s copied, you can paste the shift on other days or for other people. The shortcut is ⌘C, or Ctrl+C on Windows, while you hover over a shift.",
      act: "Click Copy.",
      done: { leaves: ["shift-copy"] },
    },
    {
      id: "free",
      part: PASTE,
      target: "schedule-row",
      finds: { mark: inRowWith(SHIFT, FREE_DAY) },
      pressAs: "contextmenu",
      side: "bottom",
      title: "Choose where to paste it",
      body: "You can paste onto any day, for anyone who’s qualified to work the shift.",
      act: "Right-click this empty day.",
      done: { appears: "shift-paste" },
    },
    {
      id: "paste",
      part: PASTE,
      target: "shift-paste",
      side: "right",
      title: "Paste the shift",
      body: "If the day already had a shift, you’d be asked before it’s replaced. The shortcut is ⌘V, or Ctrl+V on Windows.",
      act: "Click Paste.",
      done: { leaves: ["shift-paste"] },
    },
    {
      id: "drag",
      part: DRAG,
      target: "schedule-row",
      finds: { mark: SHIFT },
      side: "bottom",
      title: "Move a shift by dragging it",
      body: "You can also drag a shift to another day to move it, or hold Shift while you drag to copy it. If that day already has a shift, it’s replaced without asking.",
    },
  ],
  recap: {
    title: "That’s how to copy and move shifts",
    lines: [
      "Right-click to copy and paste a shift, or drag it to move it.",
      "Schedule notes aren’t copied, so add them again if you need them.",
    ],
  },
};
