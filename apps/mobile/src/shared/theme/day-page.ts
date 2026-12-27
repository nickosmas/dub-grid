import { smoothCurve, smoothGradient } from "@dubgrid/design-tokens";
import type { HolidayLook } from "@dubgrid/domain";
import { HOLIDAY_WASH, homeWash, homeWashKeys, type HomeWash } from "./home-wash";
import { toHex, toLab, type Lab } from "./oklab";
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
  if (isDark) return homeWash(look, true);
  const [first, second, third, fourth, last] = homeWashKeys(look, false).colors;
  const [top, middle] = look === "summer" ? SUMMER_TOP : [first!, second!];
  return smoothGradient(
    [top, top, middle, third!, fourth!, last!],
    [0, formTop - 60, formTop + 14, formTop + 110, formTop + 250, height].map((y) => y / height),
  );
}

/** Clear of the fold on the colored side, so no word reaches where the color starts to thin. */
export const DAY_PAGE_FOLD_GUTTER = 112;
/** Where the form's half starts past the fold. */
export const DAY_PAGE_FORM_GUTTER = 48;

/**
 * The page opened out on an iPhone Duo (owner, 2026-12-22, replacing
 * 2026-12-21's card): the day's color gathers behind the words and drawing on
 * the left half and thins across the right, so the form, preview or lock
 * screen stands straight on the page with no card. Smoothness comes before a
 * pale page (owner, 2026-12-26): the light page stays tinted to its far edge and
 * the form's words are nearly black for it, so the color changes at one steady
 * pace, mixed in OKLab, from one edge of the screen to the other.
 */
export type DayPagePool = {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  colors: string[];
  locations: number[];
};

const DARK_GROUND = "#09090C";
/** Where it gathers, as shares of the fold and the height, and how far down it reaches. */
const POOL = { x: 0, y: 0.4, down: 3 } as const;
/** The lightest color white words read on, and the darkest the form's own words do. */
const UNDER_WORDS = 0.155;
const UNDER_FORM = 0.23;
/** The lightest the light page turns, and the least it must. */
const FAR_EDGE = { most: 0.62, least: 0.46 } as const;
/** A day whose color starts lighter than this starts deeper, for room to change under the words. */
const DEEPEST = 0.41;

export function dayPagePool(
  look: HolidayLook | null,
  isDark: boolean,
  fold: number,
  width: number,
  height: number,
): DayPagePool {
  const wash = homeWashKeys(look, isDark).colors;
  const [top, middle] = look === "summer" && !isDark ? SUMMER_TOP : [wash[0]!, wash[1]!];
  const [light, ...hue] = toLab(top);
  const deep = toHex([Math.min(light, DEEPEST), ...hue]);
  const colorAt = colorPath([deep, middle, wash[2]!, isDark ? DARK_GROUND : wash[3]!]);
  const cx = fold * POOL.x;
  const rx = width - cx;
  const reach = (x: number) => (x - cx) / rx;
  const words = reach(fold - DAY_PAGE_FOLD_GUTTER);
  const underWords = firstAsLight(colorAt, UNDER_WORDS);
  // On from the words at the pace that got there, as far as the light page may go.
  const far = Math.min(
    firstAsLight(colorAt, FAR_EDGE.most),
    Math.max(firstAsLight(colorAt, FAR_EDGE.least), underWords / words),
  );
  const steady =
    underWords + ((far - underWords) * (reach(fold + DAY_PAGE_FORM_GUTTER) - words)) / (1 - words);
  // The dark ground takes white words anywhere.
  const turned = isDark
    ? [
        [0, 0],
        [1, 1],
      ]
    : [
        [0, 0],
        [words, Math.min(underWords, far * words)],
        [reach(fold + DAY_PAGE_FORM_GUTTER), Math.max(steady, firstAsLight(colorAt, UNDER_FORM))],
        [1, far],
      ];
  const fade = smoothCurve(turned.map(([at, value]) => ({ at: at!, value: [value!] })));
  const locations = Array.from({ length: SAMPLES + 1 }, (_, i) => i / SAMPLES);
  return {
    cx,
    cy: height * POOL.y,
    rx,
    ry: height * POOL.down,
    colors: locations.map((at) => toHex(colorAt(softened(fade, at)))),
    locations,
  };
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

const SAMPLES = 80;
type Point = { readonly at: number; readonly value: readonly number[] };

function between(points: readonly Point[], at: number): number[] {
  const next = Math.max(
    1,
    points.findIndex((point) => point.at >= at),
  );
  const [from, to] = [points[next - 1]!, points[next]!];
  const t = to.at > from.at ? (at - from.at) / (to.at - from.at) : 1;
  return from.value.map((v, i) => v + (to.value[i]! - v) * t);
}

/** The day's colors as one curve, from 0 to 1 by how far apart the eye finds them. */
function colorPath(colors: readonly string[]): (share: number) => Lab {
  const labs = colors.map(toLab);
  const far = [0];
  labs.slice(1).forEach((lab, i) => {
    far.push(far[i]! + Math.hypot(...lab.map((v, k) => v - labs[i]![k]!)));
  });
  const path = smoothCurve(labs.map((value, i) => ({ at: far[i]! / far[far.length - 1]!, value })));
  return (share) => between(path, share) as Lab;
}

/** How far along the path the color is first this light. */
function firstAsLight(colorAt: (share: number) => Lab, luminance: number): number {
  let share = 0;
  while (share < 1 && luminanceOf(toHex(colorAt(share))) < luminance) share += 0.005;
  return Math.min(1, share);
}

function luminanceOf(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

/** The fade at a point, averaged with what lies close by, so its speed never jumps. */
function softened(fade: readonly Point[], at: number): number {
  let [sum, weight] = [0, 0];
  for (let k = -8; k <= 8; k++) {
    const w = Math.exp(-0.5 * (k / 4) ** 2);
    sum += w * between(fade, Math.min(1, Math.max(0, at + k * 0.005)))[0]!;
    weight += w;
  }
  return sum / weight;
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

// The theme's quieter grays fade into a tint.
const TINTED_INKS = {
  textPrimary: "#05060A",
  textSecondary: "#14161C",
  textMuted: "#1A1C22",
  textSubtle: "#1A1C22",
} as const;

/**
 * The form's colors: solid white fields and a button in the day's color on the
 * light page; see-through fields, a white button and white links on the dark.
 */
export function dayPageFormColors(
  look: HolidayLook | null,
  isDark: boolean,
  /** Opened out on an iPhone Duo, where the light page stays tinted under the form. */
  isTinted = false,
): MobileColors {
  const top = dayPageWash(look, isDark, 0, DAY_PAGE_BELOW_FORM).colors[0]!;
  if (!isDark) {
    return {
      ...mobileColors,
      ...(isTinted ? TINTED_INKS : null),
      brand: deepen(top, isTinted ? 0.27 : 0.62),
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
