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

/** Names the faces a stack draws: "Ana, Sam and Lee", or "Ana, Sam, Lee and 4 more". */
export function workingFacesLabel(people: readonly { name: string }[], shown: number): string {
  const names = people.slice(0, shown).map((person) => person.name);
  const rest = people.length - names.length;
  if (rest > 0) return `${names.join(", ")} and ${rest} more`;
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}
