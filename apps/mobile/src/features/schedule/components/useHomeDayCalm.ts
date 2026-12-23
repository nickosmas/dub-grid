import type { MobileScheduleEntry, MobileShiftRequest } from "@dubgrid/contracts";
import { getScheduleEntryAbsenceTypeId } from "@dubgrid/schedule-core";
import { useMemo } from "react";
import type { CalmHome } from "../../calm-home/lib/calm-home";
import { homeDayItems } from "../lib/home-day";
import { useAbsenceDay } from "./AbsenceDayPage";
import { useFreeDay } from "./FreeDayPage";

/**
 * The day picked beside Home's week on the open iPhone Duo, when it holds no
 * shift of yours, free or an absence: its calm page, which Home wears across
 * the whole screen with the day's date and sentence at its top left (owner,
 * 2026-12-22). Null for a day you work, or while `enabled` is off.
 */
export function useHomeDayCalm({
  enabled,
  date,
  entries,
  teamEntries,
  todayDate,
  timeZone,
  requests,
}: {
  enabled: boolean;
  date: string;
  /** Your own week, then the team's. */
  entries: readonly MobileScheduleEntry[];
  teamEntries: readonly MobileScheduleEntry[];
  todayDate: string;
  timeZone: string | null | undefined;
  requests: readonly MobileShiftRequest[];
}): CalmHome | null {
  const first = useMemo(() => homeDayItems(entries, date)[0]?.entry ?? null, [entries, date]);
  const isAbsence = first != null && getScheduleEntryAbsenceTypeId(first) != null;
  const free = useFreeDay({ date, todayDate, weekEntries: entries, teamEntries, timeZone });
  const absence = useAbsenceDay(enabled && isAbsence ? first : null, requests, timeZone);
  if (!enabled) return null;
  const day = first == null ? free : isAbsence ? (absence?.day ?? null) : null;
  return day ? { ...day, next: null, isWeekEmpty: false, seasonDate: date } : null;
}
