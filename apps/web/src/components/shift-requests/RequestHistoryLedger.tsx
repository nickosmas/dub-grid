"use client";

import type { ReactNode } from "react";
import { REQUEST_PAGE_SIZE, type RequestPeriodGroup } from "@dubgrid/domain";
import { Button } from "@/components/Button";
import { requestMomentParts } from "@/lib/shift-request-rows";
import type { ShiftRequest } from "@/types";
import { RequestPeriodBand } from "./RequestPeriodBand";
import { RequestPastRow } from "./RequestRows";

interface RequestHistoryLedgerProps {
  periods: RequestPeriodGroup<ShiftRequest>[];
  openId: string | null;
  onToggle: (requestId: string) => void;
  describeRow: (request: ShiftRequest) => { title: string; summary: string };
  renderPill: (request: ShiftRequest) => ReactNode;
  /** The asker's face, badged with what the request did. */
  renderFace: (request: ShiftRequest) => ReactNode;
  renderDetails: (request: ShiftRequest) => ReactNode;
  shownCount: number;
  /** Every request the filters match; null until the first page says. */
  total: number | null;
  hasMore: boolean;
  loadingMore: boolean;
  /** The last try for another page failed; the button tries it again. */
  loadMoreFailed?: boolean;
  onLoadMore: () => void;
  /** "Show older", or "Show newer" when the oldest decisions come first. */
  loadMoreLabel: string;
  /** The organization's, as the periods are grouped. */
  timeZone: string;
  compact: boolean;
}

/**
 * Decided requests as one row each, under Today, Last week or the month they
 * were decided. A row opens in place to the request's full details; older ones
 * load a page at a time.
 */
export function RequestHistoryLedger({
  periods,
  openId,
  onToggle,
  describeRow,
  renderPill,
  renderFace,
  renderDetails,
  shownCount,
  total,
  hasMore,
  loadingMore,
  loadMoreFailed = false,
  onLoadMore,
  loadMoreLabel,
  timeZone,
  compact,
}: RequestHistoryLedgerProps) {
  return (
    <div>
      {periods.map((period) => (
        <section key={period.key} aria-labelledby={`request-history-${period.key}`}>
          <RequestPeriodBand
            as="h3"
            count={period.count}
            headingId={`request-history-${period.key}`}
            title={period.title}
          />
          <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
            {period.items.map((request) => {
              const { title, summary } = describeRow(request);
              const decided = requestMomentParts(request.resolvedAt ?? request.createdAt, timeZone);
              return (
                <RequestPastRow
                  key={request.id}
                  requestId={request.id}
                  detailsId={`request-history-details-${request.id}`}
                  date={decided.date}
                  time={decided.time}
                  face={renderFace(request)}
                  title={title}
                  summary={summary}
                  pill={renderPill(request)}
                  isOpen={openId === request.id}
                  onToggle={() => onToggle(request.id)}
                  compact={compact}
                >
                  {renderDetails(request)}
                </RequestPastRow>
              );
            })}
          </ul>
        </section>
      ))}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 10,
          padding: "20px 0 8px",
        }}
      >
        {total !== null && (hasMore || shownCount > REQUEST_PAGE_SIZE) ? (
          <span
            className="dg-tabular-nums"
            style={{ fontSize: "var(--dg-fs-footnote)", color: "var(--dg-color-text-muted)" }}
          >
            Showing {shownCount.toLocaleString("en-US")} of {total.toLocaleString("en-US")}
          </span>
        ) : null}
        {hasMore && loadMoreFailed && !loadingMore ? (
          <span
            role="alert"
            style={{ fontSize: "var(--dg-fs-footnote)", color: "var(--dg-color-text-primary)" }}
          >
            Couldn&apos;t load more requests.
          </span>
        ) : null}
        {hasMore ? (
          <Button
            type="button"
            className="dg-btn dg-btn-secondary"
            loading={loadingMore}
            onClick={onLoadMore}
          >
            {loadMoreFailed && !loadingMore ? "Try again" : loadMoreLabel}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
