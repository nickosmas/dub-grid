"use client";

import { useTheme } from "next-themes";
import {
  getAvatarTone,
  getAvatarTypography,
  REQUEST_GLYPH_PATHS,
  resolveAvatarSeed,
} from "@dubgrid/design-tokens";
import type { ShiftRequestMark } from "@dubgrid/domain";
import { getAvatarInitials } from "@/lib/utils";

const MARK_FILL: Record<ShiftRequestMark["tone"], string> = {
  gained: "var(--dg-color-result-gained)",
  changed: "var(--dg-color-result-changed)",
  handed_on: "var(--dg-color-result-handed-on)",
  lost: "var(--dg-color-result-lost)",
  none: "var(--dg-color-result-handed-on)",
};

interface RequestFaceProps {
  person: { id: string; name: string; userId?: string | null; avatarColor?: number | null };
  mark: ShiftRequestMark;
  size: number;
  /** The fill the face sits on, which the badge's ring matches. */
  ground?: string;
}

/** The asker's face with what the request asks for, or did, as a badge on its corner, as in the app. */
export function RequestFace({
  person,
  mark,
  size,
  ground = "var(--dg-color-surface)",
}: RequestFaceProps) {
  const { resolvedTheme } = useTheme();
  const tone = getAvatarTone(
    resolveAvatarSeed(person),
    resolvedTheme === "dark",
    person.avatarColor,
  );
  const badge = Math.round(size / 2);
  return (
    <span
      aria-hidden="true"
      data-request-face={mark.glyph}
      style={{
        ...getAvatarTypography(size),
        position: "relative",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
        width: size,
        height: size,
        borderRadius: "50%",
        background: tone.background,
        color: tone.textColor,
      }}
    >
      {getAvatarInitials(person.name)}
      <svg
        data-request-mark={mark.tone}
        width={badge}
        height={badge}
        viewBox="0 0 24 24"
        style={{
          position: "absolute",
          right: -4,
          bottom: -4,
          borderRadius: "50%",
          boxShadow: `0 0 0 2px ${ground}`,
        }}
      >
        <circle cx="12" cy="12" r="12" fill={MARK_FILL[mark.tone]} />
        <g
          fill="none"
          stroke="var(--dg-color-text-inverse)"
          strokeWidth={2.4}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {REQUEST_GLYPH_PATHS[mark.glyph].map((d) => (
            <path key={d} d={d} />
          ))}
        </g>
      </svg>
    </span>
  );
}
