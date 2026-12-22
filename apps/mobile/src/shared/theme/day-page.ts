import type { HolidayLook } from "@dubgrid/domain";
import { HOLIDAY_WASH, homeWash, type HomeWash } from "./home-wash";
import { darkMobileColors, mobileColors, type MobileColors } from "./tokens";

// Signing in, recovery and the first run on Home's own colors, all the way
// down the page (owner, 2026-12-21, option 1b of the "Sign-in screens in the
// day's colors" canvas). White words sit on the color, and the form on it as
// the light theme turns pale. `day-page.test.ts` reads every word on every day.

// Home's summer orange, a step deeper: the line under the title reads over it.
const SUMMER_TOP = ["#A4440B", "#BF6119"] as const;

/** The room the light colors need under the start of the form to turn pale. */
export const DAY_PAGE_BELOW_FORM = 300;

/**
 * The page's colors, `height` points tall, for a form that starts at `formTop`,
 * at least `DAY_PAGE_BELOW_FORM` above the foot.
 * The light colors turn pale by where the form is rather than by a share of the
 * screen, so a longer title or larger text never runs into the pale part.
 */
export function dayPageWash(
  look: HolidayLook | null,
  isDark: boolean,
  formTop: number,
  height: number,
): HomeWash {
  const wash = homeWash(look, isDark);
  if (isDark) return wash;
  const [first, second, third, fourth, last] = wash.colors;
  const [top, middle] = look === "summer" ? SUMMER_TOP : [first!, second!];
  return {
    colors: [top, top, middle, third!, fourth!, last!],
    locations: [0, formTop - 60, formTop + 14, formTop + 110, formTop + 250, height].map(
      (y) => y / height,
    ),
  };
}

/** Clear of the fold on the colored side, so no word reaches where the color starts to thin. */
export const DAY_PAGE_FOLD_GUTTER = 72;
/** Where the form's half starts past the fold. */
export const DAY_PAGE_FORM_GUTTER = 32;

/**
 * The page opened out on an iPhone Duo (owner, 2026-12-21, "Pool" on the
 * "iPhone Duo washes and mockup" canvas): the day's color gathers behind the
 * words and drawing on the left half and melts out towards the far corner,
 * with no line anywhere. Its stops are mixed in OKLab and blurred, so the
 * eye finds no step; the form sits on a card of its own (`dayPageCard`).
 */
export type DayPagePool = {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  colors: string[];
  locations: number[];
};

/** Where the pool gathers, and how far across it reaches as a share of the width. */
export type DayPagePoolPlace = { x: number; y: number; reach: number };

export function dayPagePool(
  look: HolidayLook | null,
  isDark: boolean,
  fold: number,
  width: number,
  height: number,
  centre: DayPagePoolPlace = { x: fold * 0.25, y: height * 0.37, reach: 1.05 },
): DayPagePool {
  const wash = homeWash(look, isDark).colors;
  const [deep, middle] = look === "summer" && !isDark ? SUMMER_TOP : [wash[0]!, wash[1]!];
  const stops: [number, string][] = isDark
    ? [
        [0, deep],
        [0.32, deep],
        [0.6, middle],
        [0.85, wash[2]!],
        [1, "#09090C"],
      ]
    : [
        [0, deep],
        [0.36, deep],
        [0.52, middle],
        [0.74, wash[2]!],
        [1, wash[3]!],
      ];
  const smooth = blurred(stops, isDark ? 0.09 : 0.085);
  return {
    cx: centre.x,
    cy: centre.y,
    rx: width * centre.reach,
    ry: height * 1.35,
    colors: smooth.map(([, color]) => color),
    locations: smooth.map(([at]) => at),
  };
}

/**
 * Where the pool gathers when the words stand centered across both halves, as
 * in the first run opened out: over the middle, near the top.
 */
export function dayPagePoolCentre(width: number, height: number): DayPagePoolPlace {
  // Reaching a little further, so the status bar stays white in the side
  // column on either side.
  return { x: width / 2, y: height * 0.18, reach: 1.12 };
}

/** How far out the pool has turned pale enough for the pieces' own colors. */
export function dayPagePoolPale(isDark: boolean) {
  return isDark ? 0.85 : 0.6;
}

/** The pool's color at a point. */
export function dayPagePoolAt(
  { cx, cy, rx, ry, colors, locations }: DayPagePool,
  x: number,
  y: number,
): string {
  return dayPageColorAt(
    { colors, locations },
    Math.min(1, Math.hypot((x - cx) / rx, (y - cy) / ry)),
  );
}

/**
 * The card the form's half sits on, opened out: the pool turns through tones
 * neither white nor dark words read on, so nothing is set on it there. Light,
 * the app's own white page; dark, a glass a shade lighter than the color.
 */
export const DAY_PAGE_CARD = { light: "#FFFFFF", dark: "rgba(255, 255, 255, 0.07)" } as const;

/** The form's colors on that card: the app's own, with the day's button and links. */
export function dayPageCardColors(look: HolidayLook | null, isDark: boolean): MobileColors {
  if (isDark) return dayPageFormColors(look, true);
  return {
    ...dayPageFormColors(look, false),
    inputBackgroundOnHalo: mobileColors.inputBackground,
  };
}

const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toGamma = (v: number) => {
  const c = Math.min(1, Math.max(0, v));
  return c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
};
type Lab = [number, number, number];
function toLab(hex: string): Lab {
  const [r, g, b] = [1, 3, 5].map((i) => toLinear(parseInt(hex.slice(i, i + 2), 16) / 255)) as Lab;
  const [l, m, s] = [
    0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b,
    0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b,
    0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b,
  ].map(Math.cbrt) as Lab;
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}
function toHex([L, A, B]: Lab): string {
  const [l, m, s] = [
    L + 0.3963377774 * A + 0.2158037573 * B,
    L - 0.1055613458 * A - 0.0638541728 * B,
    L - 0.0894841775 * A - 1.291485548 * B,
  ].map((v) => v ** 3) as Lab;
  return `#${[
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ]
    .map((v) =>
      Math.round(toGamma(v) * 255)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")
    .toUpperCase()}`;
}

// Even samples of the stops, each the Gaussian-weighted mean of its
// neighbors in OKLab: corners rounded off, so no ring shows where one
// color starts to give way to the next.
const SAMPLES = 40;
function blurred(stops: readonly [number, string][], reach: number): [number, string][] {
  const labs = stops.map(([at, color]) => [at, toLab(color)] as const);
  const at = (x: number): Lab => {
    if (x <= labs[0]![0]) return labs[0]![1];
    for (let i = 1; i < labs.length; i++) {
      const [to, end] = labs[i]!;
      if (x <= to) {
        const [from, start] = labs[i - 1]!;
        const t = to > from ? (x - from) / (to - from) : 1;
        return start.map((v, k) => v + (end[k]! - v) * t) as Lab;
      }
    }
    return labs[labs.length - 1]![1];
  };
  return Array.from({ length: SAMPLES + 1 }, (_, i) => {
    const x = i / SAMPLES;
    let weight = 0;
    const sum: Lab = [0, 0, 0];
    for (let k = -12; k <= 12; k++) {
      const w = Math.exp(-0.5 * (k / 5) ** 2);
      at(x + (k / 5) * reach).forEach((v, j) => (sum[j] += v * w));
      weight += w;
    }
    return [x, toHex(sum.map((v) => v / weight) as Lab)];
  });
}

/** Where a drawing, whole and centred in `room`, really stands. */
export function drawnIn<Rect extends { x: number; y: number; width: number; height: number }>(
  room: Rect,
  xml: string | null,
): Rect {
  const [, , wide, high] = (/viewBox="([^"]+)"/.exec(xml ?? "")?.[1] ?? "").split(" ").map(Number);
  if (!wide || !high) return room;
  const scale = Math.min(room.width / wide, room.height / high);
  const [width, height] = [wide * scale, high * scale];
  return {
    ...room,
    x: room.x + (room.width - width) / 2,
    y: room.y + (room.height - height) / 2,
    width,
    height,
  };
}

/** The page's color `at` a share of its height, for what fades into it. */
export function dayPageColorAt({ colors, locations }: HomeWash, at: number): string {
  const next = Math.max(
    1,
    locations.findIndex((location) => location >= at),
  );
  const [from, to] = [locations[next - 1]!, locations[next]!];
  const mix = to > from ? Math.min(1, (at - from) / (to - from)) : 1;
  const [a, b] = [colors[next - 1]!, colors[next]!];
  return `#${[1, 3, 5]
    .map((i) => {
      const start = parseInt(a.slice(i, i + 2), 16);
      const value = start + (parseInt(b.slice(i, i + 2), 16) - start) * mix;
      return Math.round(value).toString(16).padStart(2, "0");
    })
    .join("")}`;
}

/** What falls over the pale half of a light page: each day's colors, deep enough to see there. */
export const DAY_PAGE_FALL: Record<HolidayLook, readonly string[]> = {
  newyear: ["#B07A12", "#C24A78", "#1F8A68", "#5644B0"],
  valentine: ["#D04677", "#B5214F", "#E0628F"],
  stpatrick: ["#278F54", "#13703F", "#5BA84A"],
  spring: ["#C2528C", "#8C68CF", "#C08A1E"],
  summer: ["#D06A1C", "#C98A12"],
  fourth: ["#C93A4C", "#1C2A6E", "#3E57C4"],
  labor: ["#357566", "#C93A4C", "#3E57C4"],
  fall: ["#BB5A26", "#C98A12", "#9A3E18"],
  halloween: ["#C8641A", "#6E2A86", "#B0530F"],
  thanksgiving: ["#AA501C", "#C98A12", "#873610"],
  winter: ["#22687A", "#134E5E", "#4C93A6"],
  holidays: ["#1C7770", "#0E5A57", "#3E9A92"],
  christmas: ["#1F7C50", "#C0392F", "#14603E"],
};

const deepen = (hex: string, by: number) =>
  `#${[1, 3, 5]
    .map((at) =>
      Math.round(parseInt(hex.slice(at, at + 2), 16) * by)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;

/** The logo on the color: white, its outer cards a step quieter. */
export function dayPageMark(look: HolidayLook | null) {
  return { center: "#FFFFFF", side: look ? "rgba(255, 255, 255, 0.66)" : "#A6C2F8" };
}

/** Words on the color, above the form: white in either theme. */
export function dayPageHeadColors(isDark: boolean): MobileColors {
  const quiet = isDark ? "rgba(255, 255, 255, 0.9)" : "rgba(255, 255, 255, 0.98)";
  return {
    ...(isDark ? darkMobileColors : mobileColors),
    textPrimary: "#FFFFFF",
    textSecondary: quiet,
    textMuted: quiet,
    textSubtle: quiet,
    brand: "#FFFFFF",
  };
}

/**
 * The form's colors: solid white fields and a button in the day's color on the
 * light page; see-through fields, a white button and white links on the dark.
 */
export function dayPageFormColors(look: HolidayLook | null, isDark: boolean): MobileColors {
  const top = dayPageWash(look, isDark, 0, DAY_PAGE_BELOW_FORM).colors[0]!;
  if (!isDark) {
    return {
      ...mobileColors,
      brand: deepen(top, 0.62),
      buttonPrimaryBg: look ? top : mobileColors.buttonPrimaryBg,
      inputBackgroundOnHalo: "#FFFFFF",
      inputBorderFocused: look ? HOLIDAY_WASH[look].light[1]! : mobileColors.inputBorderFocused,
    };
  }
  const quiet = "rgba(255, 255, 255, 0.88)";
  return {
    ...darkMobileColors,
    surface: "rgba(255, 255, 255, 0.12)",
    border: "rgba(255, 255, 255, 0.2)",
    borderSubtle: "rgba(255, 255, 255, 0.2)",
    textPrimary: "#FFFFFF",
    textSecondary: quiet,
    textMuted: quiet,
    textSubtle: quiet,
    // The theme's red is too deep for a see-through fill over the color.
    dangerText: "#FFC2C2",
    warningText: "#FFE08A",
    successText: "#A7F3C0",
    success: "#A7F3C0",
    brand: "#FFFFFF",
    buttonPrimaryBg: "#FFFFFF",
    textInverse: top,
    ripplePrimary: darkMobileColors.rippleNeutral,
    inputBackgroundOnHalo: "rgba(255, 255, 255, 0.14)",
    inputEdgeOnHalo: "rgba(255, 255, 255, 0.2)",
    inputBorderFocused: "#FFFFFF",
    inputBorderError: "#FFC2C2",
  };
}
