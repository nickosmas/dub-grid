import "server-only";

import {
  isGridmasterAccess,
  isPlatformStaffRole,
  type PlatformAccess,
  type PlatformTeamRole,
} from "@dubgrid/authz";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAccountNames } from "@/lib/db/deleted-accounts";
import { fetchAllRows } from "@/lib/db/shared";
import {
  canUseNotes,
  noteRights,
  type FollowUp,
  type NoteAbout,
  type NoteInput,
  type NotesPage,
  type TeamName,
} from "../notes";

const COLUMNS =
  "id, org_id, user_id, body, created_by, created_at, assigned_to, due_on, done_at, organizations(name)";

export interface StoredNote {
  id: string;
  org_id: string | null;
  user_id: string | null;
  body: string;
  created_by: string;
  created_at: string;
  assigned_to: string | null;
  due_on: string | null;
  done_at: string | null;
  organizations: { name: string } | null;
}

interface Viewer {
  id: string;
  access: PlatformAccess;
}

export const kindOf = (note: Pick<StoredNote, "org_id">) =>
  note.org_id ? ("organization" as const) : ("person" as const);

async function namesOf(db: SupabaseClient, ids: (string | null)[]): Promise<Map<string, string>> {
  const wanted = [...new Set(ids.filter((id) => id !== null))];
  const rows = await fetchAccountNames(db, wanted);
  return new Map(
    rows.map((row) => [row.id, [row.first_name, row.last_name].filter(Boolean).join(" ")]),
  );
}

/** Everyone who can sign in to the portal now, with what they hold. */
async function readTeam(db: SupabaseClient): Promise<Map<string, PlatformAccess>> {
  const [leads, assignments] = await Promise.all([
    db.from("platform_leads").select("user_id, role"),
    db.from("platform_role_assignments").select("user_id, role").is("revoked_at", null),
  ]);
  if (leads.error) throw leads.error;
  if (assignments.error) throw assignments.error;
  const held = new Map<string, PlatformTeamRole[]>();
  for (const { user_id, role } of assignments.data ?? []) {
    if (isPlatformStaffRole(role)) held.set(user_id, [...(held.get(user_id) ?? []), role]);
  }
  for (const { user_id, role } of leads.data ?? []) held.set(user_id, [role as PlatformTeamRole]);
  if (held.size === 0) return held;

  const usable = await db
    .from("profiles")
    .select("id")
    .in("id", [...held.keys()])
    .is("deactivated_at", null)
    .is("terminated_at", null)
    .is("scheduled_deletion_at", null);
  if (usable.error) throw usable.error;
  const active = new Set((usable.data ?? []).map(({ id }) => id as string));
  return new Map([...held].filter(([id]) => active.has(id)));
}

export async function listNotes(
  db: SupabaseClient,
  about: NoteAbout,
  viewer: Viewer,
): Promise<NotesPage> {
  const [column, id] =
    "orgId" in about ? (["org_id", about.orgId] as const) : (["user_id", about.userId] as const);
  const [rows, team] = await Promise.all([
    fetchAllRows<StoredNote>((from, to) =>
      db
        .from("platform_notes")
        .select(COLUMNS)
        .eq(column, id)
        .order("created_at", { ascending: false })
        .order("id")
        .range(from, to)
        .overrideTypes<StoredNote[], { merge: false }>(),
    ),
    readTeam(db),
  ]);
  const kind = "orgId" in about ? "organization" : "person";
  const able = [...team]
    .filter(([, access]) => canUseNotes(access, kind))
    .map(([member]) => member);
  const names = await namesOf(db, [
    ...able,
    ...rows.flatMap((row) => [row.created_by, row.assigned_to]),
  ]);
  const named = (member: string): TeamName => ({
    id: member,
    name: names.get(member) || "Former team member",
  });
  return {
    notes: rows.map((row) => ({
      id: row.id,
      body: row.body,
      createdAt: row.created_at,
      createdBy: named(row.created_by),
      followUp:
        row.assigned_to && row.due_on
          ? { assignedTo: named(row.assigned_to), dueOn: row.due_on, doneAt: row.done_at }
          : null,
      ...noteRights(viewer, { createdBy: row.created_by, assignedTo: row.assigned_to }),
    })),
    team: able.map(named).sort((left, right) => left.name.localeCompare(right.name)),
  };
}

/**
 * What the viewer has to follow up. An Owner or Administrator also gets what
 * was left by someone who can no longer open it, so nothing is dropped.
 */
export async function listFollowUps(db: SupabaseClient, viewer: Viewer): Promise<FollowUp[]> {
  const leads = isGridmasterAccess(viewer.access);
  const rows = await fetchAllRows<StoredNote>((from, to) => {
    const open = db
      .from("platform_notes")
      .select(COLUMNS)
      .not("due_on", "is", null)
      .is("done_at", null);
    return (leads ? open : open.eq("assigned_to", viewer.id))
      .order("due_on")
      .order("id")
      .range(from, to)
      .overrideTypes<StoredNote[], { merge: false }>();
  });
  const team = leads ? await readTeam(db) : new Map<string, PlatformAccess>();
  const isLeft = (row: StoredNote) =>
    row.assigned_to !== viewer.id && !canUseNotes(team.get(row.assigned_to!) ?? [], kindOf(row));
  const shown = rows.filter((row) =>
    row.assigned_to === viewer.id ? canUseNotes(viewer.access, kindOf(row)) : isLeft(row),
  );
  const names = await namesOf(
    db,
    shown.flatMap((row) => [row.user_id, row.assigned_to]),
  );
  return shown.map((row) => ({
    id: row.id,
    body: row.body,
    dueOn: row.due_on!,
    about: row.org_id ? { orgId: row.org_id } : { userId: row.user_id! },
    aboutName: row.organizations?.name ?? (names.get(row.user_id ?? "") || "Unnamed person"),
    leftBy: isLeft(row) ? names.get(row.assigned_to!) || "Former team member" : null,
  }));
}

/** Whether a follow-up can go to this person: on the team, and able to open the note. */
export async function canFollowUp(
  db: SupabaseClient,
  userId: string,
  kind: "organization" | "person",
): Promise<boolean> {
  return canUseNotes((await readTeam(db)).get(userId) ?? [], kind);
}

export async function readNote(db: SupabaseClient, id: string): Promise<StoredNote | null> {
  const { data, error } = await db
    .from("platform_notes")
    .select(COLUMNS)
    .eq("id", id)
    .maybeSingle()
    .overrideTypes<StoredNote, { merge: false }>();
  if (error) throw error;
  return data;
}

const followUpColumns = ({ followUp }: NoteInput) => ({
  assigned_to: followUp?.assignedTo ?? null,
  due_on: followUp?.dueOn ?? null,
});

export async function addNote(
  db: SupabaseClient,
  about: NoteAbout,
  note: NoteInput,
  createdBy: string,
): Promise<StoredNote> {
  const { data, error } = await db
    .from("platform_notes")
    .insert({
      org_id: "orgId" in about ? about.orgId : null,
      user_id: "userId" in about ? about.userId : null,
      body: note.body,
      created_by: createdBy,
      ...followUpColumns(note),
    })
    .select(COLUMNS)
    .single()
    .overrideTypes<StoredNote, { merge: false }>();
  if (error) throw error;
  return data;
}

/** A follow-up that was done and gets a new date or person is open again. */
export async function changeNote(
  db: SupabaseClient,
  before: StoredNote,
  note: NoteInput,
): Promise<void> {
  const next = followUpColumns(note);
  const moved = next.assigned_to !== before.assigned_to || next.due_on !== before.due_on;
  const { error } = await db
    .from("platform_notes")
    .update({ body: note.body, ...next, ...(moved ? { done_at: null, done_by: null } : {}) })
    .eq("id", before.id);
  if (error) throw error;
}

/** False when it was already done, or is only a note. */
export async function finishFollowUp(
  db: SupabaseClient,
  id: string,
  doneBy: string,
): Promise<boolean> {
  const { data, error } = await db
    .from("platform_notes")
    .update({ done_at: new Date().toISOString(), done_by: doneBy })
    .eq("id", id)
    .not("due_on", "is", null)
    .is("done_at", null)
    .select("id");
  if (error) throw error;
  return (data ?? []).length > 0;
}

export async function deleteNote(db: SupabaseClient, id: string): Promise<void> {
  const { error } = await db.from("platform_notes").delete().eq("id", id);
  if (error) throw error;
}
