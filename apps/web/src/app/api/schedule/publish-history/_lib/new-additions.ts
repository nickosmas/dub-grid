import type { SupabaseClient } from "@supabase/supabase-js";
import { orgDb } from "@/lib/db/org-db";
import { toNotePublishChanges, toPublishChanges } from "@/lib/db/publish-history";

const MAX_PRIOR_PERIODS = 200;

interface PublishedPeriod {
  startDate: string;
  endDate: string;
  publishedAt: string;
}

export interface PublishHistoryEntryDates {
  startDate: string;
  endDate: string;
  publishedAt: string;
  changes: ReturnType<typeof toPublishChanges>;
  noteChanges: ReturnType<typeof toNotePublishChanges>;
}

function coversDate(period: PublishedPeriod, date: string): boolean {
  return period.startDate <= date && period.endDate >= date;
}

/**
 * A `new` change is an addition only when an earlier publication already
 * covered its date; otherwise it is part of that period's first publication,
 * which the grid treats as the baseline rather than ringing every cell.
 *
 * The baseline has to come from the whole ledger, not from the rows this
 * request happened to return: the `since` form only returns publications
 * after the caller's last visit, so a week first published before that visit
 * had no older row in the result and every later addition to it read as
 * baseline, which the grid then refused to highlight. `priorPeriods` carries
 * the publications older than the result for the dates in question.
 */
export function addNewAdditionFlags<TEntry extends PublishHistoryEntryDates>(
  entries: TEntry[],
  priorPeriods: PublishedPeriod[],
) {
  const isAddition = (entry: PublishHistoryEntryDates, kind: string, date: string) =>
    kind === "new" &&
    (entries.some((other) => other.publishedAt < entry.publishedAt && coversDate(other, date)) ||
      priorPeriods.some(
        (period) => period.publishedAt < entry.publishedAt && coversDate(period, date),
      ));

  return entries.map((entry) => ({
    ...entry,
    changes: entry.changes.map((change) => ({
      ...change,
      isNewAddition: isAddition(entry, change.kind, change.date),
    })),
    // Notes take the same baseline rule as cells: a period's first publication
    // is not a set of additions, so its notes must not be marked either while
    // every shift beside them stays clean.
    noteChanges: entry.noteChanges.map((change) => ({
      ...change,
      isNewAddition: isAddition(entry, change.kind, change.date),
    })),
  }));
}

/** Dates of `new` changes that no older row in the result already covers. */
function unresolvedNewChangeDates(entries: PublishHistoryEntryDates[]): string[] {
  const dates = new Set<string>();
  for (const entry of entries) {
    const candidates = [...entry.changes, ...entry.noteChanges];
    for (const change of candidates) {
      if (change.kind !== "new") continue;
      const covered = entries.some(
        (other) => other.publishedAt < entry.publishedAt && coversDate(other, change.date),
      );
      if (!covered) dates.add(change.date);
    }
  }
  return [...dates].sort();
}

async function fetchPriorPublishedPeriods(
  serviceClient: SupabaseClient,
  orgId: string,
  entries: PublishHistoryEntryDates[],
): Promise<PublishedPeriod[]> {
  const dates = unresolvedNewChangeDates(entries);
  if (dates.length === 0) return [];
  const newestPublishedAt = entries.reduce(
    (latest, entry) => (entry.publishedAt > latest ? entry.publishedAt : latest),
    entries[0]!.publishedAt,
  );
  const { data, error } = await orgDb(serviceClient, orgId)
    .query("publish_history", (rows) => rows.select("start_date, end_date, published_at"))
    .lte("start_date", dates[dates.length - 1]!)
    .gte("end_date", dates[0]!)
    .lt("published_at", newestPublishedAt)
    .order("published_at", { ascending: false })
    .limit(MAX_PRIOR_PERIODS);
  if (error) throw error;
  return (data ?? []).map((row) => ({
    startDate: row.start_date as string,
    endDate: row.end_date as string,
    publishedAt: row.published_at as string,
  }));
}

/**
 * Marks each `new` change as an addition or as part of its period's first
 * publication. Every route that hands publishes to the grid runs this, so a
 * first publication never reads New, whichever list it came from.
 */
export async function withNewAdditionFlags<TEntry extends PublishHistoryEntryDates>(
  serviceClient: SupabaseClient,
  orgId: string,
  entries: TEntry[],
) {
  return addNewAdditionFlags(
    entries,
    await fetchPriorPublishedPeriods(serviceClient, orgId, entries),
  );
}
