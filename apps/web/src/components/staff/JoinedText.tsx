import { STAFF_ACCOUNT_STATE_LABELS, type StaffAccountState } from "./staff-account-state";

function formatJoinedDate(joinedAt: string): string {
  return new Date(joinedAt).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

/** The Joined column: the date someone joined, or where their invitation stands. */
export function JoinedText({
  accountState,
  joinedAt,
  stateLabel = STAFF_ACCOUNT_STATE_LABELS[accountState],
}: {
  accountState: StaffAccountState;
  joinedAt?: string | null;
  /** Where the list knows more than the four states, such as an expired invitation. */
  stateLabel?: string;
}) {
  const joinedOn = accountState === "linked" && joinedAt ? formatJoinedDate(joinedAt) : null;
  return (
    <span
      className={`dg-tabular-nums text-[length:var(--dg-fs-label)] whitespace-nowrap ${
        joinedOn ? "text-[var(--dg-color-text-primary)]" : "text-[var(--dg-color-text-muted)]"
      }`}
    >
      {joinedOn ?? stateLabel}
    </span>
  );
}
