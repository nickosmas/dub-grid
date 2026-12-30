import type { StatusIconTone } from "@dubgrid/design-tokens";

/** A shape drawn solid: `fill` paths filled, `cut` lines cut out as holes. */
type SolidGlyph = { fill: string[]; cut: string[] };

const CIRCLE = "M12 2a10 10 0 1 0 0 20a10 10 0 1 0 0-20z";

const TONE_GLYPHS: Record<StatusIconTone, SolidGlyph> = {
  success: { fill: [CIRCLE], cut: ["m8.5 12 2.5 2.5 4.5-5"] },
  warning: {
    fill: ["m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"],
    cut: ["M12 9.5v3.5", "M12 17h.01"],
  },
  info: { fill: [CIRCLE], cut: ["M12 16v-4", "M12 8h.01"] },
  danger: {
    fill: [
      "M15.312 2a2 2 0 0 1 1.414.586l4.688 4.688A2 2 0 0 1 22 8.688v6.624a2 2 0 0 1-.586 1.414l-4.688 4.688a2 2 0 0 1-1.414.586H8.688a2 2 0 0 1-1.414-.586l-4.688-4.688A2 2 0 0 1 2 15.312V8.688a2 2 0 0 1 .586-1.414l4.688-4.688A2 2 0 0 1 8.688 2z",
    ],
    cut: ["M12 7.5v5", "M12 16.5h.01"],
  },
};

/**
 * A tone drawn solid, its mark cut out as a real hole, so it shows whatever is
 * behind the icon. Set `color` through `className`. Banners, toasts and status
 * cards draw `NaturalIcon` instead.
 */
export function StatusIcon({
  tone,
  size,
  className,
}: {
  tone: StatusIconTone;
  size: number;
  className?: string;
}) {
  const glyph = TONE_GLYPHS[tone];
  // A mask holds no color, so icons of one tone can share it.
  const id = `dg-solid-${tone}`;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={`overflow-visible ${className ?? ""}`}
    >
      <mask
        id={id}
        maskUnits="userSpaceOnUse"
        x="-2"
        y="-2"
        width="28"
        height="28"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {glyph.fill.map((d) => (
          <path
            key={d}
            d={d}
            fill="white"
            stroke="white"
            strokeWidth={2}
            strokeLinejoin="miter"
            strokeMiterlimit={2.5}
          />
        ))}
        {glyph.cut.map((d) => (
          <path key={d} d={d} fill="none" stroke="black" strokeWidth={2} />
        ))}
      </mask>
      <rect x="-2" y="-2" width="28" height="28" fill="currentColor" mask={`url(#${id})`} />
    </svg>
  );
}
