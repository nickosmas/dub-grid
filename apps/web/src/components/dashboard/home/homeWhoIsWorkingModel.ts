import type { HomeCardItem } from "./homeShiftCardModel";

export interface HomeWorkingPerson {
  key: string;
  userId: string | null;
  avatarColor: number | null;
  name: string;
}

/**
 * Everyone else with a worked shift from `from` to `to`, once each, by name:
 * the faces and count on Home's "Who's working" row. Absences don't count.
 */
export function whoIsWorking(
  items: readonly HomeCardItem[],
  from: string,
  to: string,
  viewerId: string | null,
): HomeWorkingPerson[] {
  const byPerson = new Map<string, HomeWorkingPerson>();
  for (const item of items) {
    if (
      item.dateKey < from ||
      item.dateKey > to ||
      item.employeeId === viewerId ||
      item.isAbsence ||
      item.isDeletedHistory ||
      byPerson.has(item.employeeId)
    ) {
      continue;
    }
    byPerson.set(item.employeeId, {
      key: item.employeeId,
      userId: item.employeeUserId ?? null,
      avatarColor: item.employeeAvatarColor ?? null,
      name: item.employeeName,
    });
  }
  return [...byPerson.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** "today", or the weekday a Home day names: "Nothing scheduled Wednesday". */
export function homeDayWord(dateKey: string, todayKey: string): string {
  if (dateKey === todayKey) return "today";
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString("en-US", {
    weekday: "long",
    timeZone: "UTC",
  });
}
