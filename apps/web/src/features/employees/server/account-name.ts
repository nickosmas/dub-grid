import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { belongsElsewhere } from "./shared-membership";

export const SHARED_ACCOUNT_NAME_MESSAGE =
  "They belong to another organization too, so only they can change their name.";

/**
 * A manager's rename of a staff record. The record is the organization's own;
 * the account name (emails, My profile, activity-log names) is the person's,
 * so it follows only while this is their one organization (owner, 2026-12-02;
 * F-209). Returns whether the account name changed.
 */
export async function mirrorManagerRenameToAccount(
  serviceClient: SupabaseClient,
  input: { userId: string | null; orgId: string; firstName: string; lastName: string },
): Promise<boolean> {
  if (!input.userId) return false;
  if (await belongsElsewhere(serviceClient, input.userId, input.orgId)) return false;
  const { error } = await serviceClient
    .from("profiles")
    .update({
      first_name: input.firstName,
      last_name: input.lastName,
      updated_at: new Date().toISOString(),
    })
    .eq("id", input.userId);
  if (error) throw error;
  return true;
}
