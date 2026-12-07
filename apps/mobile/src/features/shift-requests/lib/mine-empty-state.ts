export type MineEmptyState = {
  title: string;
  body: string;
};

/**
 * Requests with nothing in it: what will show here, and where the person's
 * shifts are, since a request starts from one. That is the Schedule tab when
 * they can see it, otherwise Home, which lists their own shifts; someone who
 * is on no schedule gets neither. Its button opens Past requests.
 */
export function getMineEmptyState(input: {
  canViewScheduleTab: boolean;
  hasOwnShifts: boolean;
}): MineEmptyState {
  const where = !input.hasOwnShifts ? null : input.canViewScheduleTab ? "in Schedule" : "on Home";

  return {
    title: "Nothing needs you",
    body: where
      ? `Open shifts you can pick up show here. To drop or swap a shift, open it ${where}.`
      : "Open shifts you can pick up show here.",
  };
}
