import type { ShiftChangeSide } from "@dubgrid/schedule-core";
import type { FullAuditLogEntry } from "@/types";
import { AuditDetails, type DetailItem } from "./details";
import { dayChangeKind, mergeShiftCells, type ActivityDayChange } from "./day-changes";
import {
  isActivityGroup,
  isSystemActivity,
  summarizeActivityGroup,
  type ActivityGroup,
  type ActivityListItem,
} from "./grouping";
import { getAuditActionSpec, getAuditCategoryLabel } from "./registry";
import { describeAction, formatDetails, type ActivityViewer } from "@/lib/activity-log-utils";

type Entry = Omit<FullAuditLogEntry, "id">;

/** One person's changed days, in date order. */
export interface ActivityPersonDays {
  key: string;
  name: string | null;
  days: ActivityDayChange[];
}

/** One row of an automatic run's list. */
export interface ActivityRunRow {
  name: string;
  detail: string | null;
  tag: string | null;
}

/** The short line under a headline in the table. */
export type ActivityLine =
  | { kind: "change"; label?: string; before: string; after: string; extra: string | null }
  | { kind: "text"; text: string };

/** Everything the table row and the popup show for one entry or run. */
export interface ActivityView {
  headline: string;
  line: ActivityLine | null;
  summary: string | null;
  people: ActivityPersonDays[];
  /** Names the Before and After table, such as "Settings › Schedule Display". */
  fieldsTitle: string | null;
  fields: DetailItem[];
  facts: DetailItem[];
  runRows: ActivityRunRow[];
  /** A schedule edit staff see only after the next publish. */
  inDraft: boolean;
  isSystem: boolean;
}

const DRAFT_ACTIONS = new Set(["shift.created", "shift.updated", "shift.deleted", "shift.moved"]);

function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

function cellEmployee(resourceId: string | null | undefined): string | null {
  const match = /^(.*)[:_]\d{4}-\d{2}-\d{2}$/.exec(resourceId ?? "");
  return match?.[1] ?? null;
}

/** Days grouped by person, people in the order their first day falls. */
function byPerson(days: ActivityDayChange[], names: Map<string, string | null>) {
  const people = new Map<string, ActivityPersonDays>();
  for (const day of days) {
    const person = people.get(day.empId) ?? {
      key: day.empId,
      name: names.get(day.empId) ?? null,
      days: [],
    };
    person.days.push(day);
    people.set(day.empId, person);
  }
  return [...people.values()];
}

/** "2 days changed", "1 day added and 1 removed". */
/** "14 days added", or "3 days added and 2 changed". */
export function describeDays(days: ActivityDayChange[]): string {
  const counts = (["added", "changed", "removed"] as const)
    .map((kind) => [kind, days.filter((day) => day.kind === kind).length] as const)
    .filter(([, count]) => count > 0);
  if (counts.length === 0) return "No days changed";
  const [first, ...rest] = counts;
  const lead = `${plural(first[1], "day")} ${first[0]}`;
  if (rest.length === 0) return lead;
  return `${lead} and ${rest.map(([kind, count]) => `${count} ${kind}`).join(" and ")}`;
}

/** A side as shift names only, "Day Shift + Evening Shift", for the table's short line. */
function sideNames(side: ShiftChangeSide): string | null {
  if (side.items.length === 0) return null;
  return side.items.map((item) => item.title[0]?.text ?? item.plain).join(" + ");
}

function sideTitles(side: ShiftChangeSide): string | null {
  if (side.items.length === 0) return null;
  return side.items.map((item) => item.title.map((part) => part.text).join("")).join(" + ");
}

function sidePlain(side: ShiftChangeSide): string {
  return side.items.length === 0 ? "No shift" : side.items.map((item) => item.plain).join(" + ");
}

/**
 * One day in a line, for its folded row: what it holds now, what it lost, or
 * "Day Shift → Night Shift". Times join in only when the names alone match.
 */
export function dayChangeLine(day: ActivityDayChange): ActivityLine {
  const before = sideTitles(day.change.before);
  const after = sideTitles(day.change.after);
  if (day.kind === "added") return { kind: "text", text: after ?? "No shift" };
  if (day.kind === "removed") return { kind: "text", text: before ?? "No shift" };
  if (before === after) {
    return {
      kind: "change",
      before: sidePlain(day.change.before),
      after: sidePlain(day.change.after),
      extra: null,
    };
  }
  return { kind: "change", before: before ?? "No shift", after: after ?? "No shift", extra: null };
}

function changeLine(days: ActivityDayChange[]): ActivityLine | null {
  const [first] = days;
  if (!first) return null;
  const extra = days.length > 1 ? `and ${plural(days.length - 1, "more day")}` : null;
  return {
    kind: "change",
    before: sideNames(first.change.before) ?? "No shift",
    after: sideNames(first.change.after) ?? "No shift",
    extra,
  };
}

function fieldsLine(fields: DetailItem[], facts: DetailItem[], title: string | null) {
  const [first] = fields;
  if (first?.before !== undefined && first.after !== undefined) {
    return {
      kind: "change" as const,
      label: first.label,
      before: first.before,
      after: first.after,
      extra: fields.length > 1 ? `and ${plural(fields.length - 1, "more change")}` : title,
    };
  }
  if (title) return { kind: "text" as const, text: title };
  const fact = facts[0];
  return fact ? { kind: "text" as const, text: `${fact.label}: ${fact.value}` } : null;
}

function splitDetails(items: DetailItem[]) {
  return {
    fields: items.filter((item) => item.before !== undefined && item.after !== undefined),
    facts: items.filter((item) => item.before === undefined || item.after === undefined),
  };
}

const EMPTY: Omit<ActivityView, "headline"> = {
  line: null,
  summary: null,
  people: [],
  fieldsTitle: null,
  fields: [],
  facts: [],
  runRows: [],
  inDraft: false,
  isSystem: false,
};

function entryDays(entry: Entry): ActivityDayChange[] {
  if (entry.shiftCells?.length) return mergeShiftCells([entry]);
  const change = entry.shiftChange;
  if (!change || change.kind === "none") return [];
  const empId = cellEmployee(entry.resourceId) ?? "";
  return [{ empId, date: change.date, kind: dayChangeKind(change), change }];
}

function describeEntry(entry: Entry, viewer: ActivityViewer): ActivityView {
  const headline = describeAction(entry, viewer);
  const spec = getAuditActionSpec(entry.action);
  const isSystem = isSystemActivity(entry);
  const items = formatDetails(entry).filter((item) => item.label !== "Change");
  const { fields, facts } = splitDetails(items);

  if (entry.action === "schedule.published") {
    return describePublish(entry, headline, isSystem);
  }

  const days = entryDays(entry);
  if (days.length > 0) {
    const names = new Map([[days[0].empId, entry.targetLabel ?? null]]);
    const inDraft = DRAFT_ACTIONS.has(entry.action);
    return {
      ...EMPTY,
      headline,
      line: changeLine(days),
      people: byPerson(days, names),
      facts: entry.action === "shift.corrected" ? facts : [],
      summary: inDraft ? "Staff see this after the next publish." : null,
      inDraft,
      isSystem,
    };
  }

  const fieldsTitle = spec?.section
    ? spec.section(new AuditDetails(entry.details ?? {}), {
        targetLabel: entry.targetLabel,
        targetEmail: entry.targetEmail,
        orgName: entry.orgName,
        resourceId: entry.resourceId,
        resourceType: entry.resourceType,
      })
    : fields.length > 0
      ? getAuditCategoryLabel(entry.action)
      : null;
  const draftNote =
    entry.resourceType === "schedule_note" && entry.details?.status === "draft"
      ? "In the draft until the next publish"
      : null;
  return {
    ...EMPTY,
    headline,
    line: draftNote
      ? { kind: "text", text: draftNote }
      : fieldsLine(fields, facts, spec?.section ? fieldsTitle : null),
    fieldsTitle,
    fields,
    facts,
    isSystem,
  };
}

function describePublish(entry: Entry, headline: string, isSystem: boolean): ActivityView {
  const publish = entry.publishDays;
  const facts = formatDetails(entry);
  if (!publish) {
    return { ...EMPTY, headline, facts, line: fieldsLine([], facts, null), isSystem };
  }
  const days = mergeShiftCells([{ shiftCells: publish.shiftCells }]);
  const names = new Map(Object.entries(publish.personNames));
  const people = byPerson(days, names);
  const parts: string[] = [];
  if (days.length > 0) {
    const who =
      people.length === 1
        ? (people[0].name ?? "1 person")
        : plural(people.length, "person", "people");
    parts.push(`${who}, ${describeDays(days).toLowerCase()}.`);
  }
  if (publish.notesAdded.length > 0) {
    parts.push(`${plural(publish.notesAdded.length, "schedule note")} added.`);
  }
  const lineText =
    people.length === 1
      ? `${people[0].name ?? "1 person"}: ${describeDays(people[0].days)}`
      : people.length > 1
        ? `${plural(people.length, "person", "people")}: ${describeDays(days)}`
        : publish.notesAdded.length > 0
          ? `${plural(publish.notesAdded.length, "schedule note")} added`
          : "Nothing changed";
  return {
    ...EMPTY,
    headline,
    line: {
      kind: "text",
      text:
        publish.notesAdded.length > 0 && people.length > 0
          ? `${lineText} · ${plural(publish.notesAdded.length, "schedule note")} added`
          : lineText,
    },
    summary: parts.join(" ") || null,
    people,
    facts: publish.notesAdded.length
      ? [{ label: "Notes added", value: publish.notesAdded.join(" · ") }]
      : [],
    isSystem,
  };
}

const RUN_TAGS: Record<string, string> = {
  "employee.email_synced": "Updated",
  "employee.email_sync_blocked": "Not updated",
};

function describeRun(group: ActivityGroup<Entry>, viewer: ActivityViewer): ActivityView {
  const summary = summarizeActivityGroup(group, (member) => describeAction(member, viewer), {
    subjectIsPage: viewer.subjectIsPage,
  });
  const newest = group.members[0];
  const isSystem = isSystemActivity(newest);

  const recorded =
    summary.isScheduleEdit &&
    group.members.some((member) => member.shiftCells?.length || member.shiftChange);
  if (recorded) {
    const names = new Map<string, string | null>();
    for (const member of group.members) {
      const empId = cellEmployee(member.resourceId);
      if (empId && !names.has(empId)) names.set(empId, member.targetLabel ?? null);
    }
    const legacyDays = group.members
      .filter((member) => !member.shiftCells?.length)
      .flatMap((member) => entryDays(member));
    const days = [...summary.days, ...legacyDays].sort((a, b) => a.date.localeCompare(b.date));
    return {
      ...EMPTY,
      headline: summary.headline,
      line: changeLine(days),
      summary: `${describeDays(days)}. Staff see this after the next publish.`,
      people: byPerson(days, names),
      inDraft: true,
      isSystem,
    };
  }

  const runRows = group.members.map((member) => {
    const view = describeEntry(member, viewer);
    const line = view.line;
    // A person's own page never repeats their name.
    const target = viewer.subjectIsPage ? null : (member.targetLabel ?? null);
    return {
      name: target ?? (viewer.subjectIsPage ? null : member.targetEmail) ?? view.headline,
      detail: line
        ? line.kind === "change"
          ? `${line.before} → ${line.after}`
          : line.text
        : target
          ? view.headline
          : null,
      tag: RUN_TAGS[member.action] ?? null,
    };
  });
  const tags = new Map<string, number>();
  for (const row of runRows) if (row.tag) tags.set(row.tag, (tags.get(row.tag) ?? 0) + 1);
  const tally = [...tags.entries()].map(([tag, count]) => `${count} ${tag.toLowerCase()}`);
  return {
    ...EMPTY,
    headline: summary.headline,
    line: { kind: "text", text: tally.length ? tally.join(" · ") : summary.counts.join(" · ") },
    summary: tally.length ? `${plural(runRows.length, "check")}: ${tally.join(", ")}.` : null,
    runRows,
    isSystem,
  };
}

/** What the table row and its popup say about an entry or a run of them. */
export function describeActivityItem(
  item: ActivityListItem<Entry>,
  viewer: ActivityViewer = {},
): ActivityView {
  return isActivityGroup(item) ? describeRun(item, viewer) : describeEntry(item, viewer);
}

const HIGH_RISK_ACTIONS = new Set([
  "account.deleted",
  "audit.exported",
  "feature_flags.updated",
  "org.archived",
  "org.suspended",
  "user.deactivated",
  "user.force_logout",
  "user.password_reset_sent",
  "user.terminated",
]);
const HIGH_RISK_PREFIXES = [
  "billing.",
  "gdpr.",
  "gridmaster_account.",
  "impersonation.",
  "platform_feature_flags.",
];

/** The Gridmaster log's High risk filter, as migration 021 defines it. */
export function isHighRiskAction(action: string): boolean {
  return (
    HIGH_RISK_ACTIONS.has(action) || HIGH_RISK_PREFIXES.some((prefix) => action.startsWith(prefix))
  );
}

/** Drops what the system did on its own, for "Show automatic updates" off. */
export function withoutAutomatic<T extends { actorId: string | null }>(
  items: ActivityListItem<T>[],
): ActivityListItem<T>[] {
  return items.filter((item) => !isSystemActivity(isActivityGroup(item) ? item.members[0] : item));
}
