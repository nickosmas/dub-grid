/** What a burst of database changes makes the open schedule read again. */
export interface ScheduleRefresh {
  grid: boolean;
  /** Published ranges, the publish banner and Highlight changes. */
  publication: boolean;
  corrections: boolean;
}

export const SCHEDULE_LIVE_TABLES = [
  "schedule_cells",
  "schedule_cell_snapshots",
  "schedule_cell_segments",
  "schedule_notes",
  "publish_history",
] as const;
export type ScheduleLiveTable = (typeof SCHEDULE_LIVE_TABLES)[number];

export const REFRESH_EVERYTHING: ScheduleRefresh = {
  grid: true,
  publication: true,
  corrections: true,
};

/**
 * `publishedChanged` is whether a published snapshot moved: a past-day
 * correction moves one and writes no publish_history row.
 */
export function scheduleRefreshFor(
  tables: readonly ScheduleLiveTable[],
  publishedChanged: boolean,
): ScheduleRefresh {
  return {
    grid: tables.length > 0,
    publication: tables.includes("publish_history"),
    corrections: publishedChanged,
  };
}

/** Runs one refresh at a time; what arrives meanwhile is merged into one more. */
export function createRefreshQueue(
  run: (refresh: ScheduleRefresh) => Promise<void>,
): (refresh: ScheduleRefresh) => void {
  let running = false;
  let waiting: ScheduleRefresh | null = null;

  const drain = async () => {
    running = true;
    try {
      while (waiting) {
        const next: ScheduleRefresh = waiting;
        waiting = null;
        await run(next);
      }
    } finally {
      running = false;
    }
  };

  return (refresh) => {
    waiting = {
      grid: refresh.grid || (waiting?.grid ?? false),
      publication: refresh.publication || (waiting?.publication ?? false),
      corrections: refresh.corrections || (waiting?.corrections ?? false),
    };
    if (!running) void drain();
  };
}
