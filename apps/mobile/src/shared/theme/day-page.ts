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

/** Clear of the fold on the colored half, so no word reaches where it starts to turn pale. */
export const DAY_PAGE_FOLD_GUTTER = 72;
/** Where the form may start past the fold, once the light colors are pale. */
export const DAY_PAGE_FORM_GUTTER = 32;

/**
 * The same page opened out on an iPhone Duo, its words on the half left of
 * `fold` and its form on the half right of it: the light colors turn pale
 * across the fold instead of down the page. The dark ones read a form anywhere,
 * so they run down it as ever.
 */
export function dayPageWashAcross(
  look: HolidayLook | null,
  isDark: boolean,
  fold: number,
  width: number,
): HomeWash & { across: boolean } {
  if (isDark) return { ...dayPageWash(look, true, 0, 1), across: false };
  const { colors } = dayPageWash(look, false, 0, DAY_PAGE_BELOW_FORM);
  const [top, , middle, third, fourth] = colors;
  return {
    colors: [top!, top!, middle!, third!, fourth!, fourth!],
    locations: [0, fold - 110, fold - 60, fold + 20, fold + 110, width].map((x) => x / width),
    across: true,
  };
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
