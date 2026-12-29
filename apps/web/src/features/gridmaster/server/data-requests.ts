import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { rejectDeletedAccountTokens } from "@/features/account/server/account-deletion";
import { scheduleAccountDeletedNotice } from "@/features/account/server/account-deleted-notice";
import { forgetEmail } from "@/features/account/server/forget-email";
import { isPlatformTeamAccount } from "@/lib/platform-team";
import { fetchAllRows } from "@/lib/db/shared";
import type { DataRequest, DataRequestKind } from "../data-requests";
import { readDeletedAccount } from "./deleted-accounts";

const COLUMNS =
  "id, kind, user_id, name, email, requested_on, due_on, opened_by, copied_at, status, closed_at, closed_by, note";

type Row = Record<string, unknown>;

function toDataRequest(row: Row): DataRequest {
  return {
    id: row.id as string,
    kind: row.kind as DataRequestKind,
    userId: row.user_id as string,
    name: (row.name as string | null) ?? null,
    email: (row.email as string | null) ?? null,
    requestedOn: row.requested_on as string,
    dueOn: row.due_on as string,
    openedBy: row.opened_by as string,
    copiedAt: (row.copied_at as string | null) ?? null,
    status: row.status as DataRequest["status"],
    closedAt: (row.closed_at as string | null) ?? null,
    closedBy: (row.closed_by as string | null) ?? null,
    note: (row.note as string | null) ?? null,
  };
}

/** One person's requests, or every open one, the soonest due first. */
export async function listDataRequests(
  db: SupabaseClient,
  userId?: string,
): Promise<DataRequest[]> {
  const rows = await fetchAllRows<Row>((from, to) => {
    const query = db.from("data_requests").select(COLUMNS);
    return (userId ? query.eq("user_id", userId) : query.eq("status", "open"))
      .order("due_on", { ascending: !userId })
      .order("id")
      .range(from, to);
  });
  return rows.map(toDataRequest);
}

export async function readOpenDataRequest(
  db: SupabaseClient,
  id: string,
): Promise<DataRequest | null> {
  const { data, error } = await db
    .from("data_requests")
    .select(COLUMNS)
    .eq("id", id)
    .eq("status", "open")
    .maybeSingle();
  if (error) throw error;
  return data ? toDataRequest(data) : null;
}

/** Who a request can be about: someone with an account, or whose account was deleted. */
export async function readRequestSubject(
  db: SupabaseClient,
  userId: string,
): Promise<{ email: string | null; name: string | null; employeeIds: string[] } | null> {
  const { data, error } = await db.auth.admin.getUserById(userId);
  if (error && error.status !== 404) throw error;
  if (data?.user) {
    const profile = await db
      .from("profiles")
      .select("first_name, last_name")
      .eq("id", userId)
      .maybeSingle();
    if (profile.error) throw profile.error;
    const name = [profile.data?.first_name, profile.data?.last_name].filter(Boolean).join(" ");
    return { email: data.user.email?.toLowerCase() ?? null, name: name || null, employeeIds: [] };
  }
  const gone = await readDeletedAccount(db, userId);
  if (!gone) return null;
  return {
    email: gone.email,
    name: [gone.firstName, gone.lastName].filter(Boolean).join(" ") || null,
    employeeIds: gone.organizations.flatMap(({ employeeId }) => (employeeId ? [employeeId] : [])),
  };
}

/** Returns null when they already have an open request of that kind. */
export async function openDataRequest(
  db: SupabaseClient,
  request: {
    kind: DataRequestKind;
    userId: string;
    requestedOn: string;
    openedBy: string;
    email: string | null;
    name: string | null;
  },
): Promise<DataRequest | null> {
  const { data, error } = await db
    .from("data_requests")
    .insert({
      kind: request.kind,
      user_id: request.userId,
      requested_on: request.requestedOn,
      opened_by: request.openedBy,
      email: request.email,
      name: request.name,
    })
    .select(COLUMNS)
    .single();
  if (error?.code === "23505") return null;
  if (error) throw error;
  return toDataRequest(data);
}

export async function markDataRequestCopied(db: SupabaseClient, id: string): Promise<void> {
  const { error } = await db
    .from("data_requests")
    .update({ copied_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw error;
}

/** False when someone else closed it first. */
export async function closeDataRequest(
  db: SupabaseClient,
  id: string,
  close: { status: "done" | "refused"; closedBy: string; note: string | null },
): Promise<boolean> {
  const { data, error } = await db
    .from("data_requests")
    .update({
      status: close.status,
      closed_by: close.closedBy,
      closed_at: new Date().toISOString(),
      note: close.note,
    })
    .eq("id", id)
    .eq("status", "open")
    .select("id");
  if (error) throw error;
  return (data ?? []).length > 0;
}

/**
 * Why someone's data can't be erased yet, in words to show, or null when it can.
 * Someone an organization still schedules is that organization's to remove first.
 */
export async function refuseErasure(
  db: SupabaseClient,
  request: DataRequest,
): Promise<string | null> {
  if (await isPlatformTeamAccount(db, request.userId)) {
    return "They're on the DubGrid team. Remove them from the team first.";
  }
  const copy = (await listDataRequests(db, request.userId)).some(
    ({ kind, status }) => kind === "copy" && status === "open",
  );
  if (copy)
    return "They also asked for a copy of their data. Send it and close that request first.";

  // eslint-disable-next-line design/no-raw-tenant-query -- a person's memberships in every organization
  const memberships = await db
    .from("organization_memberships")
    .select("organizations!inner(name, workspace_kind)")
    .eq("organizations.workspace_kind", "real")
    .eq("user_id", request.userId)
    .is("archived_at", null);
  if (memberships.error) throw memberships.error;
  // eslint-disable-next-line design/no-raw-tenant-query -- a person's staff records in every organization
  const staff = await db
    .from("employees")
    .select("organizations!inner(name, workspace_kind)")
    .eq("organizations.workspace_kind", "real")
    .eq("user_id", request.userId)
    .is("archived_at", null)
    .neq("status", "removed");
  if (staff.error) throw staff.error;
  const names = [...(memberships.data ?? []), ...(staff.data ?? [])].map(
    (row) => (row.organizations as unknown as { name: string }).name,
  );
  const places = [...new Set(names)];
  if (places.length === 0) return null;
  return `They're still at ${places.join(", ")}. ${places.length === 1 ? "It has" : "They have"} to offboard them first.`;
}

/**
 * Erases someone's data and deletes their account. Every step can run again, so
 * a request that failed partway stays open and is finished by trying again.
 */
export async function erasePerson(
  db: SupabaseClient,
  request: DataRequest,
  closedBy: string,
): Promise<{ incomplete: boolean }> {
  const { userId, email } = request;
  const { data, error } = await db.auth.admin.getUserById(userId);
  if (error && error.status !== 404) throw error;
  const hasAccount = Boolean(data?.user);
  if (hasAccount) {
    const profile = await db
      .from("profiles")
      .select("terminated_at")
      .eq("id", userId)
      .maybeSingle();
    if (profile.error) throw profile.error;
    if (profile.data?.terminated_at) {
      // Its record is what keeps a terminated person's email blocked.
      const kept = await db.rpc("keep_deleted_account", {
        p_user_id: userId,
        p_actor_id: closedBy,
        p_reason: "Asked for their data to be deleted",
      });
      if (kept.error) throw kept.error;
    }
    const erased = await db.rpc("gdpr_erase_user_data", { p_user_id: userId });
    if (erased.error) throw erased.error;
    const removed = await db.auth.admin.deleteUser(userId);
    if (removed.error) throw removed.error;
    await rejectDeletedAccountTokens(userId, "data-request-erasure");
    scheduleAccountDeletedNotice(data?.user?.email ?? email);
  }
  const leftover = await db.rpc("erase_deleted_account", { p_user_id: userId });
  if (leftover.error) throw leftover.error;
  const { failed } = await forgetEmail(db, data?.user?.email ?? email, "data-request-erasure");
  // Its email is needed to finish, so the request stays open until all of it is gone.
  if (failed) return { incomplete: true };

  const blanked = await db
    .from("data_requests")
    .update({ name: null, email: null })
    .eq("user_id", userId);
  if (blanked.error) throw blanked.error;
  await closeDataRequest(db, request.id, { status: "done", closedBy, note: null });
  return { incomplete: false };
}
