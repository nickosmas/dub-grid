import { WEEK_SCENE_HEIGHT, weekSceneShapes } from "./week-scene";

// Drawn on the "Empty states and skeletons" canvas; one scene per empty state,
// in a 200 by 140 box (the week scenes are shorter). `ink` draws the scene and
// `ground` cuts a detail out of what is drawn before it. Empty outlines are
// thin dashed lines, like a 2pt CSS dashed border.

export type EmptySceneKind =
  | "dashboard-empty"
  | "approvals-clear"
  | "activity-empty"
  | "activity-filtered"
  | "not-published"
  | "staffing-needs"
  | "coverage-empty"
  | "hours-clear"
  | "open-shifts-none"
  | "open-shifts-filtered"
  | "team-locked"
  | "account-not-linked"
  | "team-day-empty"
  | "me-week-empty"
  | "me-week-done"
  | "shift-not-found"
  | "no-absent"
  | "no-eligible-swap"
  | "group-empty"
  | "requests-none"
  | "pickup-none"
  | "active-none"
  | "mine-none"
  | "approve-none"
  | "history-none"
  | "admin-team-none"
  | "people-nomatch"
  | "teammates-none"
  | "scheduling-locked"
  | "no-areas"
  | "alerts-none"
  | "alerts-filtered"
  | "alert-gone"
  | "profile-unavailable"
  | "no-devices"
  | "person-not-found"
  | "offline"
  | "load-failed";

export type EmptySceneTone = "ink" | "ground";

type Paint = {
  fill?: EmptySceneTone;
  stroke?: EmptySceneTone;
  strokeWidth?: number;
  dash?: string;
  linecap?: "butt" | "round";
  transform?: string;
};

export type EmptySceneShape =
  | ({ shape: "rect"; x: number; y: number; width: number; height: number; rx?: number } & Paint)
  | ({ shape: "circle"; cx: number; cy: number; r: number } & Paint)
  | ({ shape: "path"; d: string } & Paint)
  | ({
      shape: "text";
      x: number;
      y: number;
      text: string;
      size: number;
      letterSpacing?: number;
    } & Paint);

export const EMPTY_SCENE_WIDTH = 200;
export const EMPTY_SCENE_HEIGHT = 140;

/** A scene's height in its own units: 140, or less where the drawing is shorter. */
export function getEmptySceneUnits(kind: EmptySceneKind): number {
  return kind === "me-week-empty" || kind === "me-week-done"
    ? WEEK_SCENE_HEIGHT
    : EMPTY_SCENE_HEIGHT;
}

const SAMPLE_WEEK = ["S", "M", "T", "W", "T", "F", "S"];

export const EMPTY_SCENES: Record<EmptySceneKind, readonly EmptySceneShape[]> = {
  "dashboard-empty": [
    {
      shape: "circle",
      cx: 58,
      cy: 70,
      r: 40,
      stroke: "ink",
      strokeWidth: 24,
      linecap: "butt",
      dash: "200 51.33",
      transform: "rotate(-90 58 70)",
    },
    {
      shape: "rect",
      x: 118,
      y: 26,
      width: 68,
      height: 20,
      rx: 10,
      stroke: "ink",
      strokeWidth: 2,
      dash: "4 2",
    },
    {
      shape: "rect",
      x: 118,
      y: 60,
      width: 52,
      height: 20,
      rx: 10,
      stroke: "ink",
      strokeWidth: 2,
      dash: "4 2",
    },
    {
      shape: "rect",
      x: 118,
      y: 94,
      width: 60,
      height: 20,
      rx: 10,
      stroke: "ink",
      strokeWidth: 2,
      dash: "4 2",
    },
  ],
  "approvals-clear": [
    {
      shape: "path",
      d: "M14 80H62L72 96H128L138 80H186V120A12 12 0 0 1 174 132H26A12 12 0 0 1 14 120Z",
      fill: "ink",
    },
    { shape: "circle", cx: 100, cy: 40, r: 32, fill: "ink" },
    { shape: "path", d: "M85 40L96 51L116 31", stroke: "ground", strokeWidth: 7 },
  ],
  "activity-empty": [
    { shape: "path", d: "M36 22V118", stroke: "ink", strokeWidth: 6 },
    { shape: "circle", cx: 36, cy: 22, r: 13, fill: "ink" },
    { shape: "circle", cx: 36, cy: 70, r: 13, fill: "ink" },
    { shape: "circle", cx: 36, cy: 118, r: 13, fill: "ink" },
    {
      shape: "rect",
      x: 64,
      y: 12,
      width: 122,
      height: 20,
      rx: 10,
      stroke: "ink",
      strokeWidth: 2,
      dash: "4 2",
    },
    {
      shape: "rect",
      x: 64,
      y: 60,
      width: 100,
      height: 20,
      rx: 10,
      stroke: "ink",
      strokeWidth: 2,
      dash: "4 2",
    },
    {
      shape: "rect",
      x: 64,
      y: 108,
      width: 112,
      height: 20,
      rx: 10,
      stroke: "ink",
      strokeWidth: 2,
      dash: "4 2",
    },
  ],
  "activity-filtered": [
    { shape: "path", d: "M28 42H172L120 94V122L80 134V94Z", fill: "ink" },
    { shape: "circle", cx: 60, cy: 16, r: 11, fill: "ink" },
    { shape: "circle", cx: 100, cy: 12, r: 11, fill: "ink" },
    { shape: "circle", cx: 140, cy: 16, r: 11, fill: "ink" },
  ],
  "not-published": [
    { shape: "rect", x: 34, y: 16, width: 132, height: 122, rx: 18, fill: "ink" },
    { shape: "rect", x: 60, y: 3, width: 14, height: 28, rx: 7, fill: "ground" },
    { shape: "rect", x: 63, y: 6, width: 8, height: 22, rx: 4, fill: "ink" },
    { shape: "rect", x: 126, y: 3, width: 14, height: 28, rx: 7, fill: "ground" },
    { shape: "rect", x: 129, y: 6, width: 8, height: 22, rx: 4, fill: "ink" },
    { shape: "path", d: "M34 48H166", stroke: "ground", strokeWidth: 4 },
    { shape: "rect", x: 48, y: 64, width: 20, height: 16, rx: 5, fill: "ground" },
    { shape: "rect", x: 76, y: 64, width: 20, height: 16, rx: 5, fill: "ground" },
    { shape: "rect", x: 104, y: 64, width: 20, height: 16, rx: 5, fill: "ground" },
    { shape: "rect", x: 132, y: 64, width: 20, height: 16, rx: 5, fill: "ground" },
    { shape: "rect", x: 48, y: 88, width: 20, height: 16, rx: 5, fill: "ground" },
    { shape: "rect", x: 76, y: 88, width: 20, height: 16, rx: 5, fill: "ground" },
    { shape: "rect", x: 104, y: 88, width: 20, height: 16, rx: 5, fill: "ground" },
    { shape: "rect", x: 132, y: 88, width: 20, height: 16, rx: 5, fill: "ground" },
    { shape: "rect", x: 48, y: 112, width: 20, height: 16, rx: 5, fill: "ground" },
    { shape: "rect", x: 76, y: 112, width: 20, height: 16, rx: 5, fill: "ground" },
  ],
  "staffing-needs": [
    { shape: "rect", x: 22, y: 8, width: 156, height: 40, rx: 20, fill: "ink" },
    { shape: "path", d: "M40 28H54M146 28H160M153 21V35", stroke: "ground", strokeWidth: 5 },
    { shape: "text", x: 100, y: 37, fill: "ground", size: 26, text: "0" },
    { shape: "circle", cx: 40, cy: 88, r: 14, fill: "ink" },
    { shape: "path", d: "M12 132A28 28 0 0 1 68 132Z", fill: "ink" },
    { shape: "circle", cx: 100, cy: 88, r: 14, fill: "ink" },
    { shape: "path", d: "M72 132A28 28 0 0 1 128 132Z", fill: "ink" },
    { shape: "circle", cx: 160, cy: 88, r: 14, fill: "ink" },
    { shape: "path", d: "M132 132A28 28 0 0 1 188 132Z", fill: "ink" },
  ],
  "coverage-empty": [
    {
      shape: "rect",
      x: 14,
      y: 16,
      width: 172,
      height: 22,
      rx: 11,
      stroke: "ink",
      strokeWidth: 2,
      dash: "4 2",
    },
    {
      shape: "rect",
      x: 14,
      y: 59,
      width: 172,
      height: 22,
      rx: 11,
      stroke: "ink",
      strokeWidth: 2,
      dash: "4 2",
    },
    {
      shape: "rect",
      x: 14,
      y: 102,
      width: 172,
      height: 22,
      rx: 11,
      stroke: "ink",
      strokeWidth: 2,
      dash: "4 2",
    },
  ],
  "hours-clear": [
    { shape: "path", d: "M174 42V132", stroke: "ink", strokeWidth: 2, dash: "4 2" },
    { shape: "text", x: 174, y: 30, fill: "ink", size: 28, text: "40h" },
    { shape: "rect", x: 12, y: 16, width: 130, height: 28, rx: 14, fill: "ink" },
    { shape: "rect", x: 12, y: 56, width: 98, height: 28, rx: 14, fill: "ink" },
    { shape: "rect", x: 12, y: 96, width: 148, height: 28, rx: 14, fill: "ink" },
  ],
  "open-shifts-none": [
    { shape: "rect", x: 8, y: 44, width: 152, height: 58, rx: 29, fill: "ink" },
    { shape: "circle", cx: 40, cy: 67, r: 8, fill: "ground" },
    { shape: "path", d: "M24 92A16 16 0 0 1 56 92Z", fill: "ground" },
    { shape: "rect", x: 68, y: 67, width: 70, height: 12, rx: 6, fill: "ground" },
    { shape: "circle", cx: 164, cy: 44, r: 31, fill: "ground" },
    { shape: "circle", cx: 164, cy: 44, r: 26, fill: "ink" },
    { shape: "path", d: "M152 44L160 52L176 36", stroke: "ground", strokeWidth: 6 },
  ],
  "open-shifts-filtered": [
    { shape: "path", d: "M14 30H78M14 70H78M14 110H78", stroke: "ink", strokeWidth: 6 },
    { shape: "circle", cx: 56, cy: 30, r: 17, fill: "ground" },
    { shape: "circle", cx: 56, cy: 30, r: 13, fill: "ink" },
    { shape: "circle", cx: 30, cy: 70, r: 17, fill: "ground" },
    { shape: "circle", cx: 30, cy: 70, r: 13, fill: "ink" },
    { shape: "circle", cx: 64, cy: 110, r: 17, fill: "ground" },
    { shape: "circle", cx: 64, cy: 110, r: 13, fill: "ink" },
    {
      shape: "rect",
      x: 100,
      y: 46,
      width: 88,
      height: 48,
      rx: 24,
      stroke: "ink",
      strokeWidth: 2,
      dash: "4 2",
    },
  ],
  "team-locked": [
    { shape: "path", d: "M70 62V42A30 30 0 0 1 130 42V62", stroke: "ink", strokeWidth: 12 },
    { shape: "rect", x: 40, y: 58, width: 120, height: 78, rx: 18, fill: "ink" },
    { shape: "circle", cx: 86, cy: 90, r: 8, fill: "ground" },
    { shape: "path", d: "M69 116A17 17 0 0 1 103 116Z", fill: "ground" },
    { shape: "circle", cx: 114, cy: 90, r: 8, fill: "ground" },
    { shape: "path", d: "M97 116A17 17 0 0 1 131 116Z", fill: "ground" },
  ],
  "account-not-linked": [
    {
      shape: "rect",
      x: 8,
      y: 62,
      width: 84,
      height: 38,
      rx: 19,
      transform: "rotate(-18 50 81)",
      stroke: "ink",
      strokeWidth: 13,
    },
    {
      shape: "rect",
      x: 108,
      y: 40,
      width: 84,
      height: 38,
      rx: 19,
      transform: "rotate(-18 150 59)",
      stroke: "ink",
      strokeWidth: 13,
    },
    { shape: "path", d: "M97 32L100 48M81 40L90 51M115 38L107 50", stroke: "ink", strokeWidth: 5 },
  ],
  "team-day-empty": [
    { shape: "rect", x: 10, y: 18, width: 72, height: 104, rx: 18, fill: "ink" },
    {
      shape: "rect",
      x: 96,
      y: 20,
      width: 92,
      height: 24,
      rx: 12,
      stroke: "ink",
      strokeWidth: 2,
      dash: "4 2",
    },
    {
      shape: "rect",
      x: 96,
      y: 58,
      width: 92,
      height: 24,
      rx: 12,
      stroke: "ink",
      strokeWidth: 2,
      dash: "4 2",
    },
    {
      shape: "rect",
      x: 96,
      y: 96,
      width: 92,
      height: 24,
      rx: 12,
      stroke: "ink",
      strokeWidth: 2,
      dash: "4 2",
    },
  ],
  "me-week-empty": weekSceneShapes("me-week-empty", { letters: SAMPLE_WEEK, todayIndex: 1 }),
  "me-week-done": weekSceneShapes("me-week-done", { letters: SAMPLE_WEEK, todayIndex: 4 }),
  "shift-not-found": [
    {
      shape: "rect",
      x: 10,
      y: 56,
      width: 150,
      height: 54,
      rx: 27,
      stroke: "ink",
      strokeWidth: 2,
      dash: "4 2",
    },
    { shape: "circle", cx: 160, cy: 40, r: 35, fill: "ground" },
    { shape: "circle", cx: 160, cy: 40, r: 30, fill: "ink" },
    {
      shape: "path",
      d: "M150 32A10 10 0 1 1 164 41C162 42 160 44 160 47.5M160 56.5H160.01",
      stroke: "ground",
      strokeWidth: 6,
    },
  ],
  "no-absent": [
    { shape: "circle", cx: 38, cy: 54, r: 15, fill: "ink" },
    { shape: "path", d: "M8 101A30 30 0 0 1 68 101Z", fill: "ink" },
    { shape: "path", d: "M29 86L36 93L48 80", stroke: "ground", strokeWidth: 5 },
    { shape: "circle", cx: 100, cy: 54, r: 15, fill: "ink" },
    { shape: "path", d: "M70 101A30 30 0 0 1 130 101Z", fill: "ink" },
    { shape: "path", d: "M91 86L98 93L110 80", stroke: "ground", strokeWidth: 5 },
    { shape: "circle", cx: 162, cy: 54, r: 15, fill: "ink" },
    { shape: "path", d: "M132 101A30 30 0 0 1 192 101Z", fill: "ink" },
    { shape: "path", d: "M153 86L160 93L172 80", stroke: "ground", strokeWidth: 5 },
  ],
  "no-eligible-swap": [
    { shape: "rect", x: 6, y: 46, width: 76, height: 48, rx: 24, fill: "ink" },
    { shape: "circle", cx: 30, cy: 70, r: 11, fill: "ground" },
    { shape: "path", d: "M88 56H112L104 48M112 84H88L96 92", stroke: "ink", strokeWidth: 5.5 },
    {
      shape: "rect",
      x: 120,
      y: 48,
      width: 72,
      height: 44,
      rx: 22,
      stroke: "ink",
      strokeWidth: 2,
      dash: "4 2",
    },
  ],
  "group-empty": [
    { shape: "rect", x: 12, y: 8, width: 176, height: 36, rx: 18, fill: "ink" },
    { shape: "circle", cx: 40, cy: 88, r: 12, stroke: "ink", strokeWidth: 2, dash: "4 2" },
    { shape: "path", d: "M14 130A26 26 0 0 1 66 130Z", stroke: "ink", strokeWidth: 2, dash: "4 2" },
    { shape: "circle", cx: 100, cy: 88, r: 12, stroke: "ink", strokeWidth: 2, dash: "4 2" },
    {
      shape: "path",
      d: "M74 130A26 26 0 0 1 126 130Z",
      stroke: "ink",
      strokeWidth: 2,
      dash: "4 2",
    },
    { shape: "circle", cx: 160, cy: 88, r: 12, stroke: "ink", strokeWidth: 2, dash: "4 2" },
    {
      shape: "path",
      d: "M134 130A26 26 0 0 1 186 130Z",
      stroke: "ink",
      strokeWidth: 2,
      dash: "4 2",
    },
  ],
  "requests-none": [
    {
      shape: "rect",
      x: 14,
      y: 54,
      width: 172,
      height: 76,
      rx: 18,
      stroke: "ink",
      strokeWidth: 2,
      dash: "4 2",
    },
    { shape: "circle", cx: 100, cy: 42, r: 40, fill: "ground" },
    { shape: "circle", cx: 100, cy: 42, r: 34, fill: "ink" },
    { shape: "path", d: "M80 33H118L109 24M120 51H82L91 60", stroke: "ground", strokeWidth: 6 },
  ],
  "pickup-none": [
    {
      shape: "rect",
      x: 10,
      y: 38,
      width: 180,
      height: 64,
      rx: 32,
      stroke: "ink",
      strokeWidth: 2,
      dash: "4 2",
    },
    { shape: "path", d: "M100 56V84M86 70H114", stroke: "ink", strokeWidth: 7 },
  ],
  "active-none": [
    { shape: "circle", cx: 54, cy: 70, r: 44, fill: "ink" },
    { shape: "path", d: "M54 44V70L71 80", stroke: "ground", strokeWidth: 7 },
    {
      shape: "rect",
      x: 112,
      y: 36,
      width: 76,
      height: 26,
      rx: 13,
      stroke: "ink",
      strokeWidth: 2,
      dash: "4 2",
    },
    {
      shape: "rect",
      x: 112,
      y: 78,
      width: 60,
      height: 26,
      rx: 13,
      stroke: "ink",
      strokeWidth: 2,
      dash: "4 2",
    },
  ],
  "mine-none": [
    { shape: "circle", cx: 50, cy: 67, r: 20, fill: "ink" },
    { shape: "path", d: "M8 132A42 42 0 0 1 92 132Z", fill: "ink" },
    {
      shape: "path",
      d: "M116 12H172A16 16 0 0 1 188 28V56A16 16 0 0 1 172 72H130L106 90L112 72H116A16 16 0 0 1 100 56V28A16 16 0 0 1 116 12Z",
      stroke: "ink",
      strokeWidth: 2,
      dash: "4 2",
    },
  ],
  "approve-none": [
    {
      shape: "rect",
      x: 12,
      y: 10,
      width: 176,
      height: 62,
      rx: 18,
      stroke: "ink",
      strokeWidth: 2,
      dash: "4 2",
    },
    { shape: "rect", x: 10, y: 86, width: 86, height: 46, rx: 23, fill: "ink" },
    { shape: "path", d: "M44 100L62 118M62 100L44 118", stroke: "ground", strokeWidth: 5.5 },
    { shape: "rect", x: 104, y: 86, width: 86, height: 46, rx: 23, fill: "ink" },
    { shape: "path", d: "M133 109L142 118L160 100", stroke: "ground", strokeWidth: 5.5 },
  ],
  "history-none": [
    { shape: "path", d: "M65.3 28.6A54 54 0 1 1 46 70", stroke: "ink", strokeWidth: 16 },
    { shape: "path", d: "M53 38.9L78.9 35.4L60.9 14Z", fill: "ink", stroke: "ink", strokeWidth: 4 },
    { shape: "path", d: "M100 42V70L120 82", stroke: "ink", strokeWidth: 10 },
  ],
  "admin-team-none": [
    { shape: "rect", x: 58, y: 8, width: 84, height: 70, rx: 16, fill: "ink" },
    {
      shape: "path",
      d: "M100 22L106 34L119 36L109.5 45L112 58L100 52L88 58L90.5 45L81 36L94 34Z",
      fill: "ground",
    },
    { shape: "rect", x: 44, y: 84, width: 112, height: 18, rx: 9, fill: "ink" },
    { shape: "rect", x: 56, y: 102, width: 12, height: 32, rx: 5, fill: "ink" },
    { shape: "rect", x: 132, y: 102, width: 12, height: 32, rx: 5, fill: "ink" },
  ],
  "people-nomatch": [
    { shape: "circle", cx: 56, cy: 67, r: 20, fill: "ink" },
    { shape: "path", d: "M14 132A42 42 0 0 1 98 132Z", fill: "ink" },
    { shape: "circle", cx: 136, cy: 60, r: 44, fill: "ground" },
    { shape: "circle", cx: 136, cy: 60, r: 32, stroke: "ink", strokeWidth: 12 },
    { shape: "path", d: "M161 85L186 110", stroke: "ink", strokeWidth: 15 },
    { shape: "path", d: "M126 50L146 70M146 50L126 70", stroke: "ink", strokeWidth: 6 },
  ],
  "teammates-none": [
    { shape: "circle", cx: 36, cy: 54, r: 15, fill: "ink" },
    { shape: "path", d: "M6 101A30 30 0 0 1 66 101Z", fill: "ink" },
    { shape: "circle", cx: 100, cy: 54, r: 13, stroke: "ink", strokeWidth: 2, dash: "4 2" },
    { shape: "path", d: "M72 99A28 28 0 0 1 128 99Z", stroke: "ink", strokeWidth: 2, dash: "4 2" },
    { shape: "circle", cx: 164, cy: 54, r: 13, stroke: "ink", strokeWidth: 2, dash: "4 2" },
    { shape: "path", d: "M136 99A28 28 0 0 1 192 99Z", stroke: "ink", strokeWidth: 2, dash: "4 2" },
  ],
  "scheduling-locked": [
    { shape: "rect", x: 10, y: 12, width: 22, height: 116, rx: 9, fill: "ink" },
    { shape: "rect", x: 37, y: 12, width: 22, height: 116, rx: 9, fill: "ink" },
    { shape: "rect", x: 141, y: 12, width: 22, height: 116, rx: 9, fill: "ink" },
    { shape: "rect", x: 168, y: 12, width: 22, height: 116, rx: 9, fill: "ink" },
    { shape: "path", d: "M82 64V52A18 18 0 0 1 118 52V64", stroke: "ink", strokeWidth: 10 },
    { shape: "rect", x: 68, y: 62, width: 64, height: 58, rx: 14, fill: "ink" },
    { shape: "circle", cx: 100, cy: 86, r: 7, fill: "ground" },
    { shape: "path", d: "M100 90V104", stroke: "ground", strokeWidth: 7 },
  ],
  "no-areas": [
    {
      shape: "rect",
      x: 10,
      y: 52,
      width: 48,
      height: 76,
      rx: 8,
      stroke: "ink",
      strokeWidth: 2,
      dash: "4 2",
    },
    {
      shape: "rect",
      x: 142,
      y: 52,
      width: 48,
      height: 76,
      rx: 8,
      stroke: "ink",
      strokeWidth: 2,
      dash: "4 2",
    },
    { shape: "path", d: "M66 130V36L100 10L134 36V130Z", fill: "ink" },
    { shape: "rect", x: 80, y: 48, width: 14, height: 14, rx: 3, fill: "ground" },
    { shape: "rect", x: 106, y: 48, width: 14, height: 14, rx: 3, fill: "ground" },
    { shape: "rect", x: 80, y: 74, width: 14, height: 14, rx: 3, fill: "ground" },
    { shape: "rect", x: 106, y: 74, width: 14, height: 14, rx: 3, fill: "ground" },
    { shape: "rect", x: 90, y: 104, width: 20, height: 26, rx: 4, fill: "ground" },
  ],
  "alerts-none": [
    { shape: "path", d: "M50 104V66A50 50 0 0 1 150 66V104L164 118H36Z", fill: "ink" },
    { shape: "path", d: "M84 132H116", stroke: "ink", strokeWidth: 9 },
    { shape: "path", d: "M100 8V16", stroke: "ink", strokeWidth: 8 },
  ],
  "alerts-filtered": [
    { shape: "rect", x: 8, y: 8, width: 184, height: 44, rx: 22, fill: "ink" },
    { shape: "circle", cx: 36, cy: 30, r: 9, stroke: "ground", strokeWidth: 5 },
    { shape: "path", d: "M43 37L50 44", stroke: "ground", strokeWidth: 5 },
    { shape: "rect", x: 62, y: 25, width: 70, height: 10, rx: 5, fill: "ground" },
    {
      shape: "rect",
      x: 10,
      y: 66,
      width: 180,
      height: 26,
      rx: 13,
      stroke: "ink",
      strokeWidth: 2,
      dash: "4 2",
    },
    {
      shape: "rect",
      x: 10,
      y: 106,
      width: 144,
      height: 26,
      rx: 13,
      stroke: "ink",
      strokeWidth: 2,
      dash: "4 2",
    },
  ],
  "alert-gone": [
    { shape: "path", d: "M50 102V66A50 50 0 0 1 150 66V102L164 116H36Z", fill: "ink" },
    { shape: "path", d: "M84 132H116", stroke: "ink", strokeWidth: 9 },
    { shape: "path", d: "M28 8L172 132", stroke: "ground", strokeWidth: 22 },
    { shape: "path", d: "M28 8L172 132", stroke: "ink", strokeWidth: 9 },
  ],
  "profile-unavailable": [
    { shape: "circle", cx: 60, cy: 61, r: 23, fill: "ink" },
    { shape: "path", d: "M12 134A48 48 0 0 1 108 134Z", fill: "ink" },
    {
      shape: "path",
      d: "M129.1 69.1A38 38 0 0 1 182.9 69.1M140.4 80.4A22 22 0 0 1 171.6 80.4",
      stroke: "ink",
      strokeWidth: 9,
    },
    { shape: "circle", cx: 156, cy: 96, r: 6, fill: "ink" },
    { shape: "path", d: "M128 52L184 108", stroke: "ground", strokeWidth: 20 },
    { shape: "path", d: "M128 52L184 108", stroke: "ink", strokeWidth: 9 },
  ],
  "no-devices": [
    {
      shape: "rect",
      x: 16,
      y: 22,
      width: 110,
      height: 84,
      rx: 12,
      stroke: "ink",
      strokeWidth: 2,
      dash: "4 2",
    },
    {
      shape: "rect",
      x: 4,
      y: 110,
      width: 131,
      height: 12,
      rx: 6,
      stroke: "ink",
      strokeWidth: 2,
      dash: "4 2",
    },
    {
      shape: "rect",
      x: 144,
      y: 24,
      width: 52,
      height: 104,
      rx: 10,
      stroke: "ink",
      strokeWidth: 2,
      dash: "4 2",
    },
    // A Dynamic Island in an iPhone's proportions: about a third of the width.
    { shape: "rect", x: 162, y: 29, width: 16, height: 4.5, rx: 2.25, fill: "ink" },
  ],
  "person-not-found": [
    { shape: "rect", x: 10, y: 8, width: 180, height: 34, rx: 17, fill: "ink" },
    { shape: "circle", cx: 36, cy: 19, r: 6, fill: "ground" },
    { shape: "path", d: "M24 38A12 12 0 0 1 48 38Z", fill: "ground" },
    { shape: "rect", x: 58, y: 20, width: 92, height: 10, rx: 5, fill: "ground" },
    {
      shape: "rect",
      x: 12,
      y: 55,
      width: 176,
      height: 30,
      rx: 15,
      stroke: "ink",
      strokeWidth: 2,
      dash: "4 2",
    },
    { shape: "rect", x: 10, y: 98, width: 180, height: 34, rx: 17, fill: "ink" },
    { shape: "circle", cx: 36, cy: 109, r: 6, fill: "ground" },
    { shape: "path", d: "M24 128A12 12 0 0 1 48 128Z", fill: "ground" },
    { shape: "rect", x: 58, y: 110, width: 92, height: 10, rx: 5, fill: "ground" },
  ],
  // A load that failed for want of a connection: the wifi mark, struck out.
  offline: [
    { shape: "path", d: "M46.3 62.3A76 76 0 0 1 153.7 62.3", stroke: "ink", strokeWidth: 13 },
    { shape: "path", d: "M67.5 83.5A46 46 0 0 1 132.5 83.5", stroke: "ink", strokeWidth: 13 },
    { shape: "circle", cx: 100, cy: 116, r: 11, fill: "ink" },
    { shape: "path", d: "M50 22L150 126", stroke: "ground", strokeWidth: 24 },
    { shape: "path", d: "M50 22L150 126", stroke: "ink", strokeWidth: 10 },
  ],
  // Any other failed load: the page that didn't arrive, flagged.
  "load-failed": [
    { shape: "rect", x: 14, y: 30, width: 132, height: 96, rx: 16, fill: "ink" },
    { shape: "rect", x: 32, y: 52, width: 72, height: 10, rx: 5, fill: "ground" },
    { shape: "rect", x: 32, y: 74, width: 92, height: 10, rx: 5, fill: "ground" },
    { shape: "rect", x: 32, y: 96, width: 56, height: 10, rx: 5, fill: "ground" },
    { shape: "circle", cx: 154, cy: 46, r: 36, fill: "ground" },
    { shape: "circle", cx: 154, cy: 46, r: 30, fill: "ink" },
    { shape: "path", d: "M154 31V50M154 62H154.01", stroke: "ground", strokeWidth: 7 },
  ],
};
