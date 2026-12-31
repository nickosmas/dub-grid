"use client";

import React, { useState } from "react";
import { formatDate } from "@dubgrid/schedule-core";
import { useViewerUserId } from "@/lib/use-viewer-user-id";
import {
  ArrowLeftRight,
  ArrowRight,
  Building2,
  CalendarDays,
  ChevronRight,
  CircleDot,
  CreditCard,
  Database,
  Eye,
  KeyRound,
  Mail,
  Repeat,
  Server,
  ShieldCheck,
  SlidersHorizontal,
  User,
  type LucideIcon,
} from "lucide-react";
import Modal from "@/components/Modal";
import { ShiftChangeCard } from "@/components/shift-change/ShiftChangeCard";
import type { StatusPillTone } from "@/components/ui/status-pill";
import type { FullAuditLogEntry } from "@/types";
import { AUDIT_CATEGORY_LABELS, getAuditCategory, type AuditCategory } from "@/lib/audit/registry";
import { Hint } from "@/components/ui/hint";
import { hint } from "@/components/ui/hint.types";
import { isActivityGroup, type ActivityGroup, type ActivityListItem } from "@/lib/audit/grouping";
import {
  dayChangeLine,
  describeActivityItem,
  describeDays,
  type ActivityLine,
  type ActivityPersonDays,
  type ActivityView,
} from "@/lib/audit/activity-view";
import type { ActivityDayChange } from "@/lib/audit/day-changes";
import { recordedDetails, recordFacts } from "@/lib/audit/full-record";
import {
  describeAction,
  formatActivityTime,
  formatActivityTimestamp,
  getActionSeverity,
  getAuditActorLabel,
  type ActivityViewer,
  type DetailItem,
} from "@/lib/activity-log-utils";
import { cn } from "@/lib/utils";

/** Any audit-shaped entry; ids differ between the org log and the person timeline. */
export type ActivityEntryLike = Omit<FullAuditLogEntry, "id">;

export const ACTION_TONES = {
  create: "success",
  delete: "danger",
  warning: "warning",
  update: "neutral",
} satisfies Record<ReturnType<typeof getActionSeverity>, StatusPillTone>;

const CATEGORY_ICONS: Record<AuditCategory, LucideIcon> = {
  people: User,
  schedule: CalendarDays,
  requests: ArrowLeftRight,
  access: KeyRound,
  invitations: Mail,
  setup: SlidersHorizontal,
  recurring: Repeat,
  organization: Building2,
  impersonation: Eye,
  dubgrid_access: Eye,
  billing: CreditCard,
  data: Database,
  security: ShieldCheck,
  platform: Server,
};

/** The kind of change as an icon tile, tinted by how much it changed. */
export function ActivityKindIcon({
  action,
  tone,
  size = "sm",
}: {
  action: string;
  /** Overrides the action's own tint, for a group mixing kinds of change. */
  tone?: StatusPillTone;
  size?: "sm" | "lg";
}) {
  const category = getAuditCategory(action);
  const Icon = category ? CATEGORY_ICONS[category] : CircleDot;
  // The icon is the only place the category shows, so the hint names it.
  return (
    <Hint content={hint(category ? AUDIT_CATEGORY_LABELS[category] : "Other activity")}>
      <span
        className="dg-activity-kind-icon"
        data-size={size}
        data-tone={tone ?? ACTION_TONES[getActionSeverity(action)]}
      >
        <Icon size={size === "lg" ? 18 : 15} strokeWidth={2} aria-hidden />
      </span>
    </Hint>
  );
}

/** A group shares its members' tint only when they are all the same change. */
export function activityGroupTone(group: ActivityGroup<{ action: string }>): StatusPillTone {
  const action = group.members[0].action;
  return group.members.every((member) => member.action === action)
    ? ACTION_TONES[getActionSeverity(action)]
    : "neutral";
}

/** "2:09 - 2:16 PM", or one time when the run fit in a minute. */
export function formatActivityGroupTime(
  group: ActivityGroup<unknown>,
  timeZone: string | null,
): string {
  const start = formatActivityTime(group.startedAt, timeZone);
  const end = formatActivityTime(group.createdAt, timeZone);
  if (start === end) return end;
  const startSuffix = start.slice(-3);
  return `${startSuffix === end.slice(-3) ? start.slice(0, -3) : start} - ${end}`;
}

/** "Dec 9, 2026, 9:24 AM PST", or "Dec 9, 2026, 9:24 - 9:31 AM PST" for a run. */
export function formatActivityWhen(
  startedAt: string,
  createdAt: string,
  timeZone: string | null,
): string {
  const end = formatActivityTimestamp(createdAt, timeZone);
  const start = formatActivityTimestamp(startedAt, timeZone);
  if (start === end) return end;
  const day = (value: string) => value.slice(0, value.lastIndexOf(","));
  if (day(start) !== day(end)) return `${start} - ${end}`;
  const startTime = formatActivityTime(startedAt, timeZone);
  const endTime = formatActivityTime(createdAt, timeZone);
  const sameHalf = startTime.slice(-2) === endTime.slice(-2);
  return end.replace(endTime, `${sameHalf ? startTime.slice(0, -3) : startTime} - ${endTime}`);
}

/** "By you", "By Dana Ruiz", or "Automatic" for the system. */
export function activityActorPhrase(entry: ActivityEntryLike, viewerId: string | null): string {
  if (entry.actorId === null && !entry.actorName && !entry.actorEmail) return "Automatic";
  const label = getAuditActorLabel(entry, viewerId);
  return `By ${label === "You" ? "you" : label}`;
}

export function activityOrganization(entry: ActivityEntryLike): string {
  return entry.orgName ?? (entry.orgId ? "Unknown organization" : "Platform-wide");
}

/** The table's short line: "Day Shift → Night Shift" with After marked, or a fact. */
export function ActivityLineText({ line }: { line: ActivityLine | null }) {
  if (!line) return null;
  if (line.kind === "text") return <div className="dg-activity-line">{line.text}</div>;
  return (
    <div className="dg-activity-line">
      {line.label ? <span className="dg-activity-line-label">{line.label}</span> : null}
      <span className="dg-activity-line-before">{line.before}</span>
      <ArrowRight className="dg-activity-line-arrow" size={12} strokeWidth={2.25} aria-label="to" />
      <mark className="dg-activity-line-after">{line.after}</mark>
      {line.extra ? <span className="dg-activity-line-extra">{line.extra}</span> : null}
    </div>
  );
}

/** Opens the details for one entry, or for a run of them. */
export function ActivityItemDialog({
  item,
  onClose,
  timeZone = null,
  showOrganization = false,
  subjectIsPage = false,
  showFullRecord = false,
}: {
  item: ActivityListItem<ActivityEntryLike>;
  onClose: () => void;
  /** The organization's zone, so the timestamp matches the day it is filed under. */
  timeZone?: string | null;
  /** Gridmaster only: which organization the event belongs to. */
  showOrganization?: boolean;
  /** On a person's own page, where the page already names them. */
  subjectIsPage?: boolean;
  /** Gridmaster only: everything the log holds, with the address and device. */
  showFullRecord?: boolean;
}) {
  const viewerId = useViewerUserId();
  const viewer: ActivityViewer = { viewerId, subjectIsPage };
  const view = describeActivityItem(item, viewer);
  const group = isActivityGroup(item) ? item : null;
  const entry = group ? group.members[0] : (item as ActivityEntryLike);
  const meta = [
    showOrganization ? activityOrganization(entry) : null,
    group
      ? formatActivityWhen(group.startedAt, group.createdAt, timeZone)
      : formatActivityTimestamp(entry.createdAt, timeZone),
    activityActorPhrase(entry, viewerId),
    view.inDraft ? "In the draft" : null,
  ].filter(Boolean);

  return (
    <Modal
      title="Activity details"
      heading={
        <div className="dg-activity-details-heading">
          <ActivityKindIcon
            action={entry.action}
            tone={group ? activityGroupTone(group) : undefined}
            size="lg"
          />
          <div className="dg-activity-details-titles">
            <h2 className="dg-activity-details-headline">{view.headline}</h2>
            <div className="dg-activity-details-meta">{meta.join(" · ")}</div>
          </div>
        </div>
      }
      onClose={onClose}
      className="dg-activity-details-modal"
    >
      <ActivityViewBody view={view} subjectIsPage={subjectIsPage} />
      {showFullRecord ? (
        <FullRecords entries={group ? group.members : [entry]} timeZone={timeZone} />
      ) : null}
    </Modal>
  );
}

/** One entry's details; kept for callers that open a single row. */
export function ActivityDetailsDialog({
  entry,
  ...props
}: {
  entry: ActivityEntryLike;
  onClose: () => void;
  timeZone?: string | null;
  showOrganization?: boolean;
  subjectIsPage?: boolean;
}) {
  return <ActivityItemDialog item={entry} {...props} />;
}

/** A level holding more than this many people, or days, starts folded. */
export const ACTIVITY_FOLD_AFTER = 3;

function ActivityViewBody({ view, subjectIsPage }: { view: ActivityView; subjectIsPage: boolean }) {
  const showNames = view.people.length > 1 || (!subjectIsPage && view.runRows.length === 0);
  const foldPeople = view.people.length > ACTIVITY_FOLD_AFTER;
  return (
    <div className="dg-activity-details">
      {view.summary ? <p className="dg-activity-details-summary">{view.summary}</p> : null}
      <FoldList folded={foldPeople}>
        {view.people.map((person) => (
          <PersonDays
            key={person.key}
            person={person}
            showName={showNames && view.people.length > 1}
            startFolded={foldPeople}
          />
        ))}
      </FoldList>
      {view.fields.length > 0 ? <FieldTable title={view.fieldsTitle} fields={view.fields} /> : null}
      {view.runRows.length > 0 ? (
        <ul className="dg-activity-run-list">
          {view.runRows.map((row, index) => (
            <li key={`${row.name}:${index}`} className="dg-activity-run-row">
              <div className="min-w-0">
                <div className="dg-activity-run-name">{row.name}</div>
                {row.detail ? <div className="dg-activity-run-detail">{row.detail}</div> : null}
              </div>
              {row.tag ? (
                <span className="dg-activity-day-tag" data-tag={row.tag}>
                  {row.tag}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {view.facts.length > 0 ? <FactRows items={view.facts} /> : null}
    </div>
  );
}

const DAY_TAGS: Record<ActivityDayChange["kind"], string> = {
  added: "New",
  changed: "Changed",
  removed: "Removed",
};

/** Folded rows sit close together; an open level keeps its own spacing. */
function FoldList({
  folded,
  nested = false,
  children,
}: {
  folded: boolean;
  nested?: boolean;
  children: React.ReactNode;
}) {
  if (!folded && !nested) return <>{children}</>;
  return (
    <div className="dg-activity-fold-list" data-folded={folded} data-nested={nested}>
      {children}
    </div>
  );
}

function FoldChevron() {
  return (
    <ChevronRight className="dg-activity-fold-chevron" size={16} strokeWidth={2} aria-hidden />
  );
}

function PersonDays({
  person,
  showName,
  startFolded,
}: {
  person: ActivityPersonDays;
  showName: boolean;
  startFolded: boolean;
}) {
  const foldable = showName && startFolded;
  const [open, setOpen] = useState(!foldable);
  const name = person.name ?? "Someone";
  const count = <span className="dg-activity-person-count">{describeDays(person.days)}</span>;
  const foldDays = person.days.length > ACTIVITY_FOLD_AFTER;
  return (
    <section className="dg-activity-person" data-folded={foldable ? !open : undefined}>
      {foldable ? (
        <h3 className="dg-type-content-group-heading dg-activity-person-heading">
          <button
            type="button"
            className="dg-activity-fold"
            aria-expanded={open}
            onClick={() => setOpen((value) => !value)}
          >
            <FoldChevron />
            <span className="dg-activity-fold-name">{name}</span>
            {count}
          </button>
        </h3>
      ) : showName ? (
        <div className="dg-activity-person-heading">
          <h3 className="dg-type-content-group-heading">{name}</h3>
          {count}
        </div>
      ) : null}
      {open ? (
        <FoldList folded={foldDays} nested={foldable}>
          {person.days.map((day) => (
            <DayChange key={`${day.empId}:${day.date}`} day={day} startFolded={foldDays} />
          ))}
        </FoldList>
      ) : null}
    </section>
  );
}

function DayChange({ day, startFolded }: { day: ActivityDayChange; startFolded: boolean }) {
  const [open, setOpen] = useState(!startFolded);
  const date = formatDate(day.date, { weekday: "short", month: "short", day: "numeric" });
  const tag = (
    <span className="dg-activity-day-tag" data-tag={DAY_TAGS[day.kind]}>
      {DAY_TAGS[day.kind]}
    </span>
  );
  const card = (
    <ShiftChangeCard
      change={day.change}
      layout="responsive"
      showOneSideHeading={false}
      className="dg-activity-day-card"
    />
  );
  if (!startFolded) {
    return (
      <div className="dg-activity-day">
        <div className="dg-activity-day-head">
          <span>{date}</span>
          {tag}
        </div>
        {card}
      </div>
    );
  }
  return (
    <div className="dg-activity-day" data-folded={!open}>
      <button
        type="button"
        className="dg-activity-fold dg-activity-day-fold"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <FoldChevron />
        <span className="dg-activity-fold-date">{date}</span>
        <span className="dg-activity-fold-line">
          <ActivityLineText line={dayChangeLine(day)} />
        </span>
        {tag}
      </button>
      {open ? card : null}
    </div>
  );
}

function FieldTable({ title, fields }: { title: string | null; fields: DetailItem[] }) {
  return (
    <table className="dg-activity-fields">
      <thead>
        <tr>
          <th scope="col">{title ?? "Change"}</th>
          <th scope="col">Before</th>
          <th scope="col">After</th>
        </tr>
      </thead>
      <tbody>
        {fields.map((field) => (
          <tr key={`${field.label}:${field.after}`}>
            <th scope="row">{field.label}</th>
            <td className="dg-activity-fields-before">{field.before}</td>
            <td className={cn("dg-activity-fields-after")}>
              <mark>{field.after}</mark>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Everything recorded, one record per entry; a run's records start folded. */
function FullRecords({
  entries,
  timeZone,
}: {
  entries: ActivityEntryLike[];
  timeZone: string | null;
}) {
  if (entries.length === 1) {
    return (
      <section className="dg-activity-record">
        <h3 className="dg-type-content-group-heading">Full record</h3>
        <FullRecord entry={entries[0]} timeZone={timeZone} />
      </section>
    );
  }
  return (
    <section className="dg-activity-record">
      <h3 className="dg-type-content-group-heading">Full records</h3>
      <FoldList folded>
        {entries.map((entry, index) => (
          <FoldedRecord key={`${entry.createdAt}:${index}`} entry={entry} timeZone={timeZone} />
        ))}
      </FoldList>
    </section>
  );
}

function FoldedRecord({ entry, timeZone }: { entry: ActivityEntryLike; timeZone: string | null }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="dg-activity-day" data-folded={!open}>
      <button
        type="button"
        className="dg-activity-fold dg-activity-day-fold"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <FoldChevron />
        <span className="dg-activity-fold-date">
          {formatActivityTime(entry.createdAt, timeZone)}
        </span>
        <span className="dg-activity-fold-line">{describeAction(entry)}</span>
      </button>
      {open ? <FullRecord entry={entry} timeZone={timeZone} /> : null}
    </div>
  );
}

function FullRecord({ entry, timeZone }: { entry: ActivityEntryLike; timeZone: string | null }) {
  const details = recordedDetails(entry.details);
  return (
    <>
      <FactRows items={recordFacts(entry, timeZone)} />
      {details.length > 0 ? (
        <>
          <h4 className="dg-type-field-title">Recorded details</h4>
          <FactRows items={details} />
        </>
      ) : null}
    </>
  );
}

function FactRows({ items }: { items: DetailItem[] }) {
  return (
    <dl className="dg-activity-facts">
      {items.map((item) => (
        <div key={`${item.label}:${item.value}`}>
          <dt>{item.label}</dt>
          <dd>{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}
