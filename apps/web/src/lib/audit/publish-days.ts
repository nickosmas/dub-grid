import type { SupabaseClient } from "@supabase/supabase-js";
import {
  isNotePublishChangeState,
  scheduleCellStateSchema,
  type NotePublishChangeState,
} from "@dubgrid/contracts";
import {
  cellStateToChangeDay,
  formatDate,
  type ShiftChangeResolvers,
} from "@dubgrid/schedule-core";
import { chunkIds } from "@/features/notifications/server/contact-eligibility";
import { orgDb } from "@/lib/db/org-db";
import { fetchAllRows } from "@/lib/db/shared";
import type { AuditShiftCell } from "./day-changes";

interface PublishAuditRow {
  orgId: string | null;
  action: string;
  createdAt: string;
  details: Record<string, unknown>;
}

interface PublishHistoryRow {
  id: string;
  org_id: string;
  start_date: string;
  end_date: string;
  published_at: string;
}

interface PublishChangeRow {
  publish_history_id: string;
  emp_id: string;
  date: string;
  from_state: unknown;
  to_state: unknown;
  kind: string;
}

/** What a publish changed, for the activity log to read as days. */
export interface PublishDays {
  shiftCells: AuditShiftCell[];
  personNames: Record<string, string>;
  notesAdded: string[];
}

// The log row is written just after the publish it describes.
const MATCH_WINDOW_MS = 2 * 60 * 1000;

function text(value: unknown): string | null {
  return typeof value === "string" && value ? value : null;
}

/**
 * The publish_history row a publish's log row describes: by the id the row
 * records, or for rows written before it did, by organization, period and the
 * nearest publish within two minutes.
 */
function matchHistory(row: PublishAuditRow, histories: PublishHistoryRow[]): string | null {
  const recorded = text(row.details.publishHistoryId);
  if (recorded) return recorded;
  const at = Date.parse(row.createdAt);
  let best: { id: string; gap: number } | null = null;
  for (const history of histories) {
    if (history.org_id !== row.orgId) continue;
    if (history.end_date !== text(row.details.endDate)) continue;
    if (history.start_date !== text(row.details.startDate)) continue;
    const gap = Math.abs(Date.parse(history.published_at) - at);
    if (gap <= MATCH_WINDOW_MS && (!best || gap < best.gap)) best = { id: history.id, gap };
  }
  return best?.id ?? null;
}

function cellState(value: unknown) {
  if (value == null) return null;
  const parsed = scheduleCellStateSchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

/** One organization's publishes in the window, their changed days, and the people in them. */
async function loadOrgPublishes(
  serviceClient: SupabaseClient,
  orgId: string,
  from: string,
  to: string,
) {
  const db = orgDb(serviceClient, orgId);
  const histories = await fetchAllRows<PublishHistoryRow>((first, last) =>
    db
      .query("publish_history", (rows) =>
        rows.select("id, org_id, start_date, end_date, published_at"),
      )
      .gte("published_at", from)
      .lte("published_at", to)
      .order("id", { ascending: true })
      .range(first, last),
  );
  if (histories.length === 0) return { histories, changes: [], names: new Map<string, string>() };

  const changes = (
    await Promise.all(
      chunkIds(histories.map((history) => history.id)).map((ids) =>
        fetchAllRows<PublishChangeRow>((first, last) =>
          db
            .query("schedule_publish_changes", (rows) =>
              rows.select("publish_history_id, emp_id, date, from_state, to_state, kind"),
            )
            .in("publish_history_id", ids)
            .order("id", { ascending: true })
            .range(first, last),
        ),
      ),
    )
  ).flat();

  const names = new Map<string, string>();
  const empIds = [...new Set(changes.map((change) => change.emp_id))];
  for (const ids of chunkIds(empIds)) {
    const { data: people, error: peopleError } = await db
      .query("employees", (rows) => rows.select("id, first_name, last_name"))
      .in("id", ids);
    if (peopleError) throw peopleError;
    for (const person of (people ?? []) as Array<Record<string, unknown>>) {
      const name = [text(person.first_name), text(person.last_name)].filter(Boolean).join(" ");
      if (name) names.set(String(person.id), name);
    }
  }
  return { histories, changes, names };
}

/**
 * Adds each publish's changed days, people and added notes, so its entry can
 * list them as Before and After instead of counts.
 */
export async function withPublishDays<TEntry extends PublishAuditRow>(
  serviceClient: SupabaseClient,
  entries: TEntry[],
  loadResolvers: (orgId: string) => Promise<ShiftChangeResolvers>,
): Promise<Array<TEntry & { publishDays?: PublishDays }>> {
  const publishes = entries.filter((entry) => entry.action === "schedule.published" && entry.orgId);
  if (publishes.length === 0) return entries;

  const orgIds = [...new Set(publishes.map((entry) => entry.orgId as string))];
  const times = publishes.map((entry) => Date.parse(entry.createdAt));
  const from = new Date(Math.min(...times) - MATCH_WINDOW_MS).toISOString();
  const to = new Date(Math.max(...times) + MATCH_WINDOW_MS).toISOString();
  const loaded = await Promise.all(
    orgIds.map((orgId) => loadOrgPublishes(serviceClient, orgId, from, to)),
  );
  const histories = loaded.flatMap((org) => org.histories);
  const changes = loaded.flatMap((org) => org.changes);
  const names = new Map(loaded.flatMap((org) => [...org.names]));

  const historyByEntry = new Map(publishes.map((entry) => [entry, matchHistory(entry, histories)]));
  if (![...historyByEntry.values()].some(Boolean)) return entries;

  const resolversByOrg = new Map<string, Promise<ShiftChangeResolvers>>();
  return Promise.all(
    entries.map(async (entry) => {
      const historyId = historyByEntry.get(entry);
      if (!historyId || !entry.orgId) return entry;
      if (!resolversByOrg.has(entry.orgId)) {
        resolversByOrg.set(entry.orgId, loadResolvers(entry.orgId));
      }
      const resolvers = await resolversByOrg.get(entry.orgId)!;
      const rows = changes.filter((change) => change.publish_history_id === historyId);
      const shiftCells: AuditShiftCell[] = [];
      const notesAdded: string[] = [];
      const personNames: Record<string, string> = {};
      for (const row of rows) {
        const name = names.get(row.emp_id);
        if (name) personNames[row.emp_id] = name;
        if (isNotePublishChangeState(row.to_state) || isNotePublishChangeState(row.from_state)) {
          const added = row.to_state;
          if (row.kind !== "deleted" && isNotePublishChangeState(added)) {
            const day = formatDate(row.date, { month: "short", day: "numeric" });
            notesAdded.push(
              `${(added as NotePublishChangeState).indicatorName} on ${name ? `${name}'s ` : ""}${day}`,
            );
          }
          continue;
        }
        const before = cellState(row.from_state);
        const after = cellState(row.to_state);
        if (before === undefined || after === undefined) continue;
        shiftCells.push({
          empId: row.emp_id,
          date: row.date,
          before: cellStateToChangeDay(before, resolvers),
          after: cellStateToChangeDay(after, resolvers),
        });
      }
      return { ...entry, publishDays: { shiftCells, personNames, notesAdded } };
    }),
  );
}
