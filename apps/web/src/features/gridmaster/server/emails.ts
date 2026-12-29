import type { SupabaseClient } from "@supabase/supabase-js";
import type { EmailDeliveryStatus } from "@/lib/email-deliveries";
import { EMAIL_RESULTS, type EmailResult, type GridmasterEmail } from "../emails";

type Db = Pick<SupabaseClient, "from">;

const COLUMNS =
  "id, recipient, subject, org_id, status, status_at, sent_at, problem, organizations(name), invitations(id, org_id, email, updated_at, accepted_at, revoked_at)";

interface EmailRow {
  id: number;
  recipient: string;
  subject: string;
  org_id: string | null;
  status: EmailDeliveryStatus;
  status_at: string;
  sent_at: string;
  problem: string | null;
  organizations: { name: string } | null;
  invitations: {
    id: string;
    org_id: string;
    email: string;
    updated_at: string;
    accepted_at: string | null;
    revoked_at: string | null;
  } | null;
}

export interface EmailFilters {
  orgId?: string;
  /** Emails about no organization, such as a sign-in code. */
  noOrg?: boolean;
  result?: EmailResult;
  /** Part of an address. */
  search?: string;
  /** One whole address. */
  recipient?: string;
}

interface Narrowable {
  eq(column: string, value: unknown): this;
  is(column: string, value: null): this;
  in(column: string, values: readonly unknown[]): this;
  ilike(column: string, pattern: string): this;
}

/** The list's own filters, shared with its counts so the two can't disagree. */
export function narrowEmails<Q>(rows: Q, filters: EmailFilters): Q {
  let query = rows as Narrowable;
  if (filters.orgId) query = query.eq("org_id", filters.orgId);
  else if (filters.noOrg) query = query.is("org_id", null);
  if (filters.result) query = query.in("status", EMAIL_RESULTS[filters.result]);
  if (filters.recipient) query = query.eq("recipient", filters.recipient.toLowerCase());
  if (filters.search) {
    query = query.ilike("recipient", `%${filters.search.replace(/[\\%_]/g, "\\$&")}%`);
  }
  return query as Q;
}

function toEmail(row: EmailRow): GridmasterEmail {
  const invitation = row.invitations;
  const open = invitation && !invitation.accepted_at && !invitation.revoked_at;
  return {
    id: row.id,
    recipient: row.recipient,
    subject: row.subject,
    orgId: row.org_id,
    orgName: row.organizations?.name ?? null,
    status: row.status,
    statusAt: row.status_at,
    sentAt: row.sent_at,
    problem: row.problem,
    invitation: open
      ? {
          id: invitation.id,
          orgId: invitation.org_id,
          email: invitation.email,
          version: invitation.updated_at,
        }
      : null,
  };
}

export async function listEmails(
  db: Db,
  filters: EmailFilters,
  { limit, offset }: { limit: number; offset: number },
): Promise<{ emails: GridmasterEmail[]; hasNext: boolean }> {
  const { data, error } = await narrowEmails(db.from("email_deliveries").select(COLUMNS), filters)
    .order("sent_at", { ascending: false })
    .order("id", { ascending: false })
    .range(offset, offset + limit);
  if (error) throw error;
  const rows = (data ?? []) as unknown as EmailRow[];
  return { emails: rows.slice(0, limit).map(toEmail), hasNext: rows.length > limit };
}

/**
 * Open invitations whose latest email never arrived, so the person can't know
 * they were invited. One stops counting once it is sent again, revoked or accepted.
 */
export async function countUndeliveredInvitations(db: Db): Promise<number> {
  const { data, error } = await db
    .from("email_deliveries")
    .select("invitation_id, status, invitations!inner(accepted_at, revoked_at)")
    .is("invitations.accepted_at", null)
    .is("invitations.revoked_at", null)
    .order("sent_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(1000);
  if (error) throw error;
  const latest = new Map<string, EmailDeliveryStatus>();
  for (const row of (data ?? []) as unknown as {
    invitation_id: string;
    status: EmailDeliveryStatus;
  }[]) {
    if (!latest.has(row.invitation_id)) latest.set(row.invitation_id, row.status);
  }
  const lost: readonly EmailDeliveryStatus[] = EMAIL_RESULTS["not-delivered"];
  return [...latest.values()].filter((status) => lost.includes(status)).length;
}
