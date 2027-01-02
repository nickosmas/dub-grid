"use client";

import { useId, type CSSProperties } from "react";
import { useTheme } from "next-themes";
import { MaybeHint } from "@/components/ui/hint";
import { PREDEFINED_COLOR_GROUPS, getPresetByBg, toDarkPillColors } from "@/lib/colors";

/** Something already drawn in a color, such as Day Shift. */
export interface ColorUse {
  bg: string;
  name: string;
  /** Its short code; left out when the schedule shows names. */
  code?: string | null;
}

// Longer codes don't fit a swatch, so they show as a dot and are named in the hint.
const LONGEST_CODE = 5;

/** What a swatch shows for the things in its color: a code, "D +1" for more, or a dot. */
export function swatchMark(uses: ColorUse[]): string | null {
  if (uses.length === 0) return null;
  const codes = [...new Set(uses.map((use) => use.code?.trim().toUpperCase() || ""))];
  const [first] = codes;
  if (!first || first.length > LONGEST_CODE) return "•";
  if (codes.length === 1) return first;
  return first.length > 2 ? "•" : `${first} +${codes.length - 1}`;
}

/** The preset colors in their two groups, each marked with what already uses it. */
export function PresetSwatches({
  label,
  value,
  uses = [],
  onChange,
}: {
  label: string;
  value: string;
  uses?: ColorUse[];
  onChange: (bg: string) => void;
}) {
  const name = useId();
  const { resolvedTheme } = useTheme();
  const active = getPresetByBg(value).bg;
  return (
    <div role="radiogroup" aria-label={label} className="dg-preset-swatches">
      {PREDEFINED_COLOR_GROUPS.map((group) => (
        <div key={group.id} className="dg-preset-swatch-group">
          <span className="dg-preset-swatch-heading">{group.label}</span>
          <div className="dg-preset-swatch-grid">
            {group.colors.map((color) => {
              const shown = resolvedTheme === "dark" ? toDarkPillColors(color.bg) : color;
              const users = uses.filter((use) => getPresetByBg(use.bg).bg === color.bg);
              const names = [...new Set(users.map((use) => use.name))].join(", ");
              return (
                <MaybeHint key={color.id} content={names ? `${color.name}: ${names}` : color.name}>
                  <label
                    className="dg-preset-swatch"
                    style={{ "--dg-swatch": shown.bg, color: shown.text } as CSSProperties}
                  >
                    <input
                      type="radio"
                      name={name}
                      value={color.bg}
                      aria-label={names ? `${color.name}, used by ${names}` : color.name}
                      checked={color.bg === active}
                      onChange={() => onChange(color.bg)}
                    />
                    <span aria-hidden="true">{swatchMark(users)}</span>
                  </label>
                </MaybeHint>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
