import type { SupabaseClient } from "@supabase/supabase-js";

const ROW_CAP = 1000;
const MAX_IDS = 205;

/**
 * A fake client with the real one's limits: a read or an insert returns at most
 * 1,000 rows without saying so, and a longer id list is refused.
 */
export function cappedRowsClient(tables: Record<string, Record<string, unknown>[]>) {
  const inserted: Record<string, Record<string, unknown>[]> = {};
  const client = {
    from: (table: string) => {
      let rows = tables[table] ?? [];
      let error: Error | null = null;
      const query: Record<string, unknown> = {
        in: (column: string, ids: unknown[]) => {
          if (ids.length > MAX_IDS) error = new Error("URI too long");
          rows = rows.filter((row) => ids.includes(row[column]));
          return query;
        },
        range: (from: number, to: number) => {
          rows = rows.slice(from, to + 1);
          return query;
        },
        insert: (added: Record<string, unknown>[]) => {
          const before = (inserted[table] ??= []);
          rows = added.map((_, index) => ({ id: 100_000 + before.length + index }));
          before.push(...added);
          return query;
        },
        then: (resolve: (value: unknown) => unknown) =>
          Promise.resolve(
            error ? { data: null, error } : { data: rows.slice(0, ROW_CAP), error: null },
          ).then(resolve),
      };
      for (const method of ["select", "eq", "is", "order"]) query[method] = () => query;
      return query;
    },
  } as unknown as SupabaseClient;
  return { client, inserted };
}
