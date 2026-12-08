import type { ComponentType } from "react";
import { CalendarCheck, UserRoundPlus, type LucideProps } from "lucide-react";
import {
  REQUEST_GLYPH_BARE_VIEWBOX,
  REQUEST_GLYPH_PATHS,
  requestTypeGlyph,
} from "@dubgrid/design-tokens";
import type { ActivityIconKind, ActivityIconVariant } from "@/lib/dashboard-stats";

// Requests use the symbols their result banners use on the shift.
function requestGlyph(type: "pickup" | "swap" | "calloff"): ComponentType<LucideProps> {
  const paths = REQUEST_GLYPH_PATHS[requestTypeGlyph(type)];
  return function RequestGlyph({ size }: LucideProps) {
    return (
      <svg
        width={size}
        height={size}
        viewBox={REQUEST_GLYPH_BARE_VIEWBOX}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.25}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {paths.map((d) => (
          <path key={d} d={d} />
        ))}
      </svg>
    );
  };
}

const GLYPHS: Record<ActivityIconKind, ComponentType<LucideProps>> = {
  publish: CalendarCheck,
  pickup: requestGlyph("pickup"),
  swap: requestGlyph("swap"),
  calloff: requestGlyph("calloff"),
  user_signup: UserRoundPlus,
};

const TONES: Record<ActivityIconVariant, { bg: string; border: string; color: string }> = {
  success: {
    bg: "var(--dg-color-success-bg)",
    border: "var(--dg-color-success-border)",
    color: "var(--dg-color-success-text)",
  },
  warning: {
    bg: "var(--dg-color-warning-bg)",
    border: "var(--dg-color-warning-border)",
    color: "var(--dg-color-warning-text)",
  },
  danger: {
    bg: "var(--dg-color-danger-bg)",
    border: "var(--dg-color-danger-border)",
    color: "var(--dg-color-danger-text)",
  },
  neutral: {
    bg: "var(--dg-color-surface)",
    border: "var(--dg-color-border-subtle)",
    color: "var(--dg-color-text-primary)",
  },
};

// The same tile as the mobile app's list icons: a bordered 32px rounded
// square (a full circle would read as an avatar) framing one outline glyph.
export function ActivityIcon({
  kind,
  variant,
}: {
  kind: ActivityIconKind;
  variant: ActivityIconVariant;
}) {
  const Glyph = GLYPHS[kind];
  const tone = TONES[variant];
  return (
    <div
      aria-hidden
      style={{
        width: 32,
        height: 32,
        borderRadius: 10,
        border: `1px solid ${tone.border}`,
        background: tone.bg,
        color: tone.color,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
      }}
    >
      <Glyph size={16} strokeWidth={1.75} />
    </div>
  );
}
