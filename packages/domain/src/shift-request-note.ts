/**
 * A request's stored note (`shift_requests.admin_note`): a manager's own words,
 * or a reason the database recorded when it settled the request by itself.
 * Only the first is a manager note; the second reads as what happened.
 */
export type ShiftRequestNote = { kind: "manager"; text: string } | { kind: "system"; text: string };

/** Written on a request that went on the schedule with nobody approving it (migration 179). */
export const NO_APPROVAL_NEEDED_NOTE = "Auto-approved: pickups and swaps need no approval";

// The exact reasons the database writes (migrations 117, 135 and 179).
const SYSTEM_REASONS: Record<string, string> = {
  "Auto-cancelled: shift was called off": "Canceled automatically: the shift was called off.",
  "Auto-cancelled: open shift was taken by another approved volunteer":
    "Canceled automatically: someone else was approved for this open shift.",
  "Auto-cancelled: shift was reassigned by another approved request":
    "Canceled automatically: another approved request changed this shift.",
  "Assigned through the published schedule":
    "Approved automatically: the shift was assigned on the schedule.",
  [NO_APPROVAL_NEEDED_NOTE]:
    "Approved automatically because pickups and swaps don't need a manager's approval.",
};

const AUTO_APPROVED = /^Auto-approved: (.+) can approve shift requests$/;
const AUTO_PREFIX = /^Auto-(cancelled|approved): (.+)$/;

function sentence(text: string): string {
  const trimmed = text.trim();
  return /[.!?]$/.test(trimmed) ? trimmed : `${trimmed}.`;
}

/**
 * @param viewerName The reader's own name on the request, when they are one
 *   of its people: an automatic approval they caused then says "you".
 */
export function readShiftRequestNote(
  note: string | null | undefined,
  viewerName?: string | null,
): ShiftRequestNote | null {
  const text = note?.trim();
  if (!text) return null;
  const known = SYSTEM_REASONS[text];
  if (known) return { kind: "system", text: known };
  const approver = AUTO_APPROVED.exec(text);
  if (approver) {
    // The approver may have asked, accepted or picked up the shift, so this
    // says only why it needed no one else.
    const name = approver[1]?.trim() ?? "";
    const who = viewerName?.trim() && viewerName.trim() === name ? "you" : name;
    return {
      kind: "system",
      text: `Approved automatically because ${who} can approve requests.`,
    };
  }
  const other = AUTO_PREFIX.exec(text);
  if (other) {
    const outcome = other[1] === "cancelled" ? "Canceled" : "Approved";
    return { kind: "system", text: `${outcome} automatically: ${sentence(other[2] ?? "")}` };
  }
  return { kind: "manager", text };
}

/** The note as one line: "Manager note: ..." for a manager's words, the reason alone otherwise. */
export function formatShiftRequestNote(
  note: string | null | undefined,
  viewerName?: string | null,
): string | null {
  const read = readShiftRequestNote(note, viewerName);
  if (!read) return null;
  return read.kind === "manager" ? `Manager note: ${read.text}` : read.text;
}

/** A manager's own words, or null when the note is a recorded reason or empty. */
export function managerNoteOf(note: string | null | undefined): string | null {
  const read = readShiftRequestNote(note);
  return read?.kind === "manager" ? read.text : null;
}
