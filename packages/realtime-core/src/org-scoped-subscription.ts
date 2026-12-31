import type { SupabaseClient } from "@supabase/supabase-js";
import { createDebouncedTableFlusher } from "./debounced-flusher";
import {
  orgDraftsTopic,
  orgTopic,
  subscribeToTableChanges,
  type RealtimeChangePayload,
  type RealtimeErrorHooks,
  type TableChangeListener,
} from "./table-changes";

export interface OrgScopedRealtimeOptions<Table extends string> extends RealtimeErrorHooks {
  client: SupabaseClient;
  orgId: string;
  /** Tables whose changes in this organization are flushed. */
  tables: readonly Table[];
  /**
   * Also listen on the organization's drafts topic, for draft cells,
   * snapshots and notes. Only someone who edits the schedule may join it.
   */
  includeDrafts?: boolean;
  debounceMs: number;
  /** Makes the debounce trailing, flushing at least this often during a burst. */
  maxWaitMs?: number;
  /** Called with the deduplicated set of changed tables once per debounce window. */
  onFlush: (tables: Table[]) => void;
  /** Return true to leave an event out of the flush, for one the caller has fully handled. */
  skipEvent?: (table: Table, payload: RealtimeChangePayload) => boolean;
}

/** Tables the server keeps answers for, for a few seconds, across its instances. */
export const SETTINGS_TABLES: ReadonlySet<string> = new Set([
  "organizations",
  "absence_types",
  "certifications",
  "coverage_requirements",
  "departments",
  "focus_areas",
  "indicator_types",
  "jobs",
  "job_shift_overrides",
  "organization_roles",
  "shift_categories",
]);

/** Past the 5 seconds a server instance keeps a settings read. */
export const SETTINGS_REREAD_MS = 6_000;

/** A publish reaches everyone at once, so their refetches are spread over this long (F-330). */
const PUBLISH_SPREAD_MS = 2_000;

/**
 * Composes `subscribeToTableChanges` and `createDebouncedTableFlusher` into
 * the "an organization's tables, debounced, with reconnect" shape every
 * organization-wide invalidation hook shares. Returns a cleanup function.
 */
export function subscribeOrgScopedRealtime<Table extends string>(
  options: OrgScopedRealtimeOptions<Table>,
): () => void {
  // The first read after a settings change can be answered from a server
  // instance that still holds the old value, with no later change to correct it.
  const reread = createDebouncedTableFlusher<Table>(SETTINGS_REREAD_MS, options.onFlush);
  const onFlush = (tables: Table[]) => {
    options.onFlush(tables);
    for (const table of tables) if (SETTINGS_TABLES.has(table)) reread.markChanged(table);
  };
  const flusher = createDebouncedTableFlusher<Table>(options.debounceMs, onFlush, {
    maxWaitMs: options.maxWaitMs,
    extraDelayMs: (table) => (table === "publish_history" ? Math.random() * PUBLISH_SPREAD_MS : 0),
  });
  const markChanged = (table: Table, payload: RealtimeChangePayload) => {
    if (options.skipEvent?.(table, payload)) return;
    flusher.markChanged(table);
  };

  const topics = [orgTopic(options.orgId)];
  if (options.includeDrafts) topics.push(orgDraftsTopic(options.orgId));
  const listeners: TableChangeListener<Table>[] = topics.flatMap((topic) =>
    options.tables.map((table) => ({ table, topic, onEvent: markChanged })),
  );

  const unsubscribe = subscribeToTableChanges(options.client, listeners, {
    onError: options.onError,
    onReconnectAfterError: options.onReconnectAfterError,
  });

  return () => {
    flusher.dispose();
    reread.dispose();
    unsubscribe();
  };
}
