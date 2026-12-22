import { REQUEST_GLYPH_PATHS, type RequestGlyph } from "@dubgrid/design-tokens";
import { shiftRequestResultTone, type ShiftRequestResultKind } from "@dubgrid/domain";

const GLYPHS: Record<ShiftRequestResultKind, RequestGlyph> = {
  open_shift: "arrow_in",
  taken: "arrow_in",
  swapped: "arrows",
  given: "arrow_out",
  called_off: "arrow_down",
};

/** The fill and tint of a result, by whether its person gained, changed, handed on or lost the shift. */
export function requestResultColors(kind: ShiftRequestResultKind): { fill: string; tint: string } {
  const tone = shiftRequestResultTone(kind).replace("_", "-");
  return { fill: `var(--dg-color-result-${tone})`, tint: `var(--dg-color-result-${tone}-bg)` };
}

/** A white symbol in a colored circle saying what a request did to a shift. */
export function RequestResultIcon({
  kind,
  size = 16,
}: {
  kind: ShiftRequestResultKind;
  size?: number;
}) {
  return (
    <svg
      aria-hidden="true"
      data-request-result-icon={kind}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      style={{ flexShrink: 0 }}
    >
      <circle cx="12" cy="12" r="11" fill={requestResultColors(kind).fill} />
      <g
        fill="none"
        stroke="var(--dg-color-text-inverse)"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {REQUEST_GLYPH_PATHS[GLYPHS[kind]].map((d) => (
          <path key={d} d={d} />
        ))}
      </g>
    </svg>
  );
}
