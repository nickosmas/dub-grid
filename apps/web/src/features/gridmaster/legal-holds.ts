/** Who a hold is about: one person or one organization. */
export type HoldSubject = { userId: string } | { orgId: string };

/** An open legal case or investigation that keeps someone's records. */
export interface LegalHold {
  id: string;
  userId: string | null;
  orgId: string | null;
  /** The person's or organization's name, null once neither is on record. */
  name: string | null;
  reason: string;
  startedAt: string;
  startedBy: string | null;
  endedAt: string | null;
  endedBy: string | null;
}

export const HOLD_REASON_LIMIT = 500;
