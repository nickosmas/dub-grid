const SAME_SAVE_MS = 5000;

/**
 * Whether someone changed this day after it was added. A publish stamps the
 * days it puts out with its own time, and that isn't a change to them.
 */
export function wasChangedAfterAdded(
  entry: { createdAt?: string | null; updatedAt?: string | null },
  publishes: ReadonlyArray<{ publishedAt?: string | null }>,
): boolean {
  if (!entry.updatedAt) return false;
  const updated = Date.parse(entry.updatedAt);
  const created = entry.createdAt ? Date.parse(entry.createdAt) : 0;
  if (Math.abs(updated - created) <= SAME_SAVE_MS) return false;
  return !publishes.some(({ publishedAt }) => !!publishedAt && Date.parse(publishedAt) === updated);
}
