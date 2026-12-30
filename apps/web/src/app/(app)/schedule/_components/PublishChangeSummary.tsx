"use client";

import { parseLocalDateKey, type WorkLimitPerson } from "@dubgrid/schedule-core";
import DraftReviewSummary from "@/components/DraftReviewSummary";
import { WorkLimitBox, type WorkLimitWords } from "@/components/schedule/work-limit-box";
import { BANNER_SURFACE, BannerIcon } from "@/components/ui/Banner";
import { PersonAvatar } from "@/components/ui/person-avatar";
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
    points.push("Includes other editors' drafts.");
  }
  if (activeEditors.length > 0) {
    points.push(
      activeEditors.length === 1
        ? "Another editor's unsaved changes won't be published."
        : `${activeEditors.length} other editors' unsaved changes won't be published.`,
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

const DAYS_NAMED = 3;
const SHORT_DAY = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  month: "short",
  day: "numeric",
});

/** What moved while the publisher was reading, so they check it before it goes live. */
function ChangedWhileReviewing({
  days,
  words,
}: {
  days: readonly string[];
  words: WorkLimitWords;
}) {
  const more = days.length - DAYS_NAMED;
  return (
    <section
      role="status"
      className={`${BANNER_SURFACE} px-3.5 py-3 text-[13px] font-normal leading-[1.45]`}
    >
      <div className="flex items-center gap-2.5">
        <BannerIcon tone="warning" />
        <span>
          <span className="font-semibold">The schedule changed while you were reviewing.</span>{" "}
          Check the changes, then publish.
        </span>
      </div>
      {days.length > 0 ? (
        <ul className="m-0 mt-2 flex list-none flex-col gap-2 p-0">
          {days.slice(0, DAYS_NAMED).map((day) => {
            const [employeeId = "", dateKey = ""] = day.split("_");
            const name = words.personName(employeeId);
            return (
              <li key={day} className="flex items-center gap-2.5">
                <PersonAvatar
                  person={words.personAvatar?.(employeeId) ?? { id: employeeId }}
                  name={name}
                  size={28}
                />
                <span className="min-w-0 flex-1 font-semibold">{name}</span>
                <span className="dg-tabular-nums text-[var(--dg-color-text-muted)]">
                  {SHORT_DAY.format(parseLocalDateKey(dateKey))}
                </span>
              </li>
            );
          })}
          {more > 0 ? <li>{`${more} more ${more === 1 ? "day" : "days"} changed.`}</li> : null}
        </ul>
      ) : null}
    </section>
  );
}

export function PublishChangeSummary({
  editorRows,
  points = [],
  workLimits = [],
  workLimitWords = { personName: () => "Someone" },
  changed = false,
  changedDays = [],
}: {
  editorRows: PublishEditorRow[];
  /** From `publishSummaryPoints`; only a lone point is written into the message. */
  points?: string[];
  /** Everyone the publish leaves over a work limit; listed, never blocking. */
  workLimits?: ReadonlyArray<WorkLimitPerson>;
  workLimitWords?: WorkLimitWords;
  /** The drafts moved after the popup opened. */
  changed?: boolean;
  /** Which days, as `empId_YYYY-MM-DD`. */
  changedDays?: readonly string[];
}) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {changed ? <ChangedWhileReviewing days={changedDays} words={workLimitWords} /> : null}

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

      <WorkLimitBox people={workLimits} words={workLimitWords} />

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
