import { formatDate } from "@dubgrid/schedule-core";
import { mergeShiftCells, type ActivityDayChange, type AuditShiftCell } from "./day-changes";
import { getAuditCategory } from "./registry";

/** The fields that decide whether two activity entries belong to one run. */
export interface GroupableActivity {
  action: string;
  actorId: string | null;
  orgId: string | null;
  createdAt: string;
}

/** A run of the same kind of change by one person, shown as one entry. */
export interface ActivityGroup<T> {
  kind: "group";
  id: string;
  /** The newest member's time, so the group sorts and files like an entry. */
  createdAt: string;
  startedAt: string;
  /** Newest first, as the log lists them. */
  members: T[];
}

export type ActivityListItem<T> = T | ActivityGroup<T>;

/** Fewer than this many in a row read fine as separate rows. */
export const MIN_GROUP_SIZE = 3;
/** A pause longer than this ends a run, even with nothing in between. */
export const MAX_GROUP_GAP_MS = 5 * 60_000;

// Auto-build, recurring fills, paste and bulk delete save one cell at a time,
// mixing adds, changes and removals; they are one piece of work.
const SCHEDULE_CELL_ACTIONS = new Set([
  "shift.created",
  "shift.updated",
  "shift.deleted",
  "shift.moved",
]);
// Each carries its own reason or marks a moment people look for on its own.
const NEVER_GROUPED = new Set(["shift.corrected", "schedule.published"]);

export function isActivityGroup<T>(item: ActivityListItem<T>): item is ActivityGroup<T> {
  return (item as ActivityGroup<T>).kind === "group" && "members" in (item as object);
}

// A daily job's rows trickle in over hours and alternate between actions
// (an email matched, the next one blocked), so its run spans its category.
export const MAX_SYSTEM_GROUP_GAP_MS = 12 * 60 * 60_000;

// Bounds one automatic run, since pagination never splits a run.
export const MAX_SYSTEM_RUN = 100;

export function isSystemActivity(entry: { actorId: string | null }): boolean {
  return entry.actorId === null;
}

function runKey(entry: GroupableActivity): string | null {
  if (NEVER_GROUPED.has(entry.action)) return null;
  const family = SCHEDULE_CELL_ACTIONS.has(entry.action)
    ? "schedule.cells"
    : isSystemActivity(entry)
      ? `category:${getAuditCategory(entry.action) ?? entry.action}`
      : entry.action;
  return `${entry.orgId ?? ""}|${entry.actorId ?? "system"}|${family}`;
}

function continuesRun(previous: GroupableActivity, next: GroupableActivity): boolean {
  const key = runKey(previous);
  if (key === null || key !== runKey(next)) return false;
  const gap = Math.abs(Date.parse(previous.createdAt) - Date.parse(next.createdAt));
  return gap <= (isSystemActivity(previous) ? MAX_SYSTEM_GROUP_GAP_MS : MAX_GROUP_GAP_MS);
}

/**
 * Splits a newest-first list into runs: entries next to each other with the
 * same kind, person and organization, each within a few minutes of the last.
 * Runs too short to group come back as one-entry runs.
 */
export function splitActivityRuns<T extends GroupableActivity>(entries: T[]): T[][] {
  const runs: T[][] = [];
  let current: T[] = [];
  for (const entry of entries) {
    const last = current[current.length - 1];
    const full = isSystemActivity(entry) && current.length >= MAX_SYSTEM_RUN;
    if (last && !full && continuesRun(last, entry)) {
      current.push(entry);
      continue;
    }
    pushRun(runs, current);
    current = [entry];
  }
  pushRun(runs, current);
  return runs;
}

function pushRun<T>(runs: T[][], run: T[]) {
  if (run.length === 0) return;
  if (run.length >= MIN_GROUP_SIZE) runs.push(run);
  else for (const entry of run) runs.push([entry]);
}

export function groupActivityEntries<T extends GroupableActivity & { id: string | number }>(
  entries: T[],
): ActivityListItem<T>[] {
  return splitActivityRuns(entries).map((run) =>
    run.length === 1 ? run[0] : toActivityGroup(run),
  );
}

export function toActivityGroup<T extends GroupableActivity & { id: string | number }>(
  members: T[],
): ActivityGroup<T> {
  return {
    kind: "group",
    id: `group:${members[0].id}`,
    createdAt: members[0].createdAt,
    startedAt: members[members.length - 1].createdAt,
    members,
  };
}

/** Every entry a list holds, groups opened up, for totals that count events. */
export function flattenActivityItems<T>(items: ActivityListItem<T>[]): T[] {
  return items.flatMap((item) => (isActivityGroup(item) ? item.members : [item]));
}

interface DescribableMember extends GroupableActivity {
  resourceId?: string | null;
  targetLabel?: string | null;
  shiftCells?: AuditShiftCell[] | null;
}

export interface ActivityGroupSummary {
  headline: string;
  /** Short counts such as "81 added", in reading order, zeros left out. */
  counts: string[];
  /** Who or what the run touched: one name, or how many. */
  affected: string;
  isScheduleEdit: boolean;
  added: number;
  changed: number;
  removed: number;
  /** A schedule run read as days, from the edits that recorded both versions. */
  days: ActivityDayChange[];
}

const PERSON_CATEGORIES = new Set(["people", "schedule", "requests", "invitations", "access"]);

function cellDate(resourceId: string | null | undefined): string | null {
  return /:(\d{4}-\d{2}-\d{2})$/.exec(resourceId ?? "")?.[1] ?? null;
}

function formatDayRange(dates: string[]): string | null {
  if (dates.length === 0) return null;
  const sorted = [...dates].sort();
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  const withYear = { month: "short", day: "numeric", year: "numeric" } as const;
  if (first === last) return formatDate(first, withYear);
  const sameYear = first.slice(0, 4) === last.slice(0, 4);
  const start = formatDate(first, sameYear ? { month: "short", day: "numeric" } : withYear);
  return `${start} - ${formatDate(last, withYear)}`;
}

/** "Dec 7", "Dec 7 and Dec 9", "Dec 7, Dec 8 and Dec 9", or a range past three. */
function formatDayList(dates: string[], year: string | null): string | null {
  const sorted = [...new Set(dates)].sort();
  if (sorted.length === 0) return null;
  const crossesYear = sorted.some((date) => date.slice(0, 4) !== (year ?? sorted[0].slice(0, 4)));
  if (sorted.length > 3) {
    const range = formatDayRange(sorted);
    return range && !crossesYear ? range.replace(/, \d{4}$/, "") : range;
  }
  const options = crossesYear
    ? ({ month: "short", day: "numeric", year: "numeric" } as const)
    : ({ month: "short", day: "numeric" } as const);
  const names = sorted.map((date) => formatDate(date, options));
  return names.length === 1
    ? names[0]
    : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

const EMAIL_SYNC_ACTIONS = new Set(["employee.email_synced", "employee.email_sync_blocked"]);

/** A job's run reads as the job, not as its first row and how many more. */
function runHeadline(members: GroupableActivity[], people: number): string | null {
  if (members.every((member) => EMAIL_SYNC_ACTIONS.has(member.action))) {
    return `Matched staff emails to their sign-in emails for ${plural(people || members.length, "person", "people")}`;
  }
  return null;
}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

/**
 * The words a group reads with. `describeMember` is the single-entry headline,
 * passed in so this module stays free of the registry's context resolution.
 */
export function summarizeActivityGroup<T extends DescribableMember>(
  group: ActivityGroup<T>,
  describeMember: (member: T) => string,
  view: { subjectIsPage?: boolean } = {},
): ActivityGroupSummary {
  const { members } = group;
  const isScheduleEdit = SCHEDULE_CELL_ACTIONS.has(members[0].action);
  const targets = new Set(members.map((member) => member.targetLabel ?? "").filter(Boolean));
  const category = getAuditCategory(members[0].action);
  const noun =
    category && PERSON_CATEGORIES.has(category) ? ["person", "people"] : ["item", "items"];
  const affected =
    targets.size === 1 ? [...targets][0] : plural(targets.size || members.length, noun[0], noun[1]);

  if (!isScheduleEdit) {
    return {
      headline:
        runHeadline(members, targets.size) ??
        `${describeMember(members[0])} and ${members.length - 1} more`,
      counts: [
        plural(members.length, "change", "changes"),
        ...(targets.size > 1 ? [affected] : []),
      ],
      affected,
      isScheduleEdit,
      added: 0,
      changed: 0,
      removed: 0,
      days: [],
    };
  }

  // Edits saved before the log kept both versions still count one per event.
  const days = mergeShiftCells(members);
  const unmerged = members.filter((member) => !member.shiftCells?.length);
  const merged = (kind: ActivityDayChange["kind"]) =>
    days.filter((day) => day.kind === kind).length;
  const byAction = (action: string) => unmerged.filter((member) => member.action === action).length;
  const added = merged("added") + byAction("shift.created");
  const removed = merged("removed") + byAction("shift.deleted");
  const changed =
    merged("changed") + unmerged.length - byAction("shift.created") - byAction("shift.deleted");
  const dates = formatDayList(
    [
      ...days.map((day) => day.date),
      ...unmerged
        .map((member) => cellDate(member.resourceId))
        .filter((date): date is string => !!date),
    ],
    group.createdAt.slice(0, 4),
  );
  const kinds = [added && "Added", changed && "Changed", removed && "Removed"].filter(Boolean);
  const verb = kinds.length === 1 ? String(kinds[0]) : "Changed";
  const whose = view.subjectIsPage ? "" : targets.size === 1 ? `${[...targets][0]}'s ` : "";
  const forPeople = !view.subjectIsPage && targets.size > 1 ? ` for ${affected}` : "";
  const headline = dates
    ? `${verb} ${whose}shifts${forPeople} on ${dates}`
    : `Changed ${whose}shifts${forPeople} and put them back`;
  return {
    headline: headline.charAt(0).toUpperCase() + headline.slice(1),
    counts: [
      plural(added + changed + removed, "day", "days"),
      ...(targets.size > 1 ? [affected] : []),
      ...(added ? [`${added} added`] : []),
      ...(changed ? [`${changed} changed`] : []),
      ...(removed ? [`${removed} removed`] : []),
    ],
    affected,
    isScheduleEdit,
    added,
    changed,
    removed,
    days,
  };
}
