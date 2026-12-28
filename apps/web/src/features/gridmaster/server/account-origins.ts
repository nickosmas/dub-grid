import type { SupabaseClient } from "@supabase/supabase-js";

export interface AccountOrigin {
  /** Held a role on the DubGrid team, and holds none now. */
  formerTeam: boolean;
  /** The organization that last invited them. */
  invitedTo: { orgId: string; orgName: string } | null;
}

/** Ids and addresses go in the request's address, which has a length limit. */
const BATCH = 100;

interface InvitationRow {
  email: string;
  org_id: string;
  organizations: { name: string };
}

/** Where accounts that never belonged to an organization came from. */
export async function loadAccountOrigins(
  client: Pick<SupabaseClient, "from">,
  accounts: readonly { id: string; email: string | null }[],
): Promise<Map<string, AccountOrigin>> {
  const origins = new Map<string, AccountOrigin>();
  for (let start = 0; start < accounts.length; start += BATCH) {
    const batch = accounts.slice(start, start + BATCH);
    const ids = batch.map(({ id }) => id);
    const emails = batch.flatMap(({ email }) => (email ? [email.toLowerCase()] : []));
    const [roles, changes, invitations] = await Promise.all([
      client.from("platform_role_assignments").select("user_id").in("user_id", ids),
      // Owners and Administrators leave no assignment behind, only these.
      client
        .from("audit_log")
        .select("resource_id")
        .in("action", ["gridmaster_team.removed", "gridmaster_account.demoted"])
        .in("resource_id", ids),
      client
        .from("invitations")
        .select("email, org_id, organizations!inner(name)")
        .in("email", emails)
        .eq("organizations.workspace_kind", "real")
        .order("created_at", { ascending: false })
        .returns<InvitationRow[]>(),
    ]);
    const error = roles.error ?? changes.error ?? invitations.error;
    if (error) throw error;
    const team = new Set([
      ...(roles.data ?? []).map((row) => row.user_id as string),
      ...(changes.data ?? []).map((row) => row.resource_id as string),
    ]);
    for (const { id, email } of batch) {
      // Newest first, so the first match is the latest invitation.
      const invitation = (invitations.data ?? []).find(
        (row) => row.email.toLowerCase() === email?.toLowerCase(),
      );
      origins.set(id, {
        formerTeam: team.has(id),
        invitedTo: invitation
          ? { orgId: invitation.org_id, orgName: invitation.organizations.name }
          : null,
      });
    }
  }
  return origins;
}
