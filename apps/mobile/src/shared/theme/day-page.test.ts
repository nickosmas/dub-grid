import type { HolidayLook } from "@dubgrid/domain";
import { describe, expect, it } from "vitest";
import { AMBIENT_FOOT } from "../../features/dashboard/art/hero-ambient";
import {
  DAY_PAGE_BELOW_FORM,
  DAY_PAGE_CARD,
  DAY_PAGE_FALL,
  DAY_PAGE_FOLD_GUTTER,
  DAY_PAGE_FORM_GUTTER,
  dayPageCardColors,
  dayPageColorAt,
  dayPageFormColors,
  dayPageHeadColors,
  dayPageMark,
  dayPagePool,
  dayPagePoolAt,
  dayPagePoolCentre,
  dayPageWash,
  drawnIn,
} from "./day-page";
import { HOLIDAY_WASH, type HomeWash } from "./home-wash";

type Rgb = readonly number[];
const LOOKS = [null, ...(Object.keys(HOLIDAY_WASH) as HolidayLook[])];
const CASES = LOOKS.flatMap((look) => [false, true].map((isDark) => ({ look, isDark })));
// A small phone, a tall one, and larger text pushing the form down the page.
const PAGES = [
  { formTop: 256, height: 667 },
  { formTop: 296, height: 874 },
  { formTop: 420, height: 874 },
  { formTop: 296, height: 1366 },
];

const parse = (color: string): { rgb: Rgb; alpha: number } => {
  if (color.startsWith("#")) {
    return { rgb: [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255), alpha: 1 };
  }
  const [r, g, b, a = 1] = color.match(/[\d.]+/g)!.map(Number);
  return { rgb: [r! / 255, g! / 255, b! / 255], alpha: a };
};
const over = (color: string, ground: Rgb, opacity = 1): Rgb => {
  const { rgb, alpha } = parse(color);
  return rgb.map((v, i) => v * alpha * opacity + ground[i]! * (1 - alpha * opacity));
};
const luminance = (c: Rgb) => {
  const [r, g, b] = c.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const ratio = (a: Rgb, b: Rgb) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
};
const groundAt = (wash: HomeWash, at: number): Rgb => parse(dayPageColorAt(wash, at)).rgb;
const steps = (from: number, to: number) =>
  Array.from({ length: Math.floor((to - from) / 12) + 1 }, (_, i) => from + i * 12);

it("finds the page's color between two of its stops", () => {
  const wash: HomeWash = { colors: ["#000000", "#646464", "#ffffff"], locations: [0, 0.5, 1] };
  expect([0, 0.25, 0.5, 1].map((at) => dayPageColorAt(wash, at))).toEqual([
    "#000000",
    "#323232",
    "#646464",
    "#ffffff",
  ]);
});

it("finds where a drawing stands in its room", () => {
  const room = { x: 10, y: 20, width: 200, height: 100 };
  expect(drawnIn(room, '<svg viewBox="0 0 50 50"/>')).toEqual({
    x: 60,
    y: 20,
    width: 100,
    height: 100,
  });
  expect(drawnIn(room, null)).toEqual(room);
});

describe.each(CASES)("a page in $look's colors (dark: $isDark)", ({ look, isDark }) => {
  const grounds = (from: (formTop: number) => number, to: (formTop: number) => number) =>
    PAGES.flatMap(({ formTop, height }) => {
      const page = Math.max(height, formTop + DAY_PAGE_BELOW_FORM);
      const wash = dayPageWash(look, isDark, formTop, page);
      return steps(from(formTop), Math.min(to(formTop), page)).map((y) => ({
        ground: groundAt(wash, y / page),
        where: `${Math.round(y - formTop)} from the form's top on ${formTop}/${height}`,
      }));
    });

  it("goes from its first color to its last without turning back", () => {
    for (const { formTop, height } of PAGES) {
      const { colors, locations } = dayPageWash(look, isDark, formTop, height);
      expect(locations).toHaveLength(colors.length);
      expect([...locations].sort((a, b) => a - b)).toEqual(locations);
      expect([locations[0], locations.at(-1)]).toEqual([0, 1]);
    }
  });

  it("reads the logo, the title and the line under it", () => {
    const head = dayPageHeadColors(isDark);
    const mark = dayPageMark(look);
    for (const { ground, where } of grounds(
      () => 24,
      (top) => top - 24,
    )) {
      for (const ink of [head.textPrimary, head.textMuted, head.brand]) {
        expect(ratio(over(ink, ground), ground), where).toBeGreaterThanOrEqual(4.5);
      }
    }
    for (const { ground, where } of grounds(
      () => 24,
      () => 110,
    )) {
      expect(ratio(over(mark.side, ground), ground), where).toBeGreaterThanOrEqual(3);
    }
  });

  it("shows every field, its words and its messages", () => {
    const form = dayPageFormColors(look, isDark);
    for (const { ground, where } of grounds(
      (top) => top,
      (top) => top + 240,
    )) {
      const field = over(form.inputBackgroundOnHalo, ground);
      expect(ratio(field, ground), where).toBeGreaterThanOrEqual(isDark ? 1.2 : 1.1);
      for (const ink of [
        form.textPrimary,
        form.textSecondary,
        form.textMuted,
        form.dangerText,
        form.warningText,
        form.successText,
      ]) {
        expect(ratio(over(ink, field), field), `${ink} ${where}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("reads its button, its links and the terms", () => {
    const form = dayPageFormColors(look, isDark);
    const button = parse(form.buttonPrimaryBg).rgb;
    expect(ratio(over(form.textInverse, button), button)).toBeGreaterThanOrEqual(4.5);
    // A button sits highest under one field; a link highest under the code's
    // boxes; plain words only under a button or a link.
    for (const [ink, from] of [
      [form.brand, 94],
      [form.textSecondary, 144],
    ] as const) {
      for (const { ground, where } of grounds(
        (top) => top + from,
        (top) => top + 600,
      )) {
        expect(ratio(over(ink, ground), ground), `${ink} ${where}`).toBeGreaterThanOrEqual(4.5);
      }
    }
    for (const { ground, where } of grounds(
      (top) => top + 76,
      (top) => top + 400,
    )) {
      expect(ratio(button, ground), where).toBeGreaterThanOrEqual(1.3);
    }
  });

  it("reads the first run's words, status bar and button on the pool over the middle", () => {
    const [fold, width, height] = [475.5, 951, 669];
    const pool = dayPagePool(look, isDark, fold, width, height, dayPagePoolCentre(width, height));
    const at = (x: number, y: number) => parse(dayPagePoolAt(pool, x, y)).rgb;
    // The logo and Skip at either end of the top row, clear of the side
    // column, and the title and its two lines centered under them.
    const head = dayPageHeadColors(isDark);
    for (const x of steps(88, width - 88)) {
      for (const y of steps(0, 190)) {
        for (const ink of [head.textPrimary, head.textMuted, head.brand]) {
          expect(ratio(over(ink, at(x, y)), at(x, y)), `${ink} ${x},${y}`).toBeGreaterThanOrEqual(
            4.5,
          );
        }
      }
    }
    // The status bar, white in the side column on either side.
    for (const x of [24, width - 24]) {
      expect(ratio([1, 1, 1], at(x, 40)), `${x}`).toBeGreaterThanOrEqual(4.5);
    }
    // The page dots, in the words' white just above the button.
    for (const x of steps(fold - 20, fold + 20)) {
      for (const y of steps(height - 128, height - 118)) {
        expect(
          ratio(parse(head.textPrimary).rgb, at(x, y)),
          `dots ${x},${y}`,
        ).toBeGreaterThanOrEqual(3);
      }
    }
    // Continue, centered at the foot, stands out from the color under it.
    const form = dayPageFormColors(look, isDark);
    const button = parse(form.buttonPrimaryBg).rgb;
    for (const x of steps(fold - 196, fold + 196)) {
      for (const y of steps(height - 76, height - 24)) {
        expect(ratio(button, at(x, y)), `${x},${y}`).toBeGreaterThanOrEqual(1.3);
      }
    }
  });

  it("reads its words on an iPhone Duo's pool and its form on the card beside it", () => {
    const [fold, width, height] = [475.5, 951, 669];
    const pool = dayPagePool(look, isDark, fold, width, height);
    expect([...pool.locations].sort((a, b) => a - b)).toEqual(pool.locations);
    const at = (x: number, y: number) => parse(dayPagePoolAt(pool, x, y)).rgb;
    // No ring where one color gives way to the next.
    pool.colors.slice(1).forEach((color, i) => {
      expect(ratio(parse(color).rgb, parse(pool.colors[i]!).rgb)).toBeLessThan(1.2);
    });
    // The words stand in the upper half of the left half, clear of the fold.
    const head = dayPageHeadColors(isDark);
    for (const x of steps(0, fold - DAY_PAGE_FOLD_GUTTER)) {
      for (const y of steps(0, height / 2)) {
        for (const ink of [head.textPrimary, head.textMuted, head.brand]) {
          expect(ratio(over(ink, at(x, y)), at(x, y)), `${ink} ${x},${y}`).toBeGreaterThanOrEqual(
            4.5,
          );
        }
      }
    }
    // The status bar stands in the side column: white beside the color, and
    // dark on the light page's far side.
    expect(ratio([1, 1, 1], at(24, 40))).toBeGreaterThanOrEqual(4.5);
    expect(ratio(isDark ? [1, 1, 1] : [0, 0, 0], at(width - 24, 40))).toBeGreaterThanOrEqual(4.5);
    const form = dayPageCardColors(look, isDark);
    const card = DAY_PAGE_CARD[isDark ? "dark" : "light"];
    const button = parse(form.buttonPrimaryBg).rgb;
    expect(ratio(over(form.textInverse, button), button)).toBeGreaterThanOrEqual(4.5);
    for (const x of steps(fold + DAY_PAGE_FORM_GUTTER, width)) {
      for (const y of steps(0, height)) {
        const ground = over(card, at(x, y));
        const where = `${x},${y}`;
        expect(
          ratio(over(form.inputBackgroundOnHalo, ground), ground),
          where,
        ).toBeGreaterThanOrEqual(isDark ? 1.2 : 1.1);
        expect(ratio(button, ground), where).toBeGreaterThanOrEqual(1.3);
        for (const ink of [form.textPrimary, form.textSecondary, form.textMuted, form.brand]) {
          expect(ratio(over(ink, ground), ground), `${ink} ${where}`).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  });

  it("shows what falls under the form", () => {
    if (!look || isDark) return;
    for (const { ground, where } of grounds(
      (top) => top + 240,
      () => Infinity,
    )) {
      for (const color of DAY_PAGE_FALL[look]) {
        expect(
          ratio(over(color, ground, AMBIENT_FOOT.pale), ground),
          `${color} ${where}`,
        ).toBeGreaterThanOrEqual(1.3);
      }
    }
  });
});
