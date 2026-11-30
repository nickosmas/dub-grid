export interface DebouncedTableFlusher<Table extends string> {
  markChanged(table: Table): void;
  dispose(): void;
}

/**
 * Coalesces bursts of table-change events into one flush per `delayMs`
 * window. One save touches several tables, each sending its own change, so
 * the affected tables are collected and flushed once on a short debounce.
 * Each changed table still triggers exactly one flush per burst.
 *
 * With `maxWaitMs`, the window trails instead: each event pushes the flush
 * back by `delayMs`, but never past `maxWaitMs` after the burst's first
 * event. A long burst then flushes at most every `maxWaitMs` rather than
 * every `delayMs` (F-150).
 */
export function createDebouncedTableFlusher<Table extends string>(
  delayMs: number,
  onFlush: (tables: Table[]) => void,
  options: { maxWaitMs?: number } = {},
): DebouncedTableFlusher<Table> {
  const pendingTables = new Set<Table>();
  let flushTimer: ReturnType<typeof setTimeout> | null = null;
  let burstStartedAt: number | null = null;
  // An event can still arrive while the channel is leaving; once disposed it
  // must not arm a flush that runs after teardown.
  let disposed = false;

  const flush = () => {
    flushTimer = null;
    burstStartedAt = null;
    const tables = [...pendingTables];
    pendingTables.clear();
    onFlush(tables);
  };

  return {
    markChanged(table: Table) {
      if (disposed) return;
      pendingTables.add(table);
      const { maxWaitMs } = options;
      if (maxWaitMs === undefined) {
        if (flushTimer === null) flushTimer = setTimeout(flush, delayMs);
        return;
      }
      const now = Date.now();
      burstStartedAt ??= now;
      if (flushTimer !== null) clearTimeout(flushTimer);
      flushTimer = setTimeout(
        flush,
        Math.max(0, Math.min(delayMs, burstStartedAt + maxWaitMs - now)),
      );
    },
    dispose() {
      disposed = true;
      pendingTables.clear();
      burstStartedAt = null;
      if (flushTimer !== null) {
        clearTimeout(flushTimer);
        flushTimer = null;
      }
    },
  };
}
