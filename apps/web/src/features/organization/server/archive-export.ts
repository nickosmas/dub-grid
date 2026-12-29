import { orgDb } from "@/lib/db/org-db";
import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { withoutPrivateDetails } from "@/lib/audit/support-access";
import { buildCsv } from "@/lib/csv";
import { fetchAllRows } from "@/lib/db/shared";
import {
  fetchPublishedShiftRows,
  publishedCellText,
  resolvePublishedScheduleEntry,
  type PublishedShiftRow,
} from "@/lib/published-shifts";
import { buildZip, type ZipEntry } from "@/lib/zip";
import { exportStaff } from "./csv-exports";

type Row = Record<string, unknown>;

const REQUEST_TYPES: Record<string, string> = {
  pickup: "Pickup",
  swap: "Swap",
  calloff: "Call-off",
};

function text(value: unknown): string {
  return typeof value === "string" ? value : value == null ? "" : String(value);
}

async function pagedRows(
  build: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>,
): Promise<Row[]> {
  return fetchAllRows<Row>(
    (from, to) =>
      build(from, to) as PromiseLike<{ data: Row[] | null; error: { message: string } | null }>,
  );
}

/** Everyone the organization ever had on record, for naming people in every file. */
async function staffNames(client: SupabaseClient, orgId: string): Promise<Map<string, string>> {
  const rows = await pagedRows((from, to) =>
    orgDb(client, orgId)
      .query("employees", (rows) => rows.select("id, first_name, last_name"))
      .order("id")
      .range(from, to),
  );
  return new Map(
    rows.map((row) => [text(row.id), `${text(row.first_name)} ${text(row.last_name)}`.trim()]),
  );
}

/** One row per person per published day, so years of history stay readable. */
async function scheduleCsv(
  client: SupabaseClient,
  orgId: string,
  names: Map<string, string>,
): Promise<string> {
  const [shifts, { data: absenceTypes, error }] = await Promise.all([
    fetchPublishedShiftRows(client, { orgId }),
    orgDb(client, orgId).query("absence_types", (rows) => rows.select("id, label")),
  ]);
  if (error) throw error;
  const absenceTypeById = new Map(
    ((absenceTypes ?? []) as Row[]).map((row) => [row.id as number, text(row.label)]),
  );
  const rows = (shifts as PublishedShiftRow[]).flatMap((row) => {
    const entry = resolvePublishedScheduleEntry(row, new Map(), absenceTypeById);
    if (!entry) return [];
    return [[entry.date, names.get(entry.empId) ?? "", publishedCellText(entry, absenceTypeById)]];
  });
  return buildCsv(["Date", "Person", "Schedule"], rows);
}

export async function requestsCsv(
  client: SupabaseClient,
  orgId: string,
  names: Map<string, string>,
): Promise<string> {
  const rows = await pagedRows((from, to) =>
    orgDb(client, orgId)
      .query("shift_requests", (rows) =>
        rows.select(
          "created_at, type, status, requester_emp_id, requester_shift_date, target_emp_id, target_shift_date, admin_note, resolved_at",
        ),
      )
      .order("created_at")
      .order("id")
      .range(from, to),
  );
  return buildCsv(
    [
      "Created",
      "Type",
      "Status",
      "Requested by",
      "Their date",
      "Other person",
      "Other date",
      "Note",
      "Resolved",
    ],
    rows.map((row) => [
      text(row.created_at),
      REQUEST_TYPES[text(row.type)] ?? text(row.type),
      text(row.status),
      names.get(text(row.requester_emp_id)) ?? "",
      text(row.requester_shift_date),
      names.get(text(row.target_emp_id)) ?? "",
      text(row.target_shift_date),
      text(row.admin_note),
      text(row.resolved_at),
    ]),
  );
}

/** One line of the activity log. Who on the DubGrid team acted, and why, stays out. */
export function activityRow(row: Record<string, unknown>): string[] {
  const byDubGrid = row.by_dubgrid === true;
  const details =
    byDubGrid && row.details != null
      ? withoutPrivateDetails(row.details as Record<string, unknown>)
      : row.details;
  return [
    text(row.created_at),
    byDubGrid ? "DubGrid" : text(row.actor_email),
    text(row.action),
    text(row.resource_type),
    text(row.resource_id),
    details == null ? "" : JSON.stringify(details),
  ];
}

/** The organization's own activity; DubGrid support's platform records stay out. */
async function activityCsv(client: SupabaseClient, orgId: string): Promise<string> {
  const rows = await pagedRows((from, to) =>
    client
      .from("audit_log")
      .select("created_at, actor_email, action, resource_type, resource_id, details, by_dubgrid")
      .eq("org_id", orgId)
      .or("details->>initiated_by.is.null,details->>initiated_by.neq.gridmaster")
      .order("created_at")
      .order("id")
      .range(from, to),
  );
  return buildCsv(
    ["Time", "By", "Action", "Subject", "Subject id", "Details"],
    rows.map(activityRow),
  );
}

/** `<subdomain>-dubgrid-export-<date>.zip`. */
export function archiveFilename(slug: string | null | undefined, now = new Date()): string {
  const day = now.toISOString().slice(0, 10);
  return `${slug ? `${slug}-` : ""}dubgrid-export-${day}.zip`;
}

export const ARCHIVE_FILES = ["staff.csv", "schedule.csv", "requests.csv", "activity-log.csv"];

/** The staff list, every published day and every shift request. */
export async function organizationArchiveFiles(
  client: SupabaseClient,
  orgId: string,
  hiddenUserIds: readonly string[],
): Promise<ZipEntry[]> {
  const names = await staffNames(client, orgId);
  const contents = await Promise.all([
    exportStaff(client, orgId, hiddenUserIds, { includeArchived: true }),
    scheduleCsv(client, orgId, names),
    requestsCsv(client, orgId, names),
  ]);
  return contents.map((content, index) => ({ name: ARCHIVE_FILES[index]!, content }));
}

/**
 * Everything a customer keeps when their organization is deleted (F-203): the
 * staff list as the import reads it, every published day, every shift request
 * and the activity log, as CSVs in one ZIP.
 */
export async function buildOrganizationArchive(
  client: SupabaseClient,
  orgId: string,
  hiddenUserIds: readonly string[],
): Promise<Uint8Array<ArrayBuffer>> {
  const [files, activity] = await Promise.all([
    organizationArchiveFiles(client, orgId, hiddenUserIds),
    activityCsv(client, orgId),
  ]);
  return buildZip([...files, { name: ARCHIVE_FILES[3]!, content: activity }]);
}
