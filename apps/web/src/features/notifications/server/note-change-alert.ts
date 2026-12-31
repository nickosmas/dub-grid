import type { NotePublishChangeState, ScheduleCellState } from "@dubgrid/contracts";
import { resolveAlertDestination } from "@dubgrid/domain";
import type { EmailDay, EmailDayItem } from "@/emails/components/EmailCard";
import { mergeEmailDays } from "./schedule-email-days";
import { dayLabel, listDays, type ShiftChangeAlert } from "./shift-change-alert";

/** A schedule note a publish added to, or removed from, one of a person's shifts. */
export interface ChangedNote {
  date: string;
  kind: "new" | "deleted";
  state: Pick<NotePublishChangeState, "indicatorTypeId" | "indicatorName" | "shiftId" | "jobId">;
}

export interface NoteChangeAlert {
  title: string;
  message: string;
  metadata: { empId: string; date: string; dates: string[]; publishHistoryId: string };
  email: ShiftChangeAlert["email"];
}

const MAX_LISTED_NOTES = 3;

function isOnShift(note: ChangedNote, cell: ScheduleCellState | null): boolean {
  if (note.state.shiftId == null) return (cell?.segments.length ?? 0) > 0;
  return (cell?.segments ?? []).some(
    (segment) =>
      segment.shiftId === note.state.shiftId &&
      (note.state.jobId == null || segment.jobId === note.state.jobId),
  );
}

/**
 * The note changes worth telling one person about. On a day whose shift also
 * changed, a note that left with its shift, or followed it to the new one, is
 * the shift change's news; one taken off and put back changed nothing.
 */
export function noteChangesToTell(
  notes: ChangedNote[],
  /** What each changed day holds after the publish, by date. */
  changedCells: ReadonlyMap<string, ScheduleCellState | null>,
): ChangedNote[] {
  const isSameNote = (left: ChangedNote, right: ChangedNote) =>
    left.date === right.date &&
    left.state.indicatorTypeId === right.state.indicatorTypeId &&
    (changedCells.has(left.date) ||
      (left.state.shiftId === right.state.shiftId && left.state.jobId === right.state.jobId));
  return notes.filter((note) => {
    if (notes.some((other) => other.kind !== note.kind && isSameNote(note, other))) return false;
    const cell = changedCells.get(note.date);
    return note.kind === "new" || cell === undefined || isOnShift(note, cell);
  });
}

/** The note's name, or null for a removed one where staff don't see what a shift was. */
function noteName(note: ChangedNote, showDetails: boolean): string | null {
  return showDetails || note.kind === "new" ? note.state.indicatorName : null;
}

/**
 * "Float added on Thu, Oct 22; Reading removed on Fri, Oct 23", three at most,
 * then how many more. When every note is on the one day the title names, no
 * day is repeated.
 */
export function formatNoteChanges(
  notes: ChangedNote[],
  showDetails: boolean,
  titleDates: string[],
): string {
  const titleNamesTheDay =
    titleDates.length === 1 && notes.every((note) => note.date === titleDates[0]);
  const daysByChange = new Map<string, Set<string>>();
  for (const note of sortNotes(notes)) {
    const verb = note.kind === "new" ? "added" : "removed";
    const name = noteName(note, showDetails);
    const key = `${name ?? "A note"} ${verb}`;
    daysByChange.set(key, (daysByChange.get(key) ?? new Set()).add(dayLabel(note.date)));
  }
  const lines = [...daysByChange].map(([change, days]) =>
    titleNamesTheDay ? change : `${change} on ${listDays([...days])}`,
  );
  const more = lines.length - MAX_LISTED_NOTES;
  return more > 0
    ? `${lines.slice(0, MAX_LISTED_NOTES).join("; ")}; and ${more} more`
    : lines.join("; ");
}

function sortNotes(notes: ChangedNote[]): ChangedNote[] {
  return [...notes].sort(
    (left, right) =>
      left.date.localeCompare(right.date) ||
      right.kind.localeCompare(left.kind) ||
      left.state.indicatorName.localeCompare(right.state.indicatorName),
  );
}

/** Each day's notes as one row of its card. */
export function noteEmailDays(notes: ChangedNote[], showDetails: boolean): EmailDay[] {
  const byDate = new Map<string, EmailDayItem[]>();
  for (const note of sortNotes(notes)) {
    const verb = note.kind === "new" ? "added" : "removed";
    const text = `${noteName(note, showDetails) ?? "A note"} ${verb}`;
    byDate.set(note.date, [
      ...(byDate.get(note.date) ?? []),
      { kicker: null, lines: [[{ text }]] },
    ]);
  }
  return [...byDate].map(([date, items]) => ({
    date,
    rows: [{ label: items.length === 1 ? "Note" : "Notes", tone: "muted", total: null, items }],
  }));
}

/**
 * The alert for a publish that changed only the notes on a person's shifts.
 * It never names who published. Null when there is nothing to tell.
 */
export function buildNoteChangeAlert(input: {
  empId: string;
  notes: ChangedNote[];
  showDetails: boolean;
  publishHistoryId: string;
}): NoteChangeAlert | null {
  const { notes, showDetails, empId, publishHistoryId } = input;
  if (notes.length === 0) return null;
  const dates = [...new Set(notes.map((note) => note.date))].sort();
  const kinds = new Set(notes.map((note) => note.kind));
  const change = kinds.size > 1 ? "changed" : kinds.has("new") ? "added" : "removed";
  const subject = notes.length === 1 ? "Schedule note" : "Schedule notes";
  const where = dates.length === 1 ? `for ${dayLabel(dates[0]!)}` : `on ${dates.length} days`;
  const metadata = { empId, date: dates[0]!, dates, publishHistoryId };
  return {
    title: `${subject} ${change} ${where}`,
    message: `${formatNoteChanges(notes, showDetails, dates)}.`,
    metadata,
    email: {
      intro: "The latest published schedule changed the notes on your shifts.",
      days: noteEmailDays(notes, showDetails),
      closing: "Open the schedule in DubGrid to see your whole week.",
      action: resolveAlertDestination({ type: "schedule_note_published", metadata }) ?? undefined,
    },
  };
}

/** Adds a person's note changes to the alert about their shifts, so one publish sends one alert. */
export function withNoteChanges(
  alert: ShiftChangeAlert,
  notes: ChangedNote[],
  showDetails: boolean,
): ShiftChangeAlert {
  if (notes.length === 0) return alert;
  const note = formatNoteChanges(notes, showDetails, alert.metadata.dates);
  return {
    ...alert,
    message: `${alert.message.replace(/\.$/, "")}. Note: ${note}.`,
    // Alerts shows `note` under the title; its message is hidden once it opens to Before and After.
    metadata: { ...alert.metadata, note },
    email: {
      ...alert.email,
      days: mergeEmailDays([...alert.email.days, ...noteEmailDays(notes, showDetails)]),
    },
  };
}
