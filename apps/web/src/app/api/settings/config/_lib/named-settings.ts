import type { SupabaseClient } from "@supabase/supabase-js";

export type NamedSettingsTable = "certifications" | "organization_roles" | "departments";

type NamedItem = { id: number; name: string };
type Row = Record<string, unknown>;

export interface NamedSettingsPlan {
  updates: { id: number; row: Row }[];
  inserts: Row[];
}

/**
 * Which items of a saved list update an existing row and which are new.
 * An item updates only when it still exists and `shouldUpdate` says it changed;
 * the order of `items` is the saved sort order.
 */
export function planNamedSettingsSave<T extends NamedItem>(opts: {
  items: T[];
  existingItems: T[];
  toRow: (item: T, sortOrder: number) => Row;
  shouldUpdate?: (existing: T, next: T, sortOrder: number) => boolean;
}): NamedSettingsPlan {
  const existingById = new Map(opts.existingItems.map((item) => [item.id, item]));
  const updates: NamedSettingsPlan["updates"] = [];
  const inserts: Row[] = [];
  opts.items.forEach((item, sortOrder) => {
    const existing = item.id > 0 ? existingById.get(item.id) : undefined;
    if (!existing) {
      inserts.push(opts.toRow(item, sortOrder));
      return;
    }
    if (!opts.shouldUpdate || opts.shouldUpdate(existing, item, sortOrder)) {
      updates.push({ id: item.id, row: opts.toRow(item, sortOrder) });
    }
  });
  return { updates, inserts };
}

/** Applies a list save in one transaction (`save_named_settings`, migration 168). */
export async function saveNamedSettings(
  serviceClient: Pick<SupabaseClient, "rpc">,
  args: {
    table: NamedSettingsTable;
    orgId: string;
    deleteIds: number[];
    archiveIds: number[];
    plan: NamedSettingsPlan;
    deleteFocusAreaIds?: number[];
  },
): Promise<{ created: number; updated: number }> {
  const { data, error } = await serviceClient.rpc("save_named_settings", {
    p_table: args.table,
    p_org_id: args.orgId,
    p_delete_ids: args.deleteIds,
    p_archive_ids: args.archiveIds,
    p_updates: args.plan.updates,
    p_inserts: args.plan.inserts,
    p_delete_focus_area_ids: args.deleteFocusAreaIds ?? [],
  });
  if (error) throw error;
  const counts = data as { created: number; updated: number } | null;
  return { created: counts?.created ?? 0, updated: counts?.updated ?? 0 };
}
