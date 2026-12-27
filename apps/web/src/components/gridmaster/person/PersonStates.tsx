"use client";

import { StatusPill } from "@/components/ui/status-pill";
import { MaybeHint } from "@/components/ui/hint";
import type { GridmasterPersonRecord } from "@/features/gridmaster/person-record";
import { formatActor, formatDay, formatMoment } from "./person-format";

/** Every state that changes how someone should be treated; nothing when there is none. */
export function PersonStates({ record }: { record: GridmasterPersonRecord }) {
  const { profile, loginLock, liveImpersonation } = record;
  if (
    !profile?.terminatedAt &&
    !profile?.deactivatedAt &&
    !profile?.scheduledDeletionAt &&
    !profile?.isInternal &&
    !loginLock?.locked &&
    !liveImpersonation
  ) {
    return null;
  }
  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Account state">
      {profile?.isInternal ? <StatusPill tone="neutral">Hidden from clients</StatusPill> : null}
      {profile?.terminatedAt ? (
        <MaybeHint content={profile.terminatedReason ?? undefined}>
          <span>
            <StatusPill tone="danger" dot>
              Terminated {formatDay(profile.terminatedAt)}
            </StatusPill>
          </span>
        </MaybeHint>
      ) : null}
      {profile?.deactivatedAt ? (
        <StatusPill tone="warning" dot>
          Deactivated {formatDay(profile.deactivatedAt)}
        </StatusPill>
      ) : null}
      {profile?.scheduledDeletionAt ? (
        <StatusPill tone="warning" dot>
          Deletion scheduled {formatDay(profile.scheduledDeletionAt)}
        </StatusPill>
      ) : null}
      {loginLock?.locked ? (
        // The sliding window can hold the lock past its reported reset.
        <MaybeHint
          content={
            loginLock.resetsAt
              ? `Too many sign-in attempts. Clears no earlier than ${formatMoment(loginLock.resetsAt)}.`
              : "Too many sign-in attempts."
          }
        >
          <span>
            <StatusPill tone="danger" dot>
              Sign-in locked
            </StatusPill>
          </span>
        </MaybeHint>
      ) : null}
      {liveImpersonation ? (
        <MaybeHint
          content={`By ${formatActor(record, liveImpersonation.gridmasterId)}, until ${formatMoment(liveImpersonation.expiresAt)}`}
        >
          <span>
            <StatusPill tone="info" dot>
              Being impersonated
            </StatusPill>
          </span>
        </MaybeHint>
      ) : null}
    </div>
  );
}
