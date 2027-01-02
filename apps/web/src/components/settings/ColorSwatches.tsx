"use client";

import { useId, type CSSProperties } from "react";

export interface Swatch {
  name: string;
  /** The color that is saved. */
  value: string;
  /** How it looks in this theme, when that differs. */
  shown?: string;
}

/** Colors to choose from, all in view: one row per group, each group named when it has a name. */
export function ColorSwatches({
  label,
  groups,
  value,
  onChange,
  size = "sm",
}: {
  label: string;
  groups: { label?: string; swatches: Swatch[] }[];
  value: string;
  onChange: (value: string) => void;
  size?: "sm" | "md";
}) {
  const name = useId();
  return (
    <div role="radiogroup" aria-label={label} className="dg-color-swatches" data-size={size}>
      {groups.map((group, index) => (
        <div key={group.label ?? index} className="dg-color-swatch-row">
          {group.label ? <span className="dg-color-swatch-group">{group.label}</span> : null}
          {group.swatches.map((swatch) => (
            <label key={swatch.value} className="dg-color-swatch">
              <input
                type="radio"
                name={name}
                value={swatch.value}
                aria-label={swatch.name}
                checked={swatch.value.toLowerCase() === value.toLowerCase()}
                onChange={() => onChange(swatch.value)}
                style={{ "--dg-swatch": swatch.shown ?? swatch.value } as CSSProperties}
              />
            </label>
          ))}
        </div>
      ))}
    </div>
  );
}
