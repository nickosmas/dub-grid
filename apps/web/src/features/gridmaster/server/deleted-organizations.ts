import type { SupabaseClient } from "@supabase/supabase-js";
import { platformRoleCan, type PlatformAccess } from "@dubgrid/authz";
import { fetchAllRowsResult } from "@/lib/db/shared";
import type { InvoiceEventRow, SeatHistoryRow } from "../billing-history";
import type {
  DeletedOrganization,
  DeletedOrganizationInvoice,
  DeletedOrganizationSeats,
  DeletedOrganizationSummary,
} from "../deleted-organizations";
import { canUseNotes } from "../notes";

type Db = Pick<SupabaseClient, "from">;
type Row = Record<string, unknown>;

const SUMMARY = "org_id, name, slug, joined_at, archived_at, deleted_at";

function toSummary(row: Row): DeletedOrganizationSummary {
  return {
    id: row.org_id as string,
    name: row.name as string,
    slug: (row.slug as string | null) ?? null,
    joinedAt: (row.joined_at as string | null) ?? null,
    leftAt: row.archived_at as string,
    deletedAt: row.deleted_at as string,
  };
}

/** Every organization deleted for good since records of them were kept, the latest first. */
export async function listDeletedOrganizations(db: Db): Promise<DeletedOrganizationSummary[]> {
  const { data, error } = await fetchAllRowsResult<Row>((from, to) =>
    db
      .from("deleted_organizations")
      .select(SUMMARY)
      .order("deleted_at", { ascending: false })
      .order("org_id")
      .range(from, to),
  );
  if (error) throw error;
  return (data ?? []).map(toSummary);
}

/** One of them, with only the parts these roles may read. */
export async function readDeletedOrganization(
  db: Db,
  orgId: string,
  access: PlatformAccess,
): Promise<DeletedOrganization | null> {
  const { data, error } = await db
    .from("deleted_organizations")
    .select(`${SUMMARY}, staff_count, super_admins, billing, seat_history, invoices, notes, visits`)
    .eq("org_id", orgId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const row = data as Row;
  const billing = platformRoleCan(access, "billing.read");
  return {
    ...toSummary(row),
    staffCount: row.staff_count as number,
    superAdmins: row.super_admins as DeletedOrganization["superAdmins"],
    billing: billing ? (row.billing as DeletedOrganization["billing"]) : null,
    seatHistory: billing ? (row.seat_history as DeletedOrganizationSeats[]) : null,
    invoices: billing ? (row.invoices as DeletedOrganizationInvoice[]) : null,
    notes: canUseNotes(access, "organization") ? (row.notes as DeletedOrganization["notes"]) : null,
    visits: platformRoleCan(access, "impersonation.history")
      ? (row.visits as DeletedOrganization["visits"])
      : null,
  };
}

/** What deleted organizations paid and their seats, as the billing history counts them. */
export async function readDeletedBillingHistory(
  db: Db,
): Promise<{ invoices: InvoiceEventRow[]; seats: SeatHistoryRow[] }> {
  const { data, error } = await fetchAllRowsResult<Row>((from, to) =>
    db
      .from("deleted_organizations")
      .select("org_id, archived_at, invoices, seat_history")
      .order("org_id")
      .range(from, to),
  );
  if (error) throw error;
  const invoices: InvoiceEventRow[] = [];
  const seats: SeatHistoryRow[] = [];
  for (const row of data ?? []) {
    const org_id = row.org_id as string;
    for (const invoice of row.invoices as DeletedOrganizationInvoice[]) {
      invoices.push({
        org_id,
        kind: invoice.kind,
        amount_cents: invoice.amountCents,
        currency: invoice.currency,
        occurred_at: invoice.occurredAt,
      });
    }
    const history = row.seat_history as DeletedOrganizationSeats[];
    for (const { seats: count, recordedAt } of history) {
      seats.push({ org_id, seats: count, recorded_at: recordedAt });
    }
    // Its seats ended when it closed, whatever was last recorded.
    if (history.length > 0) {
      const last = history[history.length - 1].recordedAt;
      const closed = row.archived_at as string;
      const at = Date.parse(closed) > Date.parse(last) ? closed : last;
      seats.push({ org_id, seats: 0, recorded_at: at });
    }
  }
  return { invoices, seats };
}
