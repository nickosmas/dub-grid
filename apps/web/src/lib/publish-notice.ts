import { getIsoDateInTimeZone, parseLocalDateKey } from "@dubgrid/schedule-core";
import { mergeCellPublishChanges } from "@/lib/shift-change-web";
import type { PublishChange, PublishHistoryEntry } from "@/types";

type NoticeEntry = Pick<PublishHistoryEntry, "publishedAt" | "changes">;

/** The days named before the rest are counted ("and 2 more days"). */
const NAMED_DAY_LIMIT = 3;

/** "Tue, Nov 3" for a `YYYY-MM-DD` key. */
export function formatDayLabel(dateKey: string): string {
  return parseLocalDateKey(dateKey).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

/**
 * The days, sorted, on which the viewer's own shifts changed across these
 * publishes. Each day is folded oldest to newest the way the grid folds it, so
 * a shift changed and changed back is no change, and a period's first
 * publication is the baseline rather than a change. Reads only whose cell and
 * which day, which the server sends even when change details are hidden.
 */
export function ownChangedDays(
  entries: readonly NoticeEntry[],
  empId: string | null,
  /** A day before this one is history, not news (item 62): it isn't counted. */
  fromDate?: string,
): string[] {
  if (!empId) return [];
  const byDay = new Map<string, PublishChange[]>();
  const oldestFirst = [...entries].sort((left, right) =>
    left.publishedAt.localeCompare(right.publishedAt),
  );
  for (const entry of oldestFirst) {
    for (const change of entry.changes) {
      if (change.empId !== empId) continue;
      if (fromDate && change.date < fromDate) continue;
      byDay.set(change.date, [...(byDay.get(change.date) ?? []), change]);
    }
  }
  const days: string[] = [];
  for (const [day, changes] of byDay) {
    const merged = mergeCellPublishChanges(changes);
    if (!merged) continue;
    if (merged.kind === "new" && merged.isNewAddition === false) continue;
    days.push(day);
  }
  return days.sort();
}

/**
 * The same publishes holding only the viewer's own cell and note changes, for
 * a viewer who doesn't edit or publish: Show changes marks their row alone.
 */
export function onlyOwnPublishChanges<
  TEntry extends Pick<PublishHistoryEntry, "changes" | "noteChanges">,
>(entries: readonly TEntry[], empId: string | null): TEntry[] {
  return entries.map((entry) => ({
    ...entry,
    changes: empId ? entry.changes.filter((change) => change.empId === empId) : [],
    ...(entry.noteChanges
      ? {
          noteChanges: empId ? entry.noteChanges.filter((change) => change.empId === empId) : [],
        }
      : {}),
  }));
}

function joinWithAnd(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/** "Your shifts changed on Tue, Nov 3 and Thu, Nov 5", or null with no days. */
export function describeOwnChangedDays(days: readonly string[]): string | null {
  if (days.length === 0) return null;
  const named = days.slice(0, NAMED_DAY_LIMIT).map(formatDayLabel);
  const rest = days.length - named.length;
  const list =
    rest > 0
      ? `${named.join(", ")} and ${rest} more day${rest === 1 ? "" : "s"}`
      : joinWithAnd(named);
  return `Your shifts changed on ${list}`;
}

export interface PublishPeriodGroup {
  key: string;
  startDate: string;
  endDate: string;
  /** Every change for an editor; the viewer's own changed days for anyone else. */
  changeCount: number;
}

/**
 * Publishes outside the period on screen. An editor or publisher gets one
 * group per published period, counting everyone's changes. Anyone else gets
 * the days their own shifts changed from `fromDate` on, grouped into the
 * periods of the view they're in (`periodOf`); a period with none is left out.
 */
export function groupPublishesByPeriod<
  TEntry extends NoticeEntry & Pick<PublishHistoryEntry, "startDate" | "endDate" | "changeCount">,
>(
  entries: readonly TEntry[],
  viewer: {
    seesOrgChanges: boolean;
    empId: string | null;
    fromDate?: string;
    periodOf?: (dateKey: string) => { startDate: string; endDate: string };
  },
): PublishPeriodGroup[] {
  if (!viewer.seesOrgChanges && viewer.periodOf) {
    const byViewPeriod = new Map<string, PublishPeriodGroup>();
    for (const day of ownChangedDays(entries, viewer.empId, viewer.fromDate)) {
      const { startDate, endDate } = viewer.periodOf(day);
      const key = `${startDate}_${endDate}`;
      const group = byViewPeriod.get(key) ?? { key, startDate, endDate, changeCount: 0 };
      group.changeCount += 1;
      byViewPeriod.set(key, group);
    }
    return [...byViewPeriod.values()].sort((left, right) =>
      left.startDate.localeCompare(right.startDate),
    );
  }
  const byPeriod = new Map<string, TEntry[]>();
  for (const entry of entries) {
    const key = `${entry.startDate}_${entry.endDate}`;
    byPeriod.set(key, [...(byPeriod.get(key) ?? []), entry]);
  }
  const groups: PublishPeriodGroup[] = [];
  for (const [key, periodEntries] of byPeriod) {
    const changeCount = viewer.seesOrgChanges
      ? periodEntries.reduce((sum, entry) => sum + entry.changeCount, 0)
      : ownChangedDays(periodEntries, viewer.empId, viewer.fromDate).length;
    if (!viewer.seesOrgChanges && changeCount === 0) continue;
    const { startDate, endDate } = periodEntries[0]!;
    groups.push({ key, startDate, endDate, changeCount });
  }
  return groups.sort((left, right) => left.startDate.localeCompare(right.startDate));
}

/** The other-periods bar's summary, "3 changes in 2 other weeks" or "Your shifts changed in 1 other week". */
export function describeOtherPeriodPublishes(
  groups: readonly PublishPeriodGroup[],
  noun: string,
  seesOrgChanges: boolean,
): string {
  const periods = `${groups.length} other ${noun}${groups.length === 1 ? "" : "s"}`;
  if (!seesOrgChanges) return `Your shifts changed in ${periods}`;
  const total = groups.reduce((sum, group) => sum + group.changeCount, 0);
  return `${total} change${total === 1 ? "" : "s"} in ${periods}`;
}

/**
 * Whether Highlight changes rings this part of a period's first publication:
 * a shift or absence on a day that hadn't passed when it was published
 * (owner, 2026-12-14; absences too, 2026-12-15).
 */
export function ringsFirstPublication(
  change: Pick<PublishChange, "date" | "to" | "toState" | "toAbsenceTypeId">,
  publishedAt: string,
  timeZone?: string | null,
): boolean {
  return (
    ((change.to ?? []).length > 0 ||
      change.toAbsenceTypeId != null ||
      change.toState?.kind === "worked" ||
      change.toState?.kind === "absence") &&
    change.date >= getIsoDateInTimeZone(new Date(publishedAt), timeZone)
  );
}

/**
 * Whether Highlight changes would mark anything for this publish, so Show on
 * grid turns it on only when the grid has something to show.
 */
export function publishMarksAnything(
  entry: Pick<PublishHistoryEntry, "changes" | "noteChanges" | "publishedAt">,
  timeZone?: string | null,
): boolean {
  const baseline = (change: { kind: string; isNewAddition?: boolean }) =>
    change.kind === "new" && change.isNewAddition === false;
  return (
    entry.changes.some(
      (change) => !baseline(change) || ringsFirstPublication(change, entry.publishedAt, timeZone),
    ) || (entry.noteChanges ?? []).some((change) => !baseline(change))
  );
}
