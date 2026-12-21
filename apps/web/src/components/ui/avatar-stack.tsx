"use client";

import { useTheme } from "next-themes";
import {
  formatAvatarStackOverflow,
  getAvatarStackCountFontSize,
  getAvatarStackGeometry,
  getAvatarTone,
  getAvatarTypography,
  resolveAvatarSeed,
  splitAvatarStack,
} from "@dubgrid/design-tokens";
import { getAvatarInitials } from "@/lib/utils";

export interface AvatarStackPerson {
  /** Their employee id, or the seed for their color where there is none. */
  id: string;
  userId?: string | null;
  name: string;
  avatarColor?: number | null;
}

interface AvatarStackProps {
  people: readonly AvatarStackPerson[];
  /** How many in all, when `people` holds only the first few. */
  total?: number;
  size: number;
  /** The fill the stack sits on, which its rings match. A chip brings its own. */
  ground?: string;
  /** Standing alone: its own chip, led by a green dot for who's online. */
  chip?: "online";
  /** Names the stack for assistive tech; without it the stack is hidden from it. */
  label?: string;
}

const CHIP_GROUND = "var(--dg-color-surface)";

/**
 * The one way the web draws several people's faces (owner, 2026-12-20): each
 * face tucks over the last behind a ring of the ground, three at most, then
 * the rest counted in a last face of their own.
 */
export function AvatarStack({
  people,
  total,
  size,
  ground = "var(--dg-color-surface)",
  chip,
  label,
}: AvatarStackProps) {
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === "dark";
  const geometry = getAvatarStackGeometry(size);
  const { faces, overflow } = splitAvatarStack(people, total);
  const ring = chip ? CHIP_GROUND : ground;

  return (
    <span
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      data-slot="avatar-stack"
      style={{
        alignItems: "center",
        display: "inline-flex",
        flexShrink: 0,
        ...(chip
          ? {
              background: CHIP_GROUND,
              border: "1px solid var(--dg-color-border-subtle)",
              borderRadius: geometry.chip.radius,
              boxShadow: "var(--dg-shadow-sidebar-toggle)",
              padding: `${geometry.chip.paddingVertical}px ${geometry.chip.paddingEnd}px ${geometry.chip.paddingVertical}px ${geometry.chip.paddingStart}px`,
            }
          : null),
      }}
    >
      {chip === "online" ? (
        <span
          style={{
            background: "var(--dg-color-success)",
            borderRadius: "50%",
            flexShrink: 0,
            height: 8,
            marginRight: geometry.countGap,
            width: 8,
          }}
        />
      ) : null}
      {faces.map((person, index) => {
        const tone = getAvatarTone(resolveAvatarSeed(person), isDark, person.avatarColor);
        return (
          <span
            key={person.id}
            style={{
              ...getAvatarTypography(size),
              alignItems: "center",
              background: tone.background,
              borderRadius: "50%",
              boxShadow: `0 0 0 ${geometry.ring}px ${ring}`,
              boxSizing: "border-box",
              color: tone.textColor,
              display: "flex",
              flexShrink: 0,
              height: size,
              justifyContent: "center",
              marginLeft: index === 0 ? 0 : -geometry.overlap,
              position: "relative",
              width: size,
              zIndex: index + 1,
            }}
          >
            {getAvatarInitials(person.name)}
          </span>
        );
      })}
      {overflow > 0 ? (
        <span
          className="dg-tabular-nums"
          style={{
            alignItems: "center",
            // Mixed into the ground rather than see-through, so the face it covers never shows.
            background: `color-mix(in srgb, var(--dg-color-text-primary) 12%, ${ring})`,
            borderRadius: "50%",
            boxShadow: `0 0 0 ${geometry.ring}px ${ring}`,
            color: "var(--dg-color-text-primary)",
            display: "flex",
            flexShrink: 0,
            fontSize: getAvatarStackCountFontSize(size, overflow),
            fontWeight: 600,
            height: size,
            justifyContent: "center",
            letterSpacing: "-0.02em",
            lineHeight: 1,
            marginLeft: -geometry.overlap,
            position: "relative",
            whiteSpace: "nowrap",
            width: size,
            zIndex: faces.length + 1,
          }}
        >
          {formatAvatarStackOverflow(overflow)}
        </span>
      ) : null}
    </span>
  );
}
