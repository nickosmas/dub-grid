import type { ShiftCategory } from "@/types";

export const SHIFT_CODE_MAX_LENGTH = 8;

/** What can be changed about a shift. */
export interface ShiftDraft {
  name: string;
  /** Empty follows the name. */
  code: string;
  color: string;
  startTime: string | null;
  endTime: string | null;
  breakMinutes: number | null;
  focusAreaId: number | null;
}

/** "Day Shift" is D and "Visiting Nursing" is VN: the word "shift" says nothing. */
export function automaticShiftCode(name: string): string {
  const words = name
    .trim()
    .split(/\s+/)
    .map((word) => word.replace(/[^a-zA-Z0-9]/g, ""))
    .filter((word) => word && word.toLowerCase() !== "shift");
  return words
    .map((word) => word[0])
    .join("")
    .slice(0, SHIFT_CODE_MAX_LENGTH)
    .toUpperCase();
}

export function shiftCode(code: string | null | undefined, name: string): string {
  return (code ?? "").trim().toUpperCase() || automaticShiftCode(name);
}

export function toShiftDraft(shift: ShiftCategory, defaultColor: string): ShiftDraft {
  const code = (shift.abbr ?? "").trim().toUpperCase();
  return {
    name: shift.name,
    code: code === automaticShiftCode(shift.name) ? "" : code,
    color: shift.color ?? defaultColor,
    startTime: shift.startTime ?? null,
    endTime: shift.endTime ?? null,
    breakMinutes: shift.breakMinutes ?? null,
    focusAreaId: shift.focusAreaId ?? null,
  };
}

export function isSameShiftDraft(a: ShiftDraft, b: ShiftDraft): boolean {
  const key = (draft: ShiftDraft) =>
    JSON.stringify([
      draft.name.trim(),
      shiftCode(draft.code, draft.name),
      draft.color.toLowerCase(),
      draft.startTime,
      draft.endTime,
      draft.breakMinutes,
      draft.focusAreaId,
    ]);
  return key(a) === key(b);
}

function minutesOf(time: string): number {
  const [hours, minutes] = time.split(":").map(Number);
  return (hours ?? 0) * 60 + (minutes ?? 0);
}

/** What is wrong with a shift's hours, or null. A shift may have none. */
export function shiftHoursProblem({
  startTime,
  endTime,
  breakMinutes,
}: Pick<ShiftDraft, "startTime" | "endTime" | "breakMinutes">): string | null {
  if (!startTime && !endTime) return null;
  if (!startTime || !endTime) return "Choose both a start and an end time.";
  const length = (minutesOf(endTime) - minutesOf(startTime) + 1440) % 1440 || 1440;
  return (breakMinutes ?? 0) >= length ? "The break must be shorter than the shift." : null;
}
