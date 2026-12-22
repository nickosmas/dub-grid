/** Semibold initials at 40% of the avatar, with a legible floor for tiny lock markers. */
export function getAvatarTypography(diameter: number) {
  return {
    fontSize: Math.max(9, Math.round(diameter * 0.4)),
    fontWeight: 600 as const,
    lineHeight: 1,
  };
}
