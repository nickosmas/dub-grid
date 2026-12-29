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
 *
 * `extraDelayMs` holds one table's flush back further, once per burst.
 */
export function createDebouncedTableFlusher<Table extends string>(
  delayMs: number,
  onFlush: (tables: Table[]) => void,
  options: { maxWaitMs?: number; extraDelayMs?: (table: Table) => number } = {},
): DebouncedTableFlusher<Table> {
  const pendingTables = new Set<Table>();
  let flushTimer: ReturnType<typeof setTimeout> | null = null;
  let burstStartedAt: number | null = null;
  let extraDelay = 0;
  // An event can still arrive while the channel is leaving; once disposed it
  // must not arm a flush that runs after teardown.
  let disposed = false;

  const flush = () => {
    flushTimer = null;
    burstStartedAt = null;
    extraDelay = 0;
    const tables = [...pendingTables];
    pendingTables.clear();
    onFlush(tables);
  };

  return {
    markChanged(table: Table) {
      if (disposed) return;
      const { maxWaitMs } = options;
      const extra = pendingTables.has(table) ? 0 : (options.extraDelayMs?.(table) ?? 0);
      const heldBack = extra > extraDelay;
      if (heldBack) extraDelay = extra;
      pendingTables.add(table);
      if (maxWaitMs === undefined) {
        if (flushTimer !== null && !heldBack) return;
        if (flushTimer !== null) clearTimeout(flushTimer);
        flushTimer = setTimeout(flush, delayMs + extraDelay);
        return;
      }
      const now = Date.now();
      burstStartedAt ??= now;
      if (flushTimer !== null) clearTimeout(flushTimer);
      flushTimer = setTimeout(
        flush,
        Math.max(0, Math.min(delayMs, burstStartedAt + maxWaitMs - now) + extraDelay),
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
