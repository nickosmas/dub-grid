import { isGridmasterAccess, platformRoleCan, type PlatformAccess } from "@dubgrid/authz";

export type NoteAbout = { orgId: string } | { userId: string };

export const NOTE_LIMIT = 2000;

export interface NoteInput {
  body: string;
  /** Who follows it up and by when, or null for a note that is only read. */
  followUp: { assignedTo: string; dueOn: string } | null;
}

export interface TeamName {
  id: string;
  name: string;
}

export interface PlatformNote {
  id: string;
  body: string;
  createdAt: string;
  createdBy: TeamName;
  followUp: { assignedTo: TeamName; dueOn: string; doneAt: string | null } | null;
  /** Whether the viewer may change it, and delete it. */
  canChange: boolean;
  canDelete: boolean;
}

export interface NotesPage {
  notes: PlatformNote[];
  /** Who a follow-up can be given to. */
  team: TeamName[];
}

export interface FollowUp {
  id: string;
  body: string;
  dueOn: string;
  about: NoteAbout;
  aboutName: string;
  /** Set when it belonged to someone who can no longer do it. */
  leftBy: string | null;
}

/** A note is as private as the page it is on. */
export function canUseNotes(access: PlatformAccess, about: "organization" | "person"): boolean {
  if (!platformRoleCan(access, "notes.use")) return false;
  if (about === "person") return platformRoleCan(access, "people.lookup");
  return (["organizations.lookup", "billing.read"] as const).some((permission) =>
    platformRoleCan(access, permission),
  );
}

/** Whoever wrote it or leads the team may delete it. Whoever has it may also change it. */
export function noteRights(
  viewer: { id: string; access: PlatformAccess },
  note: { createdBy: string; assignedTo: string | null },
): { canChange: boolean; canDelete: boolean } {
  const canDelete = note.createdBy === viewer.id || isGridmasterAccess(viewer.access);
  return { canChange: canDelete || note.assignedTo === viewer.id, canDelete };
}
