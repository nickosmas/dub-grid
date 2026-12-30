import { extractDateKeyFromCellKey, type DateRangeFilter } from "@/lib/draft-utils";
import type { ShiftMap } from "@/types";

type NoteMap = Record<
  string,
  { indicatorTypeId: number; status: "published" | "draft" | "draft_deleted" }[]
>;

/** Each person's day holding a draft on screen, `empId_YYYY-MM-DD`, with what it holds. */
export type DraftMarks = ReadonlyMap<string, string>;

export function draftMarks(shifts: ShiftMap, notes: NoteMap, range: DateRangeFilter): DraftMarks {
  const held = new Map<string, unknown[]>();
  const add = (key: string, value: unknown) => {
    const dateKey = extractDateKeyFromCellKey(key);
    if (!dateKey || dateKey < range.startDateKey || dateKey > range.endDateKey) return;
    const day = key.split("_").slice(0, 2).join("_");
    held.set(day, [...(held.get(day) ?? []), value]);
  };
  for (const [key, entry] of Object.entries(shifts)) {
    if (entry.draftKind == null) continue;
    add(key, [
      entry.draftKind,
      (entry.segments ?? []).map((segment) => [
        segment.shiftId ?? null,
        segment.jobId,
        segment.isMentored ?? false,
      ]),
      entry.absenceTypeId ?? entry.restOfDayAbsenceTypeId ?? null,
      entry.customStartTime ?? null,
      entry.customEndTime ?? null,
    ]);
  }
  for (const key of Object.keys(notes).sort()) {
    for (const note of notes[key] ?? []) {
      if (note.status !== "published") add(key, [key, note.indicatorTypeId, note.status]);
    }
  }
  return new Map([...held].map(([day, values]) => [day, JSON.stringify(values)]));
}

/** The days that hold something else now, by date and then person. */
export function changedDraftDays(before: DraftMarks, after: DraftMarks): string[] {
  const days = new Set([...before.keys(), ...after.keys()]);
  const dateOf = (day: string) => extractDateKeyFromCellKey(day) ?? "";
  return [...days]
    .filter((day) => before.get(day) !== after.get(day))
    .sort((a, b) => dateOf(a).localeCompare(dateOf(b)) || a.localeCompare(b));
}
