"use client";

import { useTheme } from "next-themes";
import { getAvatarTone, getAvatarTypography, resolveAvatarSeed } from "@dubgrid/design-tokens";
import { getInitials } from "@/lib/utils";

/** Who an avatar is for: their stored color, or the seed for one, so a person reads the same color everywhere. */
export interface AvatarPerson {
  id: string;
  userId?: string | null;
  avatarColor?: number | null;
  /** Their name for the initials, where the row beside the face reads "You". */
  fullName?: string;
}

interface PersonAvatarProps {
  person: AvatarPerson;
  name: string;
  size?: number;
}

/** A person's initials on their own tint, as slide-over headers show them. */
export function PersonAvatar({ person, name, size = 44 }: PersonAvatarProps) {
  const { resolvedTheme } = useTheme();
  const tone = getAvatarTone(
    resolveAvatarSeed(person),
    resolvedTheme === "dark",
    person.avatarColor,
  );
  return (
    <span
      aria-hidden="true"
      style={{
        ...getAvatarTypography(size),
        width: size,
        height: size,
        borderRadius: "50%",
        background: tone.background,
        color: tone.textColor,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
      }}
    >
      {getInitials(person.fullName || name)}
    </span>
  );
}
