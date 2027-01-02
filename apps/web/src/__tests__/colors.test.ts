import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { colorDistance } from "@dubgrid/design-tokens";
import { describe, expect, it } from "vitest";

import {
  DEFAULT_PREDEFINED_COLOR,
  PREDEFINED_COLOR_GROUPS,
  PREDEFINED_COLORS,
  getPresetByBg,
  getReadableTextColor,
  normalizePresetBg,
  toPreset,
} from "@/lib/colors";

function luminance(hex: string): number {
  const normalized = hex.toUpperCase();
  const channels = [1, 3, 5].map(
    (start) => Number.parseInt(normalized.slice(start, start + 2), 16) / 255,
  );
  const transform = (value: number) =>
    value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  const [r, g, b] = channels.map(transform);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(left: string, right: string): number {
  const leftLum = luminance(left);
  const rightLum = luminance(right);
  const lighter = Math.max(leftLum, rightLum);
  const darker = Math.min(leftLum, rightLum);
  return (lighter + 0.05) / (darker + 0.05);
}

describe("colors", () => {
  it("keeps slate as the default preset for backward compatibility", () => {
    expect(DEFAULT_PREDEFINED_COLOR.id).toBe("slate");
    expect(DEFAULT_PREDEFINED_COLOR.bg).toBe("#E2E8F0");
  });

  it("returns lighter readable text for dark colors", () => {
    const bg = "#0B0F19";
    const text = getReadableTextColor(bg);

    expect(luminance(text)).toBeGreaterThan(luminance(bg));
    expect(contrastRatio(bg, text)).toBeGreaterThanOrEqual(4.5);
  });

  it("returns darker readable text for light colors", () => {
    const bg = "#BFDBFE";
    const text = getReadableTextColor(bg);

    expect(luminance(text)).toBeLessThan(luminance(bg));
    expect(contrastRatio(bg, text)).toBeGreaterThanOrEqual(4.5);
  });

  it("builds palette presets with the computed readable text color", () => {
    const darkPreset = getPresetByBg("#334155");
    const lightPreset = getPresetByBg("#A7F3D0");

    expect(contrastRatio(darkPreset.bg, darkPreset.text)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(lightPreset.bg, lightPreset.text)).toBeGreaterThanOrEqual(4.5);
  });

  it("preserves valid custom colors outside the preset palette", () => {
    const custom = getPresetByBg("#B4533C");

    expect(custom.id).toBe("custom-b4533c");
    expect(custom.name).toBe("Custom");
    expect(custom.bg).toBe("#B4533C");
    expect(contrastRatio(custom.bg, custom.text)).toBeGreaterThanOrEqual(4.5);
    expect(normalizePresetBg("#2f7d6d")).toBe("#2F7D6D");
  });

  it("offers 18 standard and 12 lighter colors, slate first", () => {
    expect(PREDEFINED_COLOR_GROUPS.map((group) => [group.label, group.colors.length])).toEqual([
      ["Standard", 18],
      ["Lighter", 12],
    ]);
    expect(PREDEFINED_COLORS[0]?.id).toBe("slate");
    expect(new Set(PREDEFINED_COLORS.map((color) => color.name)).size).toBe(30);
  });

  it("keeps every two presets easy to tell apart", () => {
    for (const [index, color] of PREDEFINED_COLORS.entries()) {
      for (const other of PREDEFINED_COLORS.slice(index + 1)) {
        expect(
          colorDistance(color.bg, other.bg),
          `${color.name} and ${other.name}`,
        ).toBeGreaterThan(0.03);
      }
    }
  });

  it("saves a preset as itself and any other color as the closest preset", () => {
    for (const color of PREDEFINED_COLORS) expect(toPreset(color.bg).id).toBe(color.id);
    expect(toPreset("#a5f3fc").name).toBe("Cyan");
    expect(toPreset("#BFDBFE").name).toBe("Blue");
    expect(toPreset(null).name).toBe("Slate");
    expect(toPreset("transparent").name).toBe("Slate");
  });

  it("matches the colors and text migration 220 moved saved colors onto", () => {
    const sql = readFileSync(
      resolve(
        import.meta.dirname,
        "../../../../supabase/migrations/220_move_colors_to_new_presets.sql",
      ),
      "utf8",
    );
    const pairs = [...sql.matchAll(/\('(#[0-9A-F]{6})', '(#[0-9A-F]{6})'\)/g)];
    expect(pairs.map(([, bg, text]) => ({ bg, text }))).toEqual(
      PREDEFINED_COLORS.map(({ bg, text }) => ({ bg, text })),
    );
  });

  it("keeps every predefined preset readable", () => {
    expect(PREDEFINED_COLORS.every((color) => contrastRatio(color.bg, color.text) >= 4.5)).toBe(
      true,
    );
  });
});
