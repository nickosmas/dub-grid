/** The Administrator an Owner named to take over, and where their request stands. */
export interface PlatformSuccession {
  successorId: string;
  /** Set once they ask to become an Owner. */
  requestedAt: string | null;
  /** When they may take over, unless an Owner refuses first. */
  availableAt: string | null;
}

export type SuccessionAction =
  | { action: "name"; userId: string | null }
  | { action: "refuse" }
  | { action: "request" }
  | { action: "withdraw" }
  | { action: "complete" };

/** Mirrors platform_succession_wait() in migration 186, which decides. */
export const SUCCESSION_WAIT_DAYS = 7;

export function successionFrom(
  row: { successor_id: string; requested_at: string | null } | null,
): PlatformSuccession | null {
  if (!row) return null;
  const { requested_at: requestedAt } = row;
  return {
    successorId: row.successor_id,
    requestedAt,
    availableAt: requestedAt
      ? new Date(Date.parse(requestedAt) + SUCCESSION_WAIT_DAYS * 86_400_000).toISOString()
      : null,
  };
}
