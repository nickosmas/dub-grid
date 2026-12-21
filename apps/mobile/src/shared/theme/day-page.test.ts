import type { HolidayLook } from "@dubgrid/domain";
import { describe, expect, it } from "vitest";
import { AMBIENT_FOOT } from "../../features/dashboard/art/hero-ambient";
import {
  DAY_PAGE_BELOW_FORM,
  DAY_PAGE_FALL,
  dayPageFormColors,
  dayPageHeadColors,
  dayPageMark,
  dayPageWash,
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
const groundAt = ({ colors, locations }: HomeWash, at: number): Rgb => {
  const next = Math.max(
    1,
    locations.findIndex((location) => location >= at - 1e-9),
  );
  const [from, to] = [locations[next - 1]!, locations[next]!];
  const mix = to > from ? (at - from) / (to - from) : 1;
  const [a, b] = [parse(colors[next - 1]!).rgb, parse(colors[next]!).rgb];
  return a.map((v, i) => v + (b[i]! - v) * mix);
};
const steps = (from: number, to: number) =>
  Array.from({ length: Math.floor((to - from) / 12) + 1 }, (_, i) => from + i * 12);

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
