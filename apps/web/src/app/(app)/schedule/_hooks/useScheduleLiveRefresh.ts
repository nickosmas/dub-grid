"use client";

import { useEffect, useRef } from "react";
import { subscribeOrgScopedRealtime } from "@dubgrid/realtime-core";
import {
  createRefreshQueue,
  REFRESH_EVERYTHING,
  SCHEDULE_LIVE_TABLES,
  scheduleRefreshFor,
  type ScheduleLiveTable,
  type ScheduleRefresh,
} from "../_lib/live-refresh";
import { getBrowserSupabaseClient } from "@/features/account/client";
import { reportRealtimeError } from "@/lib/realtime-error-reporting";

const QUIET_MS = 1_000;
const MAX_WAIT_MS = 5_000;

/**
 * Keeps the open schedule on what the database holds, whoever changed it: an
 * approval on a phone, a status change that clears shifts, a correction. The
 * page's own broadcasts only carry what another open schedule page did.
 */
export function useScheduleLiveRefresh({
  orgId,
  includeDrafts,
  onRefresh,
}: {
  /** Null where nothing is live, such as a view of the organization. */
  orgId: string | null;
  includeDrafts: boolean;
  /** `changedAt` is when the last of these changes was heard. */
  onRefresh: (refresh: ScheduleRefresh, changedAt: number) => Promise<void>;
}) {
  const onRefreshRef = useRef(onRefresh);
  onRefreshRef.current = onRefresh;

  useEffect(() => {
    if (!orgId) return;
    let changedAt = 0;
    let publishedChanged = false;
    let left = false;
    const refresh = createRefreshQueue(async (next) => {
      if (!left) await onRefreshRef.current(next, changedAt);
    });

    const unsubscribe = subscribeOrgScopedRealtime<ScheduleLiveTable>({
      client: getBrowserSupabaseClient(),
      orgId,
      tables: SCHEDULE_LIVE_TABLES,
      includeDrafts,
      debounceMs: QUIET_MS,
      maxWaitMs: MAX_WAIT_MS,
      skipEvent: (table, payload) => {
        changedAt = Date.now();
        if (table === "schedule_cell_snapshots" && payload.scope !== "drafts") {
          publishedChanged = true;
        }
        return false;
      },
      onFlush: (tables) => {
        const published = publishedChanged;
        publishedChanged = false;
        refresh(scheduleRefreshFor(tables, published));
      },
      onReconnectAfterError: () => {
        changedAt = Date.now();
        refresh(REFRESH_EVERYTHING);
      },
      onError: (error, consecutiveErrorCount) => {
        reportRealtimeError(error, consecutiveErrorCount, "org");
      },
    });
    return () => {
      left = true;
      unsubscribe();
    };
  }, [orgId, includeDrafts]);
}
