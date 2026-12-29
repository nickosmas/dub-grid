import { z } from "zod";
import type { NextRequest } from "next/server";
import { writeGridmasterAuditLog } from "@/app/api/gridmaster/_lib/audit";
import { NOTE_LIMIT, type NoteInput } from "@/features/gridmaster/notes";
import type { StoredNote } from "@/features/gridmaster/server/notes";
import { getServiceClient } from "@/lib/supabase-service";

export const noteInputSchema = z.object({
  body: z.string().trim().min(1).max(NOTE_LIMIT),
  followUp: z.object({ assignedTo: z.guid().toLowerCase(), dueOn: z.iso.date() }).nullable(),
}) satisfies z.ZodType<NoteInput>;

/** What was done to a note, never what it says: the note may be erased, and the log can't be. */
export function logNote(
  request: NextRequest,
  actor: { id: string; email?: string },
  action: "added" | "changed" | "finished" | "deleted",
  note: StoredNote,
): Promise<void> {
  return writeGridmasterAuditLog({
    serviceClient: getServiceClient(),
    actor,
    action: `platform_note.${action}`,
    resourceType: note.org_id ? "organization" : "user",
    resourceId: note.org_id ?? note.user_id,
    details: note.org_id
      ? { organizationName: note.organizations?.name ?? "an organization" }
      : { targetUserId: note.user_id },
    request,
  });
}
