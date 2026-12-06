export type MineEmptyState = {
  title: string;
  body: string;
  action: { label: string; href: "/(tabs)/team" | "/(tabs)/home" } | null;
};

/**
 * Requests with nothing in it: what will show here, and where the person's
 * shifts are, since a request starts from one. That is the Schedule tab when
 * they can see it, otherwise Home, which lists their own shifts; someone who
 * is on no schedule gets neither. Past requests sit in their row below.
 */
export function getMineEmptyState(input: {
  canViewScheduleTab: boolean;
  hasOwnShifts: boolean;
}): MineEmptyState {
  const place = !input.hasOwnShifts
    ? null
    : input.canViewScheduleTab
      ? { where: "in Schedule", label: "Go to Schedule", href: "/(tabs)/team" as const }
      : { where: "on Home", label: "Go to Home", href: "/(tabs)/home" as const };

  return {
    title: "Nothing needs you",
    body: place
      ? `Open shifts you can pick up show here. To drop or swap a shift, open it ${place.where}.`
      : "Open shifts you can pick up show here.",
    action: place ? { label: place.label, href: place.href } : null,
  };
}
