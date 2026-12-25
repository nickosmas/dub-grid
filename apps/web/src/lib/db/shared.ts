import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import { cacheThrough, cacheDel, CacheKey, TTL } from "@/lib/cache";
import { logAudit } from "@/lib/audit";
import { arraysEqual, formatDateKey, iterateDateRange } from "@/lib/utils";
import { MAX_SERIES_OCCURRENCES } from "@/lib/constants";
import { parseHost } from "@/lib/subdomain";

// Re-export all imports that other modules will need
export {
  supabase,
  cacheThrough,
  cacheDel,
  CacheKey,
  TTL,
  logAudit,
  arraysEqual,
  formatDateKey,
  iterateDateRange,
  MAX_SERIES_OCCURRENCES,
  parseHost,
};

// ── PostgREST filter sanitization ──────────────────────────────────────────
// Values interpolated into .or() filter strings must not contain PostgREST
// operators that could alter query semantics.
const POSTGREST_UNSAFE = /[(),."\\]/;

export function assertSafeFilterValue(value: string, label: string): void {
  if (POSTGREST_UNSAFE.test(value)) {
    throw new Error(`Unsafe PostgREST filter value for ${label}`);
  }
}

// ── Optimistic Locking Error ──────────────────────────────────────────────────

export class OptimisticLockError extends Error {
  constructor(
    public readonly shiftId: string,
    public readonly expectedVersion: number,
    public readonly actualVersion?: number,
  ) {
    super(
      `Optimistic lock failed for shift ${shiftId}: expected version ${expectedVersion}${
        actualVersion !== undefined ? `, but found version ${actualVersion}` : ""
      }`,
    );
    this.name = "OptimisticLockError";
  }
}

// ── Batched save for sort-ordered, soft-deletable named entities ─────────────
// departments / certifications / organization_roles all share the same save
// shape: soft-delete removed rows, update kept rows, and insert new ones —
// reusing (restoring) an archived row when an incoming name matches, to avoid
// duplicate-name rows. The old per-item loops issued ~2N sequential round-trips
// (a name lookup + a write per new item, plus one update per kept item). This
// collapses that to a constant handful: one delete, the updates in parallel,
// one archived-name lookup, the restores in parallel, and one bulk insert.
//
// Updates/restores can't be a single statement (each row has different values)
// and can't be an upsert-by-id (the PK is GENERATED ALWAYS AS IDENTITY, which
// rejects an explicit id on the INSERT path of ON CONFLICT) — so they run as
// parallel single-row writes instead.
export interface SaveNamedEntitiesResult {
  created: number;
  updated: number;
  archived: number;
}

/**
 * The write half of saveNamedEntities: updates kept rows, revives archived rows
 * whose name is coming back, and bulk-inserts the rest.
 *
 * Split out so callers that own a different *deletion* policy can still share
 * the batched upsert. /api/settings/config is the one that needs this — it
 * decides per row whether a removal is a hard delete or an archive (based on
 * whether anything still references it), which saveNamedEntities has no notion
 * of. Before this existed it hand-rolled the whole upsert as sequential
 * per-item loops, which is exactly the ~2N round trips the comment above
 * describes getting rid of.
 */
export async function upsertNamedEntities<T extends { id: number; name: string }>(opts: {
  /**
   * Explicit, because the two callers do not share one. This module's own
   * `supabase` is the browser anon-key client (RLS applies); the settings route
   * writes with a service-role client. Defaulting to the module client would
   * silently run the route's writes under the wrong identity.
   */
  client: Pick<SupabaseClient, "from">;
  table: string;
  orgId: string;
  items: T[];
  existingIds: Set<number>;
  toRow: (item: T, sortOrder: number) => Record<string, unknown>;
  /** Compare against a persisted snapshot so no-op rows are not updated or counted. */
  existingItems?: T[];
  shouldUpdate?: (existing: T, next: T, sortOrder: number) => boolean;
}): Promise<{ created: number; updated: number }> {
  const { client, table, orgId, items, existingIds, toRow, existingItems, shouldUpdate } = opts;
  const existingById = new Map((existingItems ?? []).map((item) => [item.id, item]));

  const toUpdate = items
    .map((item, i) => ({ item, sortOrder: i }))
    .filter(({ item, sortOrder }) => {
      if (item.id <= 0 || !existingIds.has(item.id)) return false;
      const existing = existingById.get(item.id);
      return !shouldUpdate || !existing || shouldUpdate(existing, item, sortOrder);
    });
  const toInsert = items
    .map((item, i) => ({ item, sortOrder: i }))
    .filter(({ item }) => item.id <= 0 || !existingIds.has(item.id));

  // Updates — parallel single-row writes
  await Promise.all(
    toUpdate.map(async ({ item, sortOrder }) => {
      const { error } = await client
        .from(table)
        .update(toRow(item, sortOrder))
        .eq("org_id", orgId)
        .eq("id", item.id);
      if (error) throw error;
    }),
  );

  // One batched lookup for archived rows matching incoming names
  const archivedByName = new Map<string, number>();
  if (toInsert.length > 0) {
    const names = [...new Set(toInsert.map(({ item }) => item.name))];
    const { data, error } = await client
      .from(table)
      .select("id, name")
      .eq("org_id", orgId)
      .in("name", names)
      .not("archived_at", "is", null);
    if (error) throw error;
    for (const row of (data ?? []) as { id: number; name: string }[]) {
      if (!archivedByName.has(row.name)) archivedByName.set(row.name, row.id);
    }
  }

  // Split inserts into restores (reuse one archived row per name) vs fresh
  const usedArchivedIds = new Set<number>();
  const restores: { id: number; row: Record<string, unknown> }[] = [];
  const fresh: Record<string, unknown>[] = [];
  for (const { item, sortOrder } of toInsert) {
    const archivedId = archivedByName.get(item.name);
    if (archivedId !== undefined && !usedArchivedIds.has(archivedId)) {
      usedArchivedIds.add(archivedId);
      restores.push({ id: archivedId, row: { ...toRow(item, sortOrder), archived_at: null } });
    } else {
      fresh.push({ org_id: orgId, ...toRow(item, sortOrder) });
    }
  }

  await Promise.all(
    restores.map(async ({ id, row }) => {
      const { error } = await client.from(table).update(row).eq("org_id", orgId).eq("id", id);
      if (error) throw error;
    }),
  );
  if (fresh.length > 0) {
    const { error } = await client.from(table).insert(fresh);
    if (error) throw error;
  }

  return { created: toInsert.length, updated: toUpdate.length };
}

export async function saveNamedEntities<T extends { id: number; name: string }>(opts: {
  table: string;
  orgId: string;
  items: T[];
  existing: { id: number }[];
  /** Column payload for a row, excluding id/org_id/archived_at. */
  toRow: (item: T, sortOrder: number) => Record<string, unknown>;
}): Promise<SaveNamedEntitiesResult> {
  const { table, orgId, items, existing, toRow } = opts;
  const existingIds = new Set(existing.map((e) => e.id));
  const newIds = new Set(items.filter((i) => i.id).map((i) => i.id));

  // 1. Soft-delete removed items (row persists — FK/array references stay valid)
  const toDelete = existing.filter((e) => !newIds.has(e.id));
  if (toDelete.length > 0) {
    const { error } = await supabase
      .from(table)
      .update({ archived_at: new Date().toISOString() })
      .eq("org_id", orgId)
      .in(
        "id",
        toDelete.map((d) => d.id),
      );
    if (error) throw error;
  }

  const { created, updated } = await upsertNamedEntities({
    client: supabase,
    table,
    orgId,
    items,
    existingIds,
    toRow,
  });

  return { created, updated, archived: toDelete.length };
}

// ── Auto-paginating row fetch ────────────────────────────────────────────────

export const DEFAULT_PAGE_SIZE = 500;

export interface PagedQueryResult<T> {
  data: T[] | null;
  error: { message: string } | null;
}

/**
 * Loops `fetchPage(from, to)` — each call must build and return a FRESH
 * query (Supabase builders are single-use once awaited) filtered to that row
 * window via `.range(from, to)` on a query with a stable `.order(...)` —
 * accumulating pages until one comes back with fewer rows than `pageSize`.
 * PostgREST's own row cap (`max_rows`) differs across environments and
 * truncates silently (200 OK, no error, no thrown exception), so we detect
 * "last page" ourselves using a page size safely below any plausible server
 * cap rather than trusting the server not to have truncated already.
 */
export async function fetchAllRows<T>(
  fetchPage: (from: number, to: number) => PromiseLike<PagedQueryResult<T>>,
  pageSize: number = DEFAULT_PAGE_SIZE,
): Promise<T[]> {
  const rows: T[] = [];
  let from = 0;
  for (;;) {
    const { data, error } = await fetchPage(from, from + pageSize - 1);
    if (error) throw error;
    const page = data ?? [];
    rows.push(...page);
    // A page shorter than requested means we've reached the end. A page
    // that's an exact multiple of pageSize triggers one harmless trailing
    // request that comes back empty — expected, not an off-by-one to "fix".
    if (page.length < pageSize) break;
    from += pageSize;
  }
  return rows;
}

/**
 * `fetchAllRows` answered in a single query's `{ data, error }` shape, for a
 * caller that awaits several queries side by side and reads each result.
 */
export async function fetchAllRowsResult<T>(
  fetchPage: (from: number, to: number) => PromiseLike<PagedQueryResult<T>>,
  pageSize: number = DEFAULT_PAGE_SIZE,
): Promise<PagedQueryResult<T>> {
  try {
    return { data: await fetchAllRows(fetchPage, pageSize), error: null };
  } catch (error) {
    return { data: null, error: error as { message: string } };
  }
}

/** Strip seconds from PostgreSQL TIME values ("HH:MM:SS" → "HH:MM"). */
export function trimTime(t: string | null): string | null {
  if (!t) return t;
  const parts = t.split(":");
  return parts.length >= 2 ? `${parts[0]}:${parts[1]}` : t;
}

function normalizeNumericId(value: number | string): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === "string" && value.trim().length > 0) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }

  return null;
}

/** Resolve an array of assignment IDs to a slash-separated label string. */
export function resolveCodeLabels(
  ids: Array<number | string>,
  codeMap: Map<number, string>,
): string {
  return ids
    .map((id) => {
      const normalizedId = normalizeNumericId(id);
      return normalizedId != null ? (codeMap.get(normalizedId) ?? "?") : "?";
    })
    .join("/");
}

// ── Column projections (avoid select('*') to reduce payload) ─────────────────

export const ORGANIZATION_COLS =
  "id, name, slug, address, address_line_1, address_line_2, address_city, address_state, address_postal_code, address_country, phone, employee_count, focus_area_label, certification_label, role_label, department_label, shift_display_mode, show_shift_detail_hover_cards, use_compact_role_certification_labels, staff_see_shift_changes, staff_see_publisher, staff_see_absence_names, requests_need_approval, timezone, pay_period_start_date, archived_at, suspended_at, suspended_reason, workspace_kind, sandbox_owner_user_id, sandbox_source_org_id, enforce_conflict_prevention, default_shift_enabled, coverage_rule_config, open_shift_visibility, subscription_status, trial_ends_at, trial_started_at, data_retention_days, feature_overrides, updated_at";
// Service-role reads only: the override columns are not granted to anon.
export const ORGANIZATION_WITH_BILLING_COLS = `${ORGANIZATION_COLS}, stripe_customer_id, subscription_seats, trial_length_days_override, trial_grace_days_override, trial_reminder_days_override, payment_grace_days_override, billing_paused_at, billing_paused_reason, billing_paused_by, payment_grace_started_at`;
export const FOCUS_AREA_COLS = "id, org_id, department_id, name, color, sort_order, archived_at";
export const DEPARTMENT_COLS = "id, org_id, name, abbr, type, sort_order, archived_at, permissions";
export const SHIFT_CODE_COLS =
  "id, org_id, label, name, color, border_color, text_color, category_id, shift_id, job_id, is_general, focus_area_id, sort_order, required_certification_ids, default_start_time, default_end_time, default_duration_hours, default_duration_minutes, archived_at";
export const SHIFT_CATEGORY_COLS =
  "id, org_id, name, abbr, start_time, end_time, color, sort_order, focus_area_id, break_minutes, archived_at";
export const JOB_COLS =
  "id, org_id, name, abbr, show_on_grid, assignment_mode, eligibility_mode, focus_area_ids, department_ids, applicable_shift_ids, eligible_role_ids, required_certification_ids, color, border_color, text_color, job_shift_overrides(shift_id, start_time, end_time, color), default_start_time, default_end_time, default_duration_hours, default_duration_minutes, sort_order, system_key, archived_at";
export const NAMED_ITEM_COLS = "id, org_id, name, abbr, department_ids, sort_order, archived_at";
export const ORG_ROLE_COLS =
  "id, org_id, name, abbr, is_schedule_role, department_ids, required_certification_ids, sort_order, archived_at";
export const EMPLOYEE_COLS =
  "id, org_id, employee_number, first_name, last_name, employment_type, status, status_changed_at, status_note, away_until, away_absence_type_id, suspended_at, suspended_until, planned_status, planned_from, planned_until, planned_absence_type_id, first_day, avatar_color, certification_id, role_ids, seniority, focus_area_ids, phone, email, contact_notes, archived_at, user_id, department_ids, dept_admin_ids, version, created_at";
export const COVERAGE_REQ_COLS =
  "id, org_id, focus_area_id, job_id, preferred_shift_id, day_of_week, min_staff, max_staff";
export const ABSENCE_TYPE_COLS =
  "id, org_id, label, name, color, border_color, text_color, sort_order, archived_at";
export const INDICATOR_TYPE_COLS = "id, org_id, name, color, sort_order, archived_at";
export const RECURRING_SHIFT_COLS =
  "id, emp_id, org_id, day_of_week, state, effective_from, effective_until, created_at, updated_at, archived_at";
