import type { EmptySceneShape } from "./scenes";

/** A week the two "this week" scenes draw: one letter per day, and which is today. */
export type EmptySceneWeek = {
  letters: readonly string[];
  todayIndex: number;
};

/**
 * Home's own week, as the Home header canvas draws it (owner, 2026-11-30): a
 * 22 by 64 pill per day outlined like a 2pt CSS dashed border, its letter in
 * 12pt bold 6pt below. The seven pills span the scene's width.
 */
const BAR_WIDTH = 22;
const BAR_HEIGHT = 64;
const BAR_STEP = BAR_WIDTH + (200 - 7 * BAR_WIDTH) / 6;
const BORDER = 2;
const LETTER_SIZE = 12;
/** Inter's ascent puts a 12pt letter's baseline 11.6pt under the top of its line. */
const LETTER_BASELINE = BAR_HEIGHT + 6 + 11.6;

/** The week scenes are only as tall as the pills and letters, not the 140 of the others. */
export const WEEK_SCENE_HEIGHT = 86;

/**
 * The week scenes for the viewer's own week, so the letters follow its first
 * day. An empty week is all dashed; a finished one fills and checks the days
 * before today and leaves the rest dashed.
 */
export function weekSceneShapes(
  kind: "me-week-empty" | "me-week-done",
  week: EmptySceneWeek,
): EmptySceneShape[] {
  const shapes: EmptySceneShape[] = [];
  week.letters.slice(0, 7).forEach((letter, index) => {
    const x = round(BAR_STEP * index);
    const done = kind === "me-week-done" && index < week.todayIndex;
    if (done) {
      shapes.push(
        {
          shape: "rect",
          x,
          y: 0,
          width: BAR_WIDTH,
          height: BAR_HEIGHT,
          rx: BAR_WIDTH / 2,
          fill: "ink",
        },
        {
          shape: "path",
          d: `M${x + 6.5} 32L${x + 9.5} 35L${x + 15.5} 29`,
          stroke: "ground",
          strokeWidth: BORDER,
        },
      );
    } else {
      // A CSS border sits inside its box, so the line runs half its width in.
      shapes.push({
        shape: "rect",
        x: x + BORDER / 2,
        y: BORDER / 2,
        width: BAR_WIDTH - BORDER,
        height: BAR_HEIGHT - BORDER,
        rx: (BAR_WIDTH - BORDER) / 2,
        stroke: "ink",
        strokeWidth: BORDER,
        dash: `${2 * BORDER} ${BORDER}`,
      });
    }
    shapes.push({
      shape: "text",
      x: x + BAR_WIDTH / 2,
      y: LETTER_BASELINE,
      text: letter,
      size: LETTER_SIZE,
      fill: "ink",
    });
  });
  return shapes;
}

function round(value: number): number {
  return Math.round(value * 1000) / 1000;
}
