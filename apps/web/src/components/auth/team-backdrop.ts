export const TEAM_BACKDROPS = ["schedule", "network", "instruments", "panels"] as const;
export type TeamBackdrop = (typeof TEAM_BACKDROPS)[number];

/** Holds the background shown last, so the next one is always different. */
export const TEAM_BACKDROP_COOKIE = "dg-sign-in-background";

export function nextTeamBackdrop(
  last: string | undefined,
  random: () => number = Math.random,
): TeamBackdrop {
  const others = TEAM_BACKDROPS.filter((kind) => kind !== last);
  return others[Math.floor(random() * others.length)];
}
