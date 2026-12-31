"use client";

import type { RequestSectionKey } from "@dubgrid/domain";
import type { ReactNode } from "react";
import { Button } from "@/components/Button";
import { MaybeHint } from "@/components/ui/hint";
import { RequesterFace, showsRequesterFaces, type RequesterOf } from "./RequesterFace";
import { InlineSwapMark } from "./RequestDetailParts";
import { RequestPeriodBand } from "./RequestPeriodBand";
import { RequestWaitingRow } from "./RequestRows";
import type { ShiftRequest } from "@/types";

export interface ActiveRequestGroup {
  key: string;
  title: string;
  /** The section the rows sit in, whose heading they never repeat; absent in search results. */
  section?: RequestSectionKey;
  /** Every request the group holds, shown or not; null when they all show. */
  count: number | null;
  requests: ShiftRequest[];
  /** See all, or Show more. */
  action?: { label: string; ariaLabel: string; onClick: () => void };
  /** A stretch of one long list, such as Next week, rather than a section of the page. */
  isPeriod?: boolean;
}

export interface ActiveRequestRow {
  weekday: string;
  date: string;
  who: string;
  /** The other person on a swap, named after the swap symbol. */
  swapsWith?: string | null;
  summary: string;
  waiting: string | null;
  timeLeft: string | null;
  /** The expiry in full: "Expires Dec 20, 3:40 PM". */
  timeLeftHint?: string | null;
}

interface RequestActiveListProps {
  groups: ActiveRequestGroup[];
  openId: string | null;
  focusId: string | null;
  onToggle: (requestId: string) => void;
  describeRow: (request: ShiftRequest, section?: RequestSectionKey) => ActiveRequestRow;
  requesterOf: RequesterOf;
  viewerEmpId: string | null;
  /** The answer the row offers, or a decided request's outcome. */
  renderRowActions: (request: ShiftRequest) => ReactNode;
  renderDetails: (request: ShiftRequest) => ReactNode;
  compact: boolean;
}

const spokenWho = (row: ActiveRequestRow) =>
  row.swapsWith ? `${row.who} swaps with ${row.swapsWith}` : row.who;

const countLabel = (count: number) => count.toLocaleString("en-US");

function GroupHeader({ group, idPrefix }: { group: ActiveRequestGroup; idPrefix: string }) {
  const headingId = `${idPrefix}-${group.key}`;
  if (group.isPeriod) {
    return (
      <RequestPeriodBand as="h4" count={group.count} headingId={headingId} title={group.title} />
    );
  }
  return (
    <div
      style={{
        display: "flex",
        alignItems: "baseline",
        justifyContent: "space-between",
        gap: 12,
        padding: "20px 0 8px",
      }}
    >
      <span style={{ display: "flex", alignItems: "baseline", gap: 8, minWidth: 0 }}>
        <h3
          id={headingId}
          style={{
            margin: 0,
            fontSize: "var(--dg-fs-label)",
            fontWeight: 600,
            color: "var(--dg-color-text-primary)",
          }}
        >
          {group.title}
        </h3>
        {group.count == null ? null : (
          <span
            className="dg-tabular-nums"
            style={{ fontSize: "var(--dg-fs-footnote)", color: "var(--dg-color-text-muted)" }}
          >
            {countLabel(group.count)}
          </span>
        )}
      </span>
      {group.action ? (
        <Button
          type="button"
          className="dg-btn dg-btn-ghost"
          aria-label={group.action.ariaLabel}
          onClick={group.action.onClick}
          style={{ fontSize: "var(--dg-fs-caption)", padding: "4px 8px" }}
        >
          {group.action.label}
        </Button>
      ) : null}
    </div>
  );
}

/**
 * Requests as one row each: the day, who, what they asked, and the answer on
 * the row, or what came of it. A row opens in place to the request's details,
 * where the decision note lives.
 */
export function RequestActiveList({
  groups,
  openId,
  focusId,
  onToggle,
  describeRow,
  requesterOf,
  viewerEmpId,
  renderRowActions,
  renderDetails,
  compact,
}: RequestActiveListProps) {
  return (
    <div>
      {groups.map((group) => {
        const withFaces = showsRequesterFaces(group.requests, viewerEmpId);
        return (
          <section key={group.key} aria-labelledby={`request-group-${group.key}`}>
            <GroupHeader group={group} idPrefix="request-group" />
            <ul
              style={{
                listStyle: "none",
                margin: 0,
                padding: 0,
                borderTop: group.isPeriod ? undefined : "1px solid var(--dg-color-border-subtle)",
              }}
            >
              {group.requests.map((request) => {
                const row = describeRow(request, group.section);
                return (
                  <RequestWaitingRow
                    key={request.id}
                    requestId={request.id}
                    detailsId={`request-details-${group.key}-${request.id}`}
                    dataTour="request-waiting"
                    weekday={row.weekday}
                    date={row.date}
                    face={
                      withFaces ? (
                        <RequesterFace request={request} requesterOf={requesterOf} />
                      ) : null
                    }
                    who={
                      <>
                        {row.who}
                        {row.swapsWith ? (
                          <>
                            {"\u00a0"}
                            <InlineSwapMark /> {row.swapsWith}
                          </>
                        ) : null}
                      </>
                    }
                    spoken={`${spokenWho(row)}, ${row.summary}`}
                    summary={row.summary}
                    waiting={row.waiting}
                    timeLeft={
                      row.timeLeft ? (
                        <MaybeHint content={row.timeLeftHint}>
                          <span
                            className="dg-tabular-nums"
                            style={{
                              flex: compact ? 1 : undefined,
                              fontSize: "var(--dg-fs-footnote)",
                              color: "var(--dg-color-text-muted)",
                              whiteSpace: compact ? undefined : "nowrap",
                            }}
                          >
                            {row.timeLeft}
                          </span>
                        </MaybeHint>
                      ) : null
                    }
                    actions={renderRowActions(request)}
                    isOpen={openId === request.id}
                    isFocused={focusId === request.id}
                    onToggle={() => onToggle(request.id)}
                    compact={compact}
                  >
                    {renderDetails(request)}
                  </RequestWaitingRow>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
