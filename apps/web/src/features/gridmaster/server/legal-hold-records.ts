import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { buildDataCopy } from "@/features/account/server/data-copy";
import { organizationArchiveFiles } from "@/features/organization/server/archive-export";
import { buildCsv } from "@/lib/csv";
import { fetchAccountNames } from "@/lib/db/deleted-accounts";
import { fetchAllRows, type PagedQueryResult } from "@/lib/db/shared";
import { buildZip, type ZipEntry } from "@/lib/zip";
import type { HoldSubject } from "../legal-holds";
import { readRequestSubject } from "./data-requests";

type Row = Record<string, unknown>;
type Match = { column: string; value: string };

interface Source {
  file: string;
  table: string;
  id: string;
  /** Named, never "*": nothing about how a session is kept secret belongs in the file. */
  columns: string[];
  time: string;
  person: string[];
  organization: string | null;
}

/** Columns holding an account's id, which read better with the name beside it. */
const PEOPLE = new Set([
  "actor_id",
  "gridmaster_id",
  "viewer_id",
  "target_user_id",
  "changed_by_id",
  "user_id",
  "created_by",
  "assigned_to",
  "done_by",
  "assigned_by",
  "revoked_by",
  "granted_by",
]);

const SOURCES: Source[] = [
  {
    file: "activity.csv",
    table: "audit_log_full",
    id: "id",
    columns: [
      "created_at",
      "org_id",
      "actor_id",
      "actor_email",
      "action",
      "resource_type",
      "resource_id",
      "details",
      "ip_address",
      "user_agent",
      "by_dubgrid",
    ],
    time: "created_at",
    person: ["actor_id", "resource_id", "details->>targetUserId"],
    organization: "org_id",
  },
  {
    file: "account-visits.csv",
    table: "impersonation_sessions",
    id: "session_id",
    columns: [
      "created_at",
      "gridmaster_id",
      "target_user_id",
      "target_org_id",
      "justification",
      "ip_address",
      "user_agent",
      "ended_at",
      "end_reason",
    ],
    time: "created_at",
    person: ["gridmaster_id", "target_user_id"],
    organization: "target_org_id",
  },
  {
    file: "organization-visits.csv",
    table: "organization_view_sessions",
    id: "session_id",
    columns: [
      "created_at",
      "viewer_id",
      "org_id",
      "org_role",
      "target_user_id",
      "reason",
      "ip_address",
      "user_agent",
      "ended_at",
    ],
    time: "created_at",
    person: ["viewer_id", "target_user_id"],
    organization: "org_id",
  },
  {
    file: "organization-role-changes.csv",
    table: "role_change_log",
    id: "id",
    columns: [
      "created_at",
      "org_id",
      "changed_by_id",
      "target_user_id",
      "change_type",
      "from_role",
      "to_role",
      "permissions_before",
      "permissions_after",
      "by_dubgrid",
    ],
    time: "created_at",
    person: ["changed_by_id", "target_user_id"],
    organization: "org_id",
  },
  {
    file: "team-roles.csv",
    table: "platform_role_assignments",
    id: "id",
    columns: ["assigned_at", "user_id", "role", "assigned_by", "revoked_at", "revoked_by"],
    time: "assigned_at",
    person: ["user_id"],
    organization: null,
  },
  {
    file: "team-lead-role.csv",
    table: "platform_leads",
    id: "user_id",
    columns: ["granted_at", "user_id", "role", "granted_by"],
    time: "granted_at",
    person: ["user_id"],
    organization: null,
  },
  {
    file: "alerts.csv",
    table: "notifications",
    id: "id",
    columns: [
      "created_at",
      "user_id",
      "org_id",
      "channel",
      "type",
      "title",
      "message",
      "metadata",
      "read_at",
      "archived_at",
    ],
    time: "created_at",
    person: ["user_id"],
    organization: "org_id",
  },
  {
    file: "emails.csv",
    table: "email_deliveries",
    id: "id",
    columns: [
      "sent_at",
      "recipient",
      "user_id",
      "org_id",
      "subject",
      "status",
      "status_at",
      "problem",
    ],
    time: "sent_at",
    person: ["user_id"],
    organization: "org_id",
  },
  {
    file: "team-notes.csv",
    table: "platform_notes",
    id: "id",
    columns: [
      "created_at",
      "created_by",
      "user_id",
      "org_id",
      "body",
      "assigned_to",
      "due_on",
      "done_at",
      "done_by",
    ],
    time: "created_at",
    person: ["user_id", "created_by"],
    organization: "org_id",
  },
];

/** Set only on a copy the hold made, so the reader can tell it from what is still in place. */
const KEPT_COLUMN = "kept_after_change_or_deletion";

function cell(value: unknown, column: string, names: Map<string, string>): string {
  if (value == null) return "";
  if (typeof value === "object") return JSON.stringify(value);
  const name = PEOPLE.has(column) ? names.get(String(value)) : undefined;
  return name ? `${name} (${value})` : String(value);
}

async function readMatches(db: SupabaseClient, source: Source, matches: Match[]): Promise<Row[]> {
  const pages = await Promise.all(
    matches.map(({ column, value }) =>
      fetchAllRows<Row>(
        (from, to) =>
          // eslint-disable-next-line design/no-raw-tenant-query -- every read is of the held person or organization
          db
            .from(source.table)
            .select([...new Set([source.id, ...source.columns])].join(", "))
            .eq(column, value)
            .order(source.id)
            .range(from, to) as unknown as PromiseLike<PagedQueryResult<Row>>,
      ),
    ),
  );
  // One entry can match twice, such as something a person did to themself.
  return [...new Map(pages.flat().map((row) => [String(row[source.id]), row])).values()];
}

/** Copies made when a held record was deleted or changed, by the table they came from. */
async function readKept(db: SupabaseClient, subject: HoldSubject): Promise<Map<string, Row[]>> {
  const [column, value] =
    "userId" in subject ? ["user_id", subject.userId] : ["org_id", subject.orgId];
  const rows = await fetchAllRows<{ source: string; record: Row; kept_at: string }>((from, to) =>
    db
      .from("legal_hold_records")
      .select("source, record, kept_at")
      .eq(column, value)
      .order("id")
      .range(from, to),
  );
  const kept = new Map<string, Row[]>();
  for (const { source, record, kept_at } of rows) {
    const list = kept.get(source) ?? [];
    list.push({ ...record, [KEPT_COLUMN]: kept_at });
    kept.set(source, list);
  }
  return kept;
}

/**
 * Everything DubGrid holds about a person or organization on a legal hold, as
 * one ZIP to hand to a lawyer: what is still in place, and what the hold kept.
 * A read that fails throws, so nobody relies on a file with something missing.
 */
export async function buildHoldRecords(
  db: SupabaseClient,
  subject: HoldSubject,
): Promise<Uint8Array<ArrayBuffer>> {
  const isPerson = "userId" in subject;
  const person = isPerson ? await readRequestSubject(db, subject.userId) : null;
  if (isPerson && !person) throw new Error("The held account is not on record");

  const sources = SOURCES.filter((source) => isPerson || source.organization);
  const matchesFor = (source: Source): Match[] => {
    if (!isPerson) return [{ column: source.organization!, value: subject.orgId }];
    const matches = source.person.map((column) => ({ column, value: subject.userId }));
    // An email sent before they had an account names only the address.
    return source.table === "email_deliveries" && person?.email
      ? [...matches, { column: "recipient", value: person.email }]
      : matches;
  };

  const [kept, main, ...live] = await Promise.all([
    readKept(db, subject),
    isPerson
      ? buildDataCopy(db, { userId: subject.userId, ...person! }).then((copy): ZipEntry[] => [
          { name: "account.json", content: JSON.stringify(copy, null, 2) },
        ])
      : organizationArchiveFiles(db, subject.orgId, []),
    ...sources.map((source) => readMatches(db, source, matchesFor(source))),
  ]);

  const tables = sources.map((source, index) => ({
    source,
    rows: [...live[index]!, ...(kept.get(source.table) ?? [])].sort((a, b) =>
      String(a[source.time] ?? "").localeCompare(String(b[source.time] ?? "")),
    ),
  }));
  const ids = new Set(
    tables.flatMap(({ source, rows }) =>
      source.columns
        .filter((column) => PEOPLE.has(column))
        .flatMap((column) => rows.map((row) => row[column]))
        .filter((id): id is string => typeof id === "string"),
    ),
  );
  const names = new Map(
    (await fetchAccountNames(db, [...ids])).flatMap((account) => {
      const name = [account.first_name, account.last_name].filter(Boolean).join(" ");
      return name ? [[account.id, name] as const] : [];
    }),
  );

  return buildZip([
    ...main,
    ...tables
      .filter(({ rows }) => rows.length > 0)
      .map(({ source, rows }) => {
        const columns = kept.has(source.table) ? [...source.columns, KEPT_COLUMN] : source.columns;
        return {
          name: source.file,
          content: buildCsv(
            columns,
            rows.map((row) => columns.map((column) => cell(row[column], column, names))),
          ),
        };
      }),
  ]);
}
