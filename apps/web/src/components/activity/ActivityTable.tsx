"use client";

import React, { useLayoutEffect, useRef } from "react";
import { ChevronRight } from "lucide-react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Hint, MaybeHint } from "@/components/ui/hint";
import { hint } from "@/components/ui/hint.types";
import { TruncationHint } from "@/components/ui/truncation-hint";
import { PersonAvatar } from "@/components/ui/person-avatar";
import { useViewerUserId } from "@/lib/use-viewer-user-id";
import {
  formatActivityDayDate,
  formatActivityTime,
  formatActivityTimestamp,
  getAuditActorLabel,
  getAuditActorSecondaryLabel,
  type ActivityDayGroup,
} from "@/lib/activity-log-utils";
import { DUBGRID_SUPPORT_ACTOR_LABEL } from "@/lib/client-facing";
import { isActivityGroup, type ActivityListItem } from "@/lib/audit/grouping";
import { describeActivityItem, isHighRiskAction } from "@/lib/audit/activity-view";
import {
  ActivityKindIcon,
  ActivityLineText,
  activityActorPhrase,
  activityGroupTone,
  activityOrganization,
  formatActivityGroupTime,
  type ActivityEntryLike,
} from "./ActivityLogParts";

export type ActivityTableEntry = ActivityEntryLike & { id: string | number };

interface ActivityTableProps<T extends ActivityTableEntry> {
  /** Days of entries; a run of the same change by one person arrives as one group. */
  groups: ActivityDayGroup<ActivityListItem<T>>[];
  timeZone: string | null;
  /** On a person's own page, where headlines leave out their name. */
  subjectIsPage?: boolean;
  /** Gridmaster's platform-wide view: the organization column and High risk tags. */
  showOrganization?: boolean;
  /** The list is filtered to high-risk actions, so no row needs the tag. */
  highRiskOnly?: boolean;
  /**
   * True per-day totals for the period. A loaded page can hold fewer rows than
   * the day actually has, so prefer these when the caller knows them.
   */
  dayCounts?: Record<string, number>;
  onSelect: (item: ActivityListItem<T>) => void;
}

export function ActivityTable<T extends ActivityTableEntry>({
  groups,
  timeZone,
  subjectIsPage = false,
  showOrganization = false,
  highRiskOnly = false,
  dayCounts,
  onSelect,
}: ActivityTableProps<T>) {
  const shellRef = useRef<HTMLDivElement>(null);
  useStickyAtScrollEdge(shellRef);
  const columnCount = 4 + (showOrganization ? 1 : 0);

  return (
    <div ref={shellRef} className="dg-activity-table-shell" data-settings-table-layout="available">
      <Table scrollable={false} className="dg-activity-table">
        <TableHeader>
          <TableRow className="dg-activity-head-row hover:bg-transparent">
            <TableHead className="dg-activity-head--when dg-activity-wide">Time</TableHead>
            <TableHead className="w-full">Activity</TableHead>
            {showOrganization && (
              <TableHead className="dg-activity-head--identity dg-activity-wide">
                Organization
              </TableHead>
            )}
            <TableHead className="dg-activity-head--identity dg-activity-wide">By</TableHead>
            <TableHead className="w-10" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {groups.map((group) => (
            <React.Fragment key={group.dateKey}>
              <tr className="dg-activity-day-row">
                <th scope="colgroup" colSpan={columnCount} className="dg-activity-day-heading">
                  <div className="dg-activity-day-heading-inner">
                    <span className="dg-activity-day-label">{group.label}</span>
                    {/* The date and count wrap as one piece, so a narrow
                        heading never ends a line on the separator. */}
                    <span className="dg-activity-day-meta">
                      {group.label === "Today" || group.label === "Yesterday" ? (
                        <span className="dg-activity-day-date">
                          {formatActivityDayDate(group.dateKey)}
                        </span>
                      ) : null}
                      <DayCount count={dayCounts?.[group.dateKey] ?? group.entries.length} />
                    </span>
                  </div>
                </th>
              </tr>
              {group.entries.map((item) => (
                <ActivityRow
                  key={item.id}
                  item={item}
                  timeZone={timeZone}
                  subjectIsPage={subjectIsPage}
                  showOrganization={showOrganization}
                  showHighRisk={showOrganization && !highRiskOnly}
                  onSelect={onSelect}
                />
              ))}
            </React.Fragment>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

/**
 * A sticky heading stops at the scroll container's padding edge, so rows that
 * scroll past would still show in that padding above it. Pulling the sticky
 * offset up by the padding pins the heading flush to the visible top.
 */
function useStickyAtScrollEdge(shellRef: React.RefObject<HTMLDivElement | null>) {
  useLayoutEffect(() => {
    const shell = shellRef.current;
    if (!shell) return;
    let scroller = shell.parentElement;
    while (scroller && !/(auto|scroll)/.test(getComputedStyle(scroller).overflowY)) {
      scroller = scroller.parentElement;
    }
    if (!scroller) return;
    const container = scroller;
    const update = () => {
      const padding = parseFloat(getComputedStyle(container).paddingTop) || 0;
      shell.style.setProperty("--dg-activity-sticky-top", `${-padding}px`);
    };
    update();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(container);
    return () => observer.disconnect();
  }, [shellRef]);
}

function DayCount({ count }: { count: number }) {
  return (
    <>
      <span className="dg-activity-day-separator" aria-hidden>
        ·
      </span>
      <span className="dg-activity-day-count">
        {count} {count === 1 ? "event" : "events"}
      </span>
    </>
  );
}

function ActivityRow<T extends ActivityTableEntry>({
  item,
  timeZone,
  subjectIsPage,
  showOrganization,
  showHighRisk,
  onSelect,
}: {
  item: ActivityListItem<T>;
  timeZone: string | null;
  subjectIsPage: boolean;
  showOrganization: boolean;
  showHighRisk: boolean;
  onSelect: (item: ActivityListItem<T>) => void;
}) {
  const viewerId = useViewerUserId();
  const view = describeActivityItem(item, { viewerId, subjectIsPage });
  const group = isActivityGroup(item) ? item : null;
  const entry = group ? group.members[0] : (item as T);
  const time = group
    ? formatActivityGroupTime(group, timeZone)
    : formatActivityTime(entry.createdAt, timeZone);
  const by = activityActorPhrase(entry, viewerId);
  const byLabel = by === "By you" ? "You" : by === "Automatic" ? by : by.slice(3);
  const highRisk =
    showHighRisk &&
    (group ? group.members : [entry]).some((member) => isHighRiskAction(member.action));
  const organization = activityOrganization(entry);

  return (
    <TableRow
      className="dg-activity-row"
      data-activity-group={group ? "" : undefined}
      data-automatic={view.isSystem ? "" : undefined}
      tabIndex={0}
      aria-label={`${view.headline}. Open details`}
      onClick={() => onSelect(item)}
      onKeyDown={(event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        onSelect(item);
      }}
    >
      <TableCell className="dg-activity-cell dg-activity-cell--when dg-activity-wide">
        <MaybeHint
          content={formatActivityTimestamp(group ? group.startedAt : entry.createdAt, timeZone)}
        >
          <span className="dg-activity-time">{time}</span>
        </MaybeHint>
      </TableCell>

      <TableCell className="dg-activity-cell whitespace-normal">
        <div className="dg-activity-main">
          <ActivityKindIcon
            action={entry.action}
            tone={group ? activityGroupTone(group) : undefined}
          />
          <div className="min-w-0">
            <div className="dg-activity-description">
              {view.headline}
              {highRisk ? <span className="dg-activity-risk">High risk</span> : null}
            </div>
            <ActivityLineText line={view.line} />
            <div className="dg-activity-narrow-meta">
              {[showOrganization ? organization : null, time, byLabel].filter(Boolean).join(" · ")}
            </div>
          </div>
        </div>
      </TableCell>

      {showOrganization && (
        <TableCell className="dg-activity-cell dg-activity-cell--identity dg-activity-wide">
          <ActivityIdentity primary={organization} />
        </TableCell>
      )}

      <TableCell className="dg-activity-cell dg-activity-cell--identity dg-activity-wide">
        <ActivityIdentity
          primary={byLabel}
          secondary={getAuditActorSecondaryLabel(entry, viewerId)}
          face={<ActorFace entry={entry} />}
        />
      </TableCell>

      <TableCell className="dg-activity-cell dg-activity-cell--chevron">
        <ChevronRight size={14} strokeWidth={2.5} aria-hidden />
      </TableCell>
    </TableRow>
  );
}

/** Who did it, by their own name even where the row says "You"; none for the system or DubGrid support. */
function ActorFace({ entry }: { entry: ActivityEntryLike }) {
  if (!entry.actorId || !entry.actorName) return null;
  if (getAuditActorLabel(entry) === DUBGRID_SUPPORT_ACTOR_LABEL) return null;
  return (
    <PersonAvatar
      person={{ id: entry.actorId, avatarColor: entry.actorAvatarColor }}
      name={entry.actorName}
      size={22}
    />
  );
}

function ActivityIdentity({
  primary,
  secondary,
  face,
}: {
  primary: string;
  secondary?: string | null;
  face?: React.ReactNode;
}) {
  return (
    <div className="dg-activity-identity">
      {face}
      {secondary && secondary !== primary ? (
        // The name can cut off, so the hint repeats it above the email.
        <Hint content={[hint(primary), hint(secondary)]}>
          <span className="dg-activity-identity-primary">{primary}</span>
        </Hint>
      ) : (
        <TruncationHint content={primary}>
          <span className="dg-activity-identity-primary">{primary}</span>
        </TruncationHint>
      )}
    </div>
  );
}
