import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type { PlatformAccess } from "@dubgrid/authz";
import { API_ERRORS } from "@dubgrid/client-errors";
import { logNote, noteInputSchema } from "@/app/api/gridmaster/_lib/notes";
import { canUseNotes, noteRights } from "@/features/gridmaster/notes";
import {
  canFollowUp,
  changeNote,
  deleteNote,
  finishFollowUp,
  kindOf,
  readNote,
} from "@/features/gridmaster/server/notes";
import { platformForbiddenResponse, requirePlatformPermission } from "@/lib/api-auth";
import { validateCsrfOrigin } from "@/lib/csrf";
import logger from "@/lib/logger";
import { getServiceClient } from "@/lib/supabase-service";

type Context = { params: Promise<{ noteId: string }> };

/** The caller and the note, once they may open the page it is on. */
async function openNote(auth: { user: { id: string }; access: PlatformAccess }, context: Context) {
  const id = z.guid().safeParse((await context.params).noteId);
  if (!id.success) {
    return { response: NextResponse.json({ error: API_ERRORS.INVALID_INPUT }, { status: 400 }) };
  }
  const note = await readNote(getServiceClient(), id.data);
  if (!note) {
    return {
      response: NextResponse.json(
        { error: "That note was deleted. Refresh to see what's left." },
        { status: 404 },
      ),
    };
  }
  if (!canUseNotes(auth.access, kindOf(note))) return { response: platformForbiddenResponse() };
  const rights = noteRights(
    { id: auth.user.id, access: auth.access },
    { createdBy: note.created_by, assignedTo: note.assigned_to },
  );
  return { note, rights };
}

function failed(error: unknown, doing: string) {
  logger.error({ error }, `Failed to ${doing}`);
  return NextResponse.json({ error: "Couldn't save that. Try again." }, { status: 500 });
}

/** PUT: changes what a note says, or who follows it up and when. */
export async function PUT(req: NextRequest, context: Context) {
  const csrfError = validateCsrfOrigin(req);
  if (csrfError) return csrfError;
  const auth = await requirePlatformPermission(req, "notes.use");
  if ("response" in auth) return auth.response;
  try {
    const opened = await openNote(auth, context);
    if (opened.response) return opened.response;
    const { note, rights } = opened;
    if (!rights.canChange) return platformForbiddenResponse();
    const input = noteInputSchema.safeParse(await req.json().catch(() => null));
    if (!input.success) {
      return NextResponse.json({ error: API_ERRORS.INVALID_INPUT }, { status: 400 });
    }
    const db = getServiceClient();
    const holder = input.data.followUp?.assignedTo;
    if (holder && holder !== note.assigned_to && !(await canFollowUp(db, holder, kindOf(note)))) {
      return NextResponse.json(
        { error: "They can't open this page. Choose someone else." },
        { status: 409 },
      );
    }
    await changeNote(db, note, input.data);
    await logNote(req, auth.user, "changed", note);
    return NextResponse.json({ success: true });
  } catch (error) {
    return failed(error, "change a private note");
  }
}

/** PATCH: marks a follow-up done. */
export async function PATCH(req: NextRequest, context: Context) {
  const csrfError = validateCsrfOrigin(req);
  if (csrfError) return csrfError;
  const auth = await requirePlatformPermission(req, "notes.use");
  if ("response" in auth) return auth.response;
  try {
    const opened = await openNote(auth, context);
    if (opened.response) return opened.response;
    const { note } = opened;
    if (await finishFollowUp(getServiceClient(), note.id, auth.user.id)) {
      await logNote(req, auth.user, "finished", note);
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    return failed(error, "finish a follow-up");
  }
}

/** DELETE: removes a note for good. */
export async function DELETE(req: NextRequest, context: Context) {
  const csrfError = validateCsrfOrigin(req);
  if (csrfError) return csrfError;
  const auth = await requirePlatformPermission(req, "notes.use");
  if ("response" in auth) return auth.response;
  try {
    const opened = await openNote(auth, context);
    if (opened.response) return opened.response;
    const { note, rights } = opened;
    if (!rights.canDelete) return platformForbiddenResponse();
    await deleteNote(getServiceClient(), note.id);
    await logNote(req, auth.user, "deleted", note);
    return NextResponse.json({ success: true });
  } catch (error) {
    return failed(error, "delete a private note");
  }
}
