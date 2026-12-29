import type { SupabaseClient } from "@supabase/supabase-js";
import { chunkIds } from "./id-chunks";

type Db = Pick<SupabaseClient, "from">;

/** Stops sending to tokens Expo says no longer reach a device. */
export async function disableMobilePushTokens(serviceClient: Db, tokens: string[]): Promise<void> {
  for (const chunk of chunkIds(tokens)) {
    const { error } = await serviceClient
      .from("mobile_device_tokens")
      .update({ disabled_at: new Date().toISOString() })
      .in("expo_push_token", chunk)
      .is("disabled_at", null);
    if (error) throw error;
  }
}

/** Keeps each ticket until its receipt is read (migration 169). */
export async function recordMobilePushTickets(
  serviceClient: Db,
  tickets: Array<{ ticketId: string; token: string }>,
): Promise<void> {
  if (tickets.length === 0) return;
  const { error } = await serviceClient.from("mobile_push_tickets").upsert(
    tickets.map((ticket) => ({ ticket_id: ticket.ticketId, expo_push_token: ticket.token })),
    { onConflict: "ticket_id", ignoreDuplicates: true },
  );
  if (error) throw error;
}

/** Tickets sent before `sentBefore`, oldest first. */
export async function fetchDueMobilePushTickets(
  serviceClient: Db,
  sentBefore: string,
  limit: number,
): Promise<Array<{ ticketId: string; token: string; createdAt: string }>> {
  const { data, error } = await serviceClient
    .from("mobile_push_tickets")
    .select("ticket_id, expo_push_token, created_at")
    .lt("created_at", sentBefore)
    .order("created_at", { ascending: true })
    .limit(limit);
  if (error) throw error;
  return (
    (data ?? []) as Array<{ ticket_id: string; expo_push_token: string; created_at: string }>
  ).map((row) => ({
    ticketId: row.ticket_id,
    token: row.expo_push_token,
    createdAt: row.created_at,
  }));
}

export async function deleteMobilePushTickets(
  serviceClient: Db,
  ticketIds: string[],
): Promise<void> {
  for (const chunk of chunkIds(ticketIds)) {
    const { error } = await serviceClient
      .from("mobile_push_tickets")
      .delete()
      .in("ticket_id", chunk);
    if (error) throw error;
  }
}
