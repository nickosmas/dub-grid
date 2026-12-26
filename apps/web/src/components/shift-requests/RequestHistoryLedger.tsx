"use client";

import { ChevronDown } from "lucide-react";
import type { ReactNode } from "react";
import { REQUEST_PAGE_SIZE, type RequestPeriodGroup } from "@dubgrid/domain";
import { Button } from "@/components/Button";
import { requestMomentParts } from "@/lib/shift-request-rows";
import type { ShiftRequest } from "@/types";
import { RequestPeriodBand } from "./RequestPeriodBand";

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
  const columns = compact ? "64px 28px minmax(0, 1fr) 16px" : "64px 32px minmax(0, 1fr) auto 16px";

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
              const isOpen = openId === request.id;
              const { title, summary } = describeRow(request);
              const decided = requestMomentParts(request.resolvedAt ?? request.createdAt, timeZone);
              const detailsId = `request-history-details-${request.id}`;
              return (
                <li
                  key={request.id}
                  data-request-id={request.id}
                  // An open request is a card of its own, clear of the band
                  // above and the rows below, never a gray run into the band.
                  style={
                    isOpen
                      ? {
                          margin: "8px 0 12px",
                          border: "1px solid var(--dg-color-border)",
                          borderRadius: "var(--dg-radius-lg)",
                          background: "var(--dg-color-surface)",
                        }
                      : { borderBottom: "1px solid var(--dg-color-border-subtle)" }
                  }
                >
                  <Button
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={detailsId}
                    onClick={() => onToggle(request.id)}
                    className="hover:bg-[var(--dg-color-surface-hover)]"
                    style={{
                      width: "100%",
                      display: "grid",
                      gridTemplateColumns: columns,
                      alignItems: "center",
                      columnGap: compact ? 10 : 14,
                      padding: "10px 8px",
                      margin: 0,
                      border: "none",
                      borderRadius: "var(--dg-radius-md)",
                      background: "transparent",
                      textAlign: "left",
                      // Buttons keep to one line; a row's words wrap.
                      whiteSpace: "normal",
                      font: "inherit",
                      color: "inherit",
                      cursor: "pointer",
                    }}
                  >
                    <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                      <span
                        className="dg-tabular-nums"
                        style={{
                          fontSize: "var(--dg-fs-caption)",
                          fontWeight: 500,
                          color: "var(--dg-color-text-primary)",
                        }}
                      >
                        {decided.date}
                      </span>
                      <span
                        className="dg-tabular-nums"
                        style={{
                          fontSize: "var(--dg-fs-footnote)",
                          color: "var(--dg-color-text-muted)",
                        }}
                      >
                        {decided.time}
                      </span>
                    </span>
                    {renderFace(request)}
                    <span style={{ minWidth: 0, display: "flex", flexDirection: "column", gap: 2 }}>
                      <span
                        style={{
                          fontSize: "var(--dg-fs-caption)",
                          fontWeight: 600,
                          color: "var(--dg-color-text-primary)",
                          overflowWrap: "anywhere",
                        }}
                      >
                        {title}
                      </span>
                      <span
                        className="dg-tabular-nums"
                        style={{
                          fontSize: "var(--dg-fs-footnote)",
                          color: "var(--dg-color-text-secondary)",
                          overflowWrap: "anywhere",
                        }}
                      >
                        {summary}
                      </span>
                      {compact ? (
                        <span style={{ display: "flex", marginTop: 4 }}>{renderPill(request)}</span>
                      ) : null}
                    </span>
                    {compact ? null : renderPill(request)}
                    <ChevronDown
                      size={16}
                      aria-hidden="true"
                      color="var(--dg-color-text-muted)"
                      style={{
                        transition: "transform var(--dg-duration-fast) ease",
                        transform: isOpen ? "rotate(180deg)" : "none",
                      }}
                    />
                  </Button>
                  {isOpen ? (
                    <div
                      id={detailsId}
                      style={{ padding: compact ? "4px 8px 16px" : "4px 16px 18px" }}
                    >
                      {renderDetails(request)}
                    </div>
                  ) : null}
                </li>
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
            We couldn&apos;t load more requests.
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
