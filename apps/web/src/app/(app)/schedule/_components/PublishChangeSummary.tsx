"use client";

import {
  groupWorkLimits,
  workLimitsPhrase,
  workLimitLineText,
  type WorkLimitBreak,
} from "@dubgrid/schedule-core";
import DraftReviewSummary from "@/components/DraftReviewSummary";
import { Banner } from "@/components/ui/Banner";
import { UNATTRIBUTED_EDITOR_ID, type EditorDraftBreakdown } from "@/lib/publish-attribution";

export interface PublishEditorRow extends EditorDraftBreakdown {
  name: string | null;
  isOnline: boolean;
}

/** Someone on the schedule right now, whether or not they have drafts yet. */
export interface PublishActiveEditor {
  userId: string;
  name: string;
}

function editorLabel(row: PublishEditorRow): string {
  if (row.isCurrentUser) return "Your drafts";
  if (row.editorId === UNATTRIBUTED_EDITOR_ID) return "Unattributed drafts";
  // A name that never resolved still gets a card: the counts are real even
  // when the person cannot be identified.
  return row.name ?? "Another editor";
}

/**
 * Body of the publish confirmation.
 *
 * Publishing commits every draft in the window, other editors' included, so the
 * dialog breaks the changes down per editor rather than only totalling them.
 * It mirrors the discard dialog's card layout, and reuses the same summary
 * component, so the two schedule-wide decisions read the same way.
 */
/** What publishing does to coverage, counted on cells that have not started. */
export interface PublishCoverageChange {
  opened: number;
  closed: number;
  /** Some dates in the window were never published, so only the rest are compared. */
  partial: boolean;
}

export function publishCoverageChangeText(change: PublishCoverageChange): string {
  const where = change.partial ? " on dates already published" : "";
  if (change.opened === 0 && change.closed === 0) {
    return `This publish doesn't open or close any gap${where}.`;
  }
  const opens =
    change.opened === 0
      ? "opens no gaps"
      : `opens ${change.opened} ${change.opened === 1 ? "gap" : "gaps"}`;
  const closes = change.closed === 0 ? "closes none" : `closes ${change.closed}`;
  return `This publish ${opens} and ${closes}${where}.`;
}

/** Everyone a publish leaves over a work limit (60b). */
export interface PublishWorkLimitPerson {
  employeeId: string;
  breaks: WorkLimitBreak[];
}

export function publishWorkLimitHeading(count: number): string {
  return count === 1
    ? "1 person will be over a work limit:"
    : `${count} people will be over a work limit:`;
}

/** A person's lines under their name; one person needs no name, the heading has it. */
export interface PublishWorkLimitGroup {
  name: string | null;
  lines: string[];
}

/**
 * "Laura Marshall will be over these work limits:" then a line each, or with
 * several people a count, then each name once with its lines. The viewer's
 * own limits say "You".
 */
export function publishWorkLimitText(
  people: ReadonlyArray<PublishWorkLimitPerson>,
  nameOf: (employeeId: string) => string,
  selfId: string | null = null,
): { heading: string; groups: PublishWorkLimitGroup[] } {
  const named = (employeeId: string) => (employeeId === selfId ? "You" : nameOf(employeeId));
  const lines = (breaks: WorkLimitBreak[]) => groupWorkLimits(breaks).map(workLimitLineText);
  if (people.length === 1) {
    const [{ employeeId, breaks }] = people;
    return {
      heading: `${named(employeeId)} will be over ${workLimitsPhrase(breaks)}:`,
      groups: [{ name: null, lines: lines(breaks) }],
    };
  }
  return {
    heading: publishWorkLimitHeading(people.length),
    groups: people.map(({ employeeId, breaks }) => ({
      name: named(employeeId),
      lines: lines(breaks),
    })),
  };
}

export function PublishWorkLimits({
  people,
  nameOf,
  selfId = null,
}: {
  people: ReadonlyArray<PublishWorkLimitPerson>;
  nameOf: (employeeId: string) => string;
  selfId?: string | null;
}) {
  if (people.length === 0) return null;
  const { heading, groups } = publishWorkLimitText(people, nameOf, selfId);
  return (
    <Banner tone="warning" role="status" aria-label="Work limits" title={heading}>
      {groups.map((group, index) => (
        <span key={group.name ?? index} className="flex flex-col">
          {group.name ? <span className="font-semibold">{group.name}</span> : null}
          {group.lines.map((line) => (
            <span key={line}>{line}</span>
          ))}
        </span>
      ))}
    </Banner>
  );
}

/**
 * What publishing does. Two or more go in the dialog's summary box; a single
 * one reads as a sentence in the summary's message instead.
 */
export function publishSummaryPoints({
  editorRows,
  activeEditors = [],
  coverageGapCount,
  coverageChange = null,
  discardedPastChanges = 0,
}: {
  editorRows: PublishEditorRow[];
  /** Other people on the schedule right now, drafts or not. */
  activeEditors?: PublishActiveEditor[];
  coverageGapCount: number;
  /** Null when the organization has no coverage requirements. */
  coverageChange?: PublishCoverageChange | null;
  /** Drafts on days before today, which the publish discards (F-253, F-269). */
  discardedPastChanges?: number;
}): string[] {
  const points: string[] = [];
  if (discardedPastChanges > 0) {
    points.push(
      `${discardedPastChanges} ${
        discardedPastChanges === 1 ? "change" : "changes"
      } to days before today can't be published and will be discarded. Use Correct this day to change a past day.`,
    );
  }
  if (editorRows.some((row) => !row.isCurrentUser)) {
    points.push("Drafts from other editors are included, not just your own.");
  }
  if (activeEditors.length > 0) {
    points.push(
      activeEditors.length === 1
        ? "Anything the other editor on the schedule hasn't saved yet won't be published."
        : `Anything the ${activeEditors.length} other editors on the schedule haven't saved yet won't be published.`,
    );
  }
  if (coverageChange) points.push(publishCoverageChangeText(coverageChange));
  if (coverageGapCount > 0) {
    points.push(
      `${coverageGapCount} coverage gap${coverageGapCount === 1 ? "" : "s"} remain${
        coverageGapCount === 1 ? "s" : ""
      } in this period.`,
    );
  }
  return points;
}

export function PublishChangeSummary({
  editorRows,
  points = [],
  workLimits = [],
  nameOf = () => "Someone",
  selfId = null,
}: {
  editorRows: PublishEditorRow[];
  /** From `publishSummaryPoints`; only a lone point is written into the message. */
  points?: string[];
  /** Everyone the publish leaves over a work limit; listed, never blocking. */
  workLimits?: ReadonlyArray<PublishWorkLimitPerson>;
  nameOf?: (employeeId: string) => string;
  /** The viewer's own employee, whose limits say "You". */
  selfId?: string | null;
}) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {points.length === 1 ? (
        <p
          style={{
            margin: 0,
            fontSize: "var(--dg-fs-body-sm)",
            lineHeight: 1.5,
            color: "var(--dg-color-text-secondary)",
          }}
        >
          {points[0]}
        </p>
      ) : null}

      <PublishWorkLimits people={workLimits} nameOf={nameOf} selfId={selfId} />

      {editorRows.length > 0 && (
        <div
          style={{
            display: "grid",
            gridTemplateColumns:
              editorRows.length > 1 ? "repeat(auto-fit, minmax(220px, 1fr))" : "1fr",
            gap: 10,
          }}
        >
          {editorRows.map((row) => (
            <DraftReviewSummary
              key={row.editorId}
              title={editorLabel(row)}
              description={row.isOnline && !row.isCurrentUser ? "On the schedule now" : undefined}
              breakdown={row}
              emptyMessage="No unpublished changes"
            />
          ))}
        </div>
      )}
    </div>
  );
}
