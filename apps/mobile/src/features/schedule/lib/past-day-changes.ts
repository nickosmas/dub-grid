import type { MobileBootstrapResponse } from "@dubgrid/contracts";

/**
 * Whether a viewer still sees a past day's edits and removals. Staff don't:
 * those days are done. Admins and Super Admins do, since they answer for what
 * was published (owner, 2026-12-01).
 */
export function showsPastDayChanges(
  role: MobileBootstrapResponse["effectiveRole"] | null | undefined,
): boolean {
  return role === "admin" || role === "super_admin";
}

/**
 * A day's change as its tag shows it. From today on, every change. On a day
 * that has passed, "new" means nothing to anyone, and the rest only to those
 * who see past changes.
 */
export function visibleDayChange<T extends { kind: string }>(
  change: T | null | undefined,
  day: { date: string; today: string; showPastChanges: boolean },
): T | null {
  if (!change) return null;
  if (day.date >= day.today) return change;
  return day.showPastChanges && change.kind !== "new" ? change : null;
}
