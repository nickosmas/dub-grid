import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { API_ERRORS } from "@dubgrid/client-errors";
import { logNote, noteInputSchema } from "@/app/api/gridmaster/_lib/notes";
import { canUseNotes, type NoteAbout } from "@/features/gridmaster/notes";
import { addNote, canFollowUp, listNotes } from "@/features/gridmaster/server/notes";
import { readRequestSubject } from "@/features/gridmaster/server/data-requests";
import { platformForbiddenResponse, requirePlatformPermission } from "@/lib/api-auth";
import { validateCsrfOrigin } from "@/lib/csrf";
import logger from "@/lib/logger";
import { getServiceClient } from "@/lib/supabase-service";

export const dynamic = "force-dynamic";

const id = z.guid().toLowerCase();
const aboutSchema = z.union([
  z.strictObject({ orgId: id }),
  z.strictObject({ userId: id }),
]) satisfies z.ZodType<NoteAbout>;
const kindOf = (about: NoteAbout) => ("orgId" in about ? "organization" : "person");

/** GET: the private notes on one organization or person. */
export async function GET(req: NextRequest) {
  const auth = await requirePlatformPermission(req, "notes.use");
  if ("response" in auth) return auth.response;
  const about = aboutSchema.safeParse(Object.fromEntries(req.nextUrl.searchParams));
  if (!about.success) {
    return NextResponse.json({ error: API_ERRORS.INVALID_INPUT }, { status: 400 });
  }
  if (!canUseNotes(auth.access, kindOf(about.data))) return platformForbiddenResponse();
  try {
    return NextResponse.json(
      await listNotes(getServiceClient(), about.data, { id: auth.user.id, access: auth.access }),
    );
  } catch (error) {
    logger.error({ error }, "Failed to load private notes");
    return NextResponse.json(
      { error: "Couldn't load the notes. Refresh and try again." },
      { status: 500 },
    );
  }
}

/** POST: adds a note, or a follow-up for someone on the team. */
export async function POST(req: NextRequest) {
  const csrfError = validateCsrfOrigin(req);
  if (csrfError) return csrfError;
  const auth = await requirePlatformPermission(req, "notes.use");
  if ("response" in auth) return auth.response;
  const { orgId, userId, ...rest } = (await req.json().catch(() => ({}))) ?? {};
  const about = aboutSchema.safeParse(orgId ? { orgId } : { userId });
  const note = noteInputSchema.safeParse(rest);
  if (!about.success || !note.success) {
    return NextResponse.json({ error: API_ERRORS.INVALID_INPUT }, { status: 400 });
  }
  const kind = kindOf(about.data);
  if (!canUseNotes(auth.access, kind)) return platformForbiddenResponse();
  try {
    const db = getServiceClient();
    const { followUp } = note.data;
    if (followUp && !(await canFollowUp(db, followUp.assignedTo, kind))) {
      return NextResponse.json(
        { error: "They can't open this page. Choose someone else." },
        { status: 409 },
      );
    }
    // A note has no link to the person, so nothing else stops one about nobody.
    if ("userId" in about.data && !(await readRequestSubject(db, about.data.userId))) {
      return NextResponse.json(
        { error: "Couldn't find that person. Refresh and try again." },
        { status: 404 },
      );
    }
    await logNote(req, auth.user, "added", await addNote(db, about.data, note.data, auth.user.id));
    return NextResponse.json({ success: true });
  } catch (error) {
    logger.error({ error }, "Failed to add a private note");
    return NextResponse.json({ error: "Couldn't add that note. Try again." }, { status: 500 });
  }
}
