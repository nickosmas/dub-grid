"use client";

import type { ComponentProps } from "react";
import { InlineRoleSelect } from "./InlineRoleSelect";
import { STAFF_ACCOUNT_STATE_LABELS, type StaffAccountState } from "./staff-account-state";

function formatJoinedDate(joinedAt: string): string {
  return new Date(joinedAt).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

/**
 * Someone's access role with when they joined, or where their invitation
 * stands. Someone with no role to show gets the account state in its place.
 */
export function AccessRoleCell({
  accountState,
  joinedAt,
  stateLabel = STAFF_ACCOUNT_STATE_LABELS[accountState],
  ...role
}: {
  accountState: StaffAccountState;
  joinedAt?: string | null;
  /** Where the list knows more than the four states, such as an expired invitation. */
  stateLabel?: string;
} & ComponentProps<typeof InlineRoleSelect>) {
  const joinedOn = accountState === "linked" && joinedAt ? formatJoinedDate(joinedAt) : null;
  const note = joinedOn ? `Joined ${joinedOn}` : stateLabel;

  return (
    <div className="min-w-0">
      {role.orgRole ? <InlineRoleSelect {...role} /> : null}
      <p
        className={`dg-tabular-nums text-[length:var(--dg-fs-caption)] whitespace-nowrap text-[var(--dg-color-text-muted)] ${
          role.orgRole ? "mt-1" : ""
        }`}
      >
        {note}
      </p>
    </div>
  );
}
