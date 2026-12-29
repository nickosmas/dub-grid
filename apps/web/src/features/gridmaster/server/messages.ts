import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAccountNames } from "@/lib/db/deleted-accounts";
import {
  audiencesOf,
  type MessageAudience,
  type MessageInput,
  type PlatformMessage,
  type ShownMessage,
} from "../messages";

const LISTED = 200;
const COLUMNS =
  "id, body, audience, every_organization, created_by, created_at, ends_at, stopped_at, platform_message_organizations(organizations(id, name))";

interface StoredMessage {
  id: string;
  body: string;
  audience: MessageAudience;
  every_organization: boolean;
  created_by: string;
  created_at: string;
  ends_at: string;
  stopped_at: string | null;
  platform_message_organizations: { organizations: { id: string; name: string } }[];
}

function toMessage(row: StoredMessage, sentBy: string): PlatformMessage {
  return {
    id: row.id,
    body: row.body,
    audience: row.audience,
    organizations: row.every_organization
      ? null
      : row.platform_message_organizations
          .map(({ organizations }) => organizations)
          .sort((a, b) => a.name.localeCompare(b.name)),
    sentBy: { id: row.created_by, name: sentBy },
    sentAt: row.created_at,
    endsAt: row.ends_at,
    stoppedAt: row.stopped_at,
  };
}

/** The latest messages sent, newest first, the ones that ended included. */
export async function listMessages(db: SupabaseClient): Promise<PlatformMessage[]> {
  const { data, error } = await db
    .from("platform_messages")
    .select(COLUMNS)
    .order("created_at", { ascending: false })
    .limit(LISTED)
    .overrideTypes<StoredMessage[], { merge: false }>();
  if (error) throw error;
  const names = new Map(
    (await fetchAccountNames(db, [...new Set(data.map((row) => row.created_by))])).map((row) => [
      row.id,
      [row.first_name, row.last_name].filter(Boolean).join(" "),
    ]),
  );
  return data.map((row) => toMessage(row, names.get(row.created_by) || "A former team member"));
}

/** Sends a message, and names the organizations it went to for the activity log. */
export async function sendMessage(
  db: SupabaseClient,
  { body, audience, orgIds, endsAt }: MessageInput,
  sentBy: string,
): Promise<{ id: string; organizations: string[] | null }> {
  const sent = await db.rpc("send_platform_message", {
    p_body: body,
    p_audience: audience,
    p_org_ids: orgIds,
    p_ends_at: endsAt,
    p_sent_by: sentBy,
  });
  if (sent.error) throw sent.error;
  if (!orgIds) return { id: sent.data as string, organizations: null };
  const named = await db.from("organizations").select("name").in("id", orgIds).order("name");
  if (named.error) throw named.error;
  return { id: sent.data as string, organizations: named.data.map(({ name }) => name as string) };
}

/** Takes a message down everywhere. Null when it had already ended. */
export async function stopMessage(
  db: SupabaseClient,
  id: string,
  stoppedBy: string,
): Promise<{ body: string } | null> {
  const now = new Date().toISOString();
  const { data, error } = await db
    .from("platform_messages")
    .update({ stopped_at: now, stopped_by: stoppedBy })
    .eq("id", id)
    .is("stopped_at", null)
    .gt("ends_at", now)
    .select("body")
    .maybeSingle();
  if (error) throw error;
  return data as { body: string } | null;
}

/** What someone in an organization is shown now, newest first. */
export async function readShownMessages(
  db: SupabaseClient,
  { orgId, orgRole }: { orgId: string; orgRole: unknown },
): Promise<ShownMessage[]> {
  const { data, error } = await db
    .from("platform_messages")
    .select("id, body, every_organization, platform_message_organizations(org_id)")
    .is("stopped_at", null)
    .gt("ends_at", new Date().toISOString())
    .in("audience", audiencesOf(orgRole))
    .eq("platform_message_organizations.org_id", orgId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data
    .filter((row) => row.every_organization || row.platform_message_organizations.length > 0)
    .map(({ id, body }) => ({ id: id as string, body: body as string }));
}
