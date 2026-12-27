import type { HolidayLook } from "@dubgrid/domain";
import { HOLIDAY_WASH, homeWash, homeWashKeys, type HomeWash } from "./home-wash";
import { toHex, toLab } from "./oklab";
import { colorPath, firstAsLight, steadyWash, type Turn } from "./steady-wash";
import {
  darkMobileColors,
  raisedDarkMobileColors,
  mobileColors,
  type MobileColors,
} from "./tokens";

// Signing in, recovery and the first run on Home's own colors, all the way
// down the page (owner, 2026-12-21, option 1b of the "Sign-in screens in the
// day's colors" canvas). White words sit on the color, and the form on it as
// the light theme turns pale. `day-page.test.ts` reads every word on every day.

// Home's summer orange, a step deeper: the line under the title reads over it.
const SUMMER_TOP = ["#A4440B", "#BF6119"] as const;

/** The room the light colors need under the start of the form to turn pale. */
export const DAY_PAGE_BELOW_FORM = 300;

/** How tall the page is drawn, for a form or preview that starts at `formTop`. */
export function dayPageHeight(formTop: number, windowHeight: number): number {
  return Math.max(windowHeight, formTop + DAY_PAGE_BELOW_FORM);
}

/** The lightest color white words read on, and the darkest the form's own words do. */
const UNDER_WORDS = 0.155;
const UNDER_FORM = 0.23;
/** Opened out, the form stands straight on the color from its first letter: near 7:1 there. */
const POOL_UNDER_FORM = 0.3;
/** A day whose color starts lighter than this starts deeper, for room to change under the words. */
const DEEPEST = 0.41;

function lightKeys(look: HolidayLook | null): [string, string, ...string[]] {
  const [first, second, ...rest] = homeWashKeys(look, false).colors;
  const [top, middle] = look === "summer" ? SUMMER_TOP : [first!, second!];
  const [light, ...hue] = toLab(top);
  return [toHex([Math.min(light, DEEPEST), ...hue]), middle, ...rest];
}

/**
 * The page's colors, `height` points tall, for a form that starts at `formTop`,
 * at least `DAY_PAGE_BELOW_FORM` above the foot.
 * The light colors change at one pace down the page, held back only where white
 * words still sit on them, so a longer title or larger text never runs into the
 * pale part.
 */
export function dayPageWash(
  look: HolidayLook | null,
  isDark: boolean,
  formTop: number,
  height: number,
): HomeWash {
  if (isDark) return homeWash(look, true);
  const colorAt = colorPath(lightKeys(look));
  const [words, form] = [(formTop - 20) / height, (formTop + 76) / height];
  const underWords = Math.min(firstAsLight(colorAt, UNDER_WORDS), words);
  const steady = underWords + ((1 - underWords) * (form - words)) / (1 - words);
  return steadyWash(colorAt, [
    [0, 0],
    [words, underWords],
    [form, Math.max(steady, firstAsLight(colorAt, UNDER_FORM))],
    [1, 1],
  ]);
}

/** Clear of the fold on the colored side, so no word reaches where the color starts to thin. */
export const DAY_PAGE_FOLD_GUTTER = 112;
/** Where the form's half starts past the fold. */
export const DAY_PAGE_FORM_GUTTER = 48;

/**
 * The page opened out on an iPhone Duo (owner, 2026-12-22, replacing
 * 2026-12-21's card): the day's color gathers behind the words and drawing on
 * the left half and thins across the right, so the form, preview or lock
 * screen stands straight on the page with no card. The light page
 * turns nearly as pale as a phone's (owner, 2026-12-26), at one steady pace,
 * mixed in OKLab, from one edge of the screen to the other.
 */
export type DayPagePool = {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  colors: readonly string[];
  locations: readonly number[];
};

const DARK_GROUND = "#09090C";
/** Where it gathers, as shares of the fold and the height, and how far down it reaches. */
const POOL = { x: 0, y: 0.4, down: 3 } as const;
/** How light the light page turns: as pale as a white field still shows on. */
const FAR_EDGE = 0.88;

export function dayPagePool(
  look: HolidayLook | null,
  isDark: boolean,
  fold: number,
  width: number,
  height: number,
): DayPagePool {
  const colorAt = colorPath(
    isDark ? [...homeWashKeys(look, true).colors.slice(0, 3), DARK_GROUND] : lightKeys(look),
  );
  const cx = fold * POOL.x;
  const rx = width - cx;
  const reach = (x: number) => (x - cx) / rx;
  const words = reach(fold - DAY_PAGE_FOLD_GUTTER);
  const underWords = firstAsLight(colorAt, UNDER_WORDS);
  const far = firstAsLight(colorAt, FAR_EDGE);
  const steady =
    underWords + ((far - underWords) * (reach(fold + DAY_PAGE_FORM_GUTTER) - words)) / (1 - words);
  // The dark ground takes white words anywhere.
  const turned: Turn[] = isDark
    ? [
        [0, 0],
        [1, 1],
      ]
    : [
        [0, 0],
        [words, Math.min(underWords, far * words)],
        [
          reach(fold + DAY_PAGE_FORM_GUTTER),
          Math.max(steady, firstAsLight(colorAt, POOL_UNDER_FORM)),
        ],
        [1, far],
      ];
  const { colors, locations } = steadyWash(colorAt, turned);
  return { cx, cy: height * POOL.y, rx, ry: height * POOL.down, colors, locations };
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

/** How strong a page dot is for a slide not on screen: seen at a glance on every day's ground. */
export const DAY_PAGE_IDLE_DOT = 0.6;

/** What falls over the lighter half of a light page: each day's colors, deep enough to see there. */
export const DAY_PAGE_FALL: Record<HolidayLook, readonly string[]> = {
  newyear: ["#92650F", "#B44570", "#1C7C5E", "#5644B0"],
  valentine: ["#BB3F6B", "#B5214F", "#AF4C70"],
  stpatrick: ["#227C49", "#13703F", "#427935"],
  spring: ["#AD497D", "#7B5CB6", "#8E6616"],
  summer: ["#A85617", "#91630D"],
  fourth: ["#C5394A", "#1C2A6E", "#3E57C4"],
  labor: ["#357566", "#C5394A", "#3E57C4"],
  fall: ["#AE5423", "#91630D", "#9A3E18"],
  halloween: ["#AC5616", "#6E2A86", "#B0530F"],
  thanksgiving: ["#AA501C", "#91630D", "#873610"],
  winter: ["#22687A", "#134E5E", "#3C7483"],
  holidays: ["#1C7770", "#0E5A57", "#307872"],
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

const inked = (hex: string, alpha: number) =>
  `rgba(${[1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)).join(", ")}, ${alpha})`;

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
  textSecondary: "#0A0B10",
  textMuted: "#0A0B10",
  textSubtle: "#0A0B10",
} as const;

/**
 * A sheet opened over one of these pages: the app's own sheet, with its main
 * button and links as the page has them.
 */
export function dayPageSheetColors(look: HolidayLook | null, isDark: boolean): MobileColors {
  const { brand, buttonPrimaryBg, buttonIdleFg, textInverse } = dayPageFormColors(look, isDark);
  return {
    ...(isDark ? raisedDarkMobileColors : mobileColors),
    brand,
    brandText: brand,
    buttonPrimaryBg,
    buttonIdleFg,
    textInverse,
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
      ...TINTED_INKS,
      brand: deepen(top, 0.27),
      buttonPrimaryBg: look ? top : mobileColors.buttonPrimaryBg,
      buttonIdleFg: look ? "rgba(255, 255, 255, 0.8)" : "rgba(255, 255, 255, 0.94)",
      inputBackgroundOnHalo: "#FFFFFF",
      // The day's own color, one pixel wide: a white field still shows where the page is
      // nearly white (owner, 2026-12-26).
      inputEdgeOnHalo: inked(top, 0.5),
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
    buttonIdleFg: inked(top, 0.8),
    ripplePrimary: darkMobileColors.rippleNeutral,
    inputBackgroundOnHalo: "rgba(255, 255, 255, 0.14)",
    inputEdgeOnHalo: "rgba(255, 255, 255, 0.2)",
    inputBorderFocused: "#FFFFFF",
    inputBorderError: "#FFC2C2",
  };
}
