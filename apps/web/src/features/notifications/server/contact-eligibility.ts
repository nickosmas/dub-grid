import { orgDb } from "@/lib/db/org-db";
import type { SupabaseClient } from "@supabase/supabase-js";
import logger from "@/lib/logger";
import { readPlatformLeadIds } from "@/lib/platform-team";

/** What decides whether a person can still sign in, read as the JWT hook reads it. */
export interface ContactFacts {
  /** Null when the account has no profile. */
  account: { platformRole: string | null; disabled: boolean } | null;
  /** An unarchived membership in the organization the alert is about. */
  membership: boolean;
  /** Their employee row in that organization, when they have one. */
  employee: { status: string | null; suspended: boolean } | null;
  /** The organization is a Test Sandbox. */
  sandbox: boolean;
}

export interface ContactChannels {
  inApp: boolean;
  push: boolean;
  email: boolean;
}

const ALL: ContactChannels = { inApp: true, push: true, email: true };
const NONE: ContactChannels = { inApp: false, push: false, email: false };

/**
 * Push and email reach only someone who can still sign in to the organization
 * an alert is about (item 51j). A Suspended person's alerts still collect in
 * the app for when they're reinstated; nothing at all is written for someone
 * who can't come back without a Restore or a Gridmaster. `facts` is null when
 * they couldn't be read: the alert is kept and nothing goes out. Practice in a
 * Test Sandbox shows its alerts in the sandbox and never leaves it.
 */
export function contactChannels(
  facts: ContactFacts | null,
  scope: { orgScoped: boolean },
): ContactChannels {
  if (!facts) return { inApp: true, push: false, email: false };
  if (!facts.account || facts.account.disabled) return NONE;
  if (!scope.orgScoped) return ALL;
  if (facts.sandbox) return { inApp: true, push: false, email: false };
  if (facts.account.platformRole === "gridmaster") return ALL;
  if (!facts.membership || facts.employee?.status === "removed") return NONE;
  if (facts.employee?.suspended) return { inApp: true, push: false, email: false };
  return ALL;
}

/** Reads the facts for `orgId`, or only the account's when it is null. */
export async function loadContactFacts(
  db: SupabaseClient,
  userId: string,
  orgId: string | null,
): Promise<ContactFacts | null> {
  const [profile, membership, employee, organization, lead] = await Promise.all([
    db.from("profiles").select("deactivated_at, terminated_at").eq("id", userId).maybeSingle(),
    orgId
      ? orgDb(db, orgId)
          .query("organization_memberships", (rows) => rows.select("user_id"))
          .eq("user_id", userId)
          .is("archived_at", null)
          .maybeSingle()
      : null,
    orgId
      ? orgDb(db, orgId)
          .query("employees", (rows) => rows.select("status, suspended_at"))
          .eq("user_id", userId)
          .maybeSingle()
      : null,
    orgId ? db.from("organizations").select("workspace_kind").eq("id", orgId).maybeSingle() : null,
    db.from("platform_leads").select("role").eq("user_id", userId).maybeSingle(),
  ]);

  const error =
    profile.error ?? membership?.error ?? employee?.error ?? organization?.error ?? lead.error;
  if (error) {
    logger.error({ error, userId, orgId }, "Couldn't read whether an alert's reader can sign in");
    return null;
  }

  const profileRow = profile.data as {
    deactivated_at: string | null;
    terminated_at: string | null;
  } | null;
  const employeeRow = employee?.data as {
    status: string | null;
    suspended_at: string | null;
  } | null;
  return {
    account: profileRow
      ? {
          platformRole: lead.data ? "gridmaster" : "none",
          disabled: profileRow.deactivated_at != null || profileRow.terminated_at != null,
        }
      : null,
    membership: membership?.data != null,
    employee: employeeRow
      ? { status: employeeRow.status, suspended: employeeRow.suspended_at != null }
      : null,
    sandbox: organization?.data?.workspace_kind === "sandbox",
  };
}

/** Ids per `.in()` filter, so a large organization's list stays well inside a URL. */
const IDS_PER_QUERY = 150;

export function chunkIds<T>(items: T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += IDS_PER_QUERY) out.push(items.slice(i, i + IDS_PER_QUERY));
  return out;
}

/**
 * `loadContactFacts` for many people in one organization, one query per table
 * rather than three per person (F-146). Someone with no profile row reads as
 * `account: null`, as they do one at a time. Null when any read failed.
 */
export async function loadContactFactsForUsers(
  db: SupabaseClient,
  userIds: string[],
  orgId: string,
): Promise<Map<string, ContactFacts> | null> {
  try {
    const { data: organization, error: organizationError } = await db
      .from("organizations")
      .select("workspace_kind")
      .eq("id", orgId)
      .maybeSingle();
    if (organizationError) throw organizationError;
    const sandbox = organization?.workspace_kind === "sandbox";
    const pages = await Promise.all(
      chunkIds(userIds).map(async (ids) => {
        const [profiles, memberships, employees, leads] = await Promise.all([
          db.from("profiles").select("id, deactivated_at, terminated_at").in("id", ids),
          orgDb(db, orgId)
            .query("organization_memberships", (rows) => rows.select("user_id"))
            .in("user_id", ids)
            .is("archived_at", null),
          orgDb(db, orgId)
            .query("employees", (rows) => rows.select("user_id, status, suspended_at"))
            .in("user_id", ids),
          readPlatformLeadIds(db, ids),
        ]);
        const error = profiles.error ?? memberships.error ?? employees.error;
        if (error) throw error;
        return {
          leads,
          profiles: (profiles.data ?? []) as {
            id: string;
            deactivated_at: string | null;
            terminated_at: string | null;
          }[],
          members: (memberships.data ?? []) as { user_id: string }[],
          employees: (employees.data ?? []) as {
            user_id: string;
            status: string | null;
            suspended_at: string | null;
          }[],
        };
      }),
    );

    const facts = new Map<string, ContactFacts>(
      userIds.map((id) => [id, { account: null, membership: false, employee: null, sandbox }]),
    );
    for (const page of pages) {
      for (const row of page.profiles) {
        facts.get(row.id)!.account = {
          platformRole: page.leads.has(row.id) ? "gridmaster" : "none",
          disabled: row.deactivated_at != null || row.terminated_at != null,
        };
      }
      for (const row of page.members) facts.get(row.user_id)!.membership = true;
      for (const row of page.employees) {
        facts.get(row.user_id)!.employee = {
          status: row.status,
          suspended: row.suspended_at != null,
        };
      }
    }
    return facts;
  } catch (error) {
    logger.error({ error, orgId }, "Couldn't read whether alerts' readers can sign in");
    return null;
  }
}
