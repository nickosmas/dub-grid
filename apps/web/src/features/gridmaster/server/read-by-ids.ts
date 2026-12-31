import { chunkIds } from "@/features/notifications/server/contact-eligibility";
import { fetchAllRows, type PagedQueryResult } from "@/lib/db/shared";

/** Every row for these ids. One request holds only so many ids and returns at most 1,000 rows. */
export async function readByIds<Row = Record<string, unknown>>(
  ids: string[],
  page: (ids: string[], from: number, to: number) => PromiseLike<PagedQueryResult<Row>>,
): Promise<Row[]> {
  const groups: Row[][] = [];
  for (const group of chunkIds(ids)) {
    groups.push(await fetchAllRows<Row>((from, to) => page(group, from, to)));
  }
  return groups.flat();
}
