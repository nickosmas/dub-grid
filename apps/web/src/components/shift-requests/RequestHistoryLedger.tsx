"use client";

import { ChevronDown } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/Button";
import type { ShiftRequest } from "@/types";
import type { HistoryMonth } from "@/components/shift-requests/request-history";

interface RequestHistoryLedgerProps {
  months: HistoryMonth<ShiftRequest>[];
  openId: string | null;
  onToggle: (requestId: string) => void;
  describeRow: (request: ShiftRequest) => { title: string; summary: string };
  renderPill: (request: ShiftRequest) => ReactNode;
  renderDetails: (request: ShiftRequest) => ReactNode;
  shownCount: number;
  /** Every request the filters match; null until the first page says. */
  total: number | null;
  hasMore: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
  compact: boolean;
}

function decidedParts(request: ShiftRequest): { date: string; time: string } {
  const at = new Date(request.resolvedAt ?? request.createdAt);
  return {
    date: at.toLocaleDateString("en-US", { month: "short", day: "numeric" }),
    time: at.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }),
  };
}

/**
 * Decided requests as one row each under the month they were decided, the
 * newest first. A row opens in place to the request's full details; older
 * months load a page at a time.
 */
export function RequestHistoryLedger({
  months,
  openId,
  onToggle,
  describeRow,
  renderPill,
  renderDetails,
  shownCount,
  total,
  hasMore,
  loadingMore,
  onLoadMore,
  compact,
}: RequestHistoryLedgerProps) {
  const columns = compact ? "64px minmax(0, 1fr) 16px" : "64px minmax(0, 1fr) auto 16px";

  return (
    <div>
      {months.map((month) => (
        <section key={month.key} aria-labelledby={`request-history-${month.key}`}>
          <div
            style={{
              position: "sticky",
              top: 0,
              zIndex: 1,
              display: "flex",
              alignItems: "baseline",
              gap: 8,
              padding: "14px 8px 8px",
              background: "var(--dg-color-surface)",
              borderBottom: "1px solid var(--dg-color-border)",
            }}
          >
            <h3
              id={`request-history-${month.key}`}
              style={{
                margin: 0,
                fontSize: "var(--dg-fs-caption)",
                fontWeight: 600,
                color: "var(--dg-color-text-primary)",
              }}
            >
              {month.label}
            </h3>
            <span
              className="dg-tabular-nums"
              style={{ fontSize: "var(--dg-fs-footnote)", color: "var(--dg-color-text-muted)" }}
            >
              {month.count.toLocaleString("en-US")}
            </span>
          </div>
          <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
            {month.requests.map((request) => {
              const isOpen = openId === request.id;
              const { title, summary } = describeRow(request);
              const decided = decidedParts(request);
              const detailsId = `request-history-details-${request.id}`;
              return (
                <li
                  key={request.id}
                  data-request-id={request.id}
                  style={{ borderBottom: "1px solid var(--dg-color-border-subtle)" }}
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
                      background: isOpen ? "var(--dg-color-surface-hover)" : "transparent",
                      textAlign: "left",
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
                    <span style={{ minWidth: 0, display: "flex", flexDirection: "column", gap: 2 }}>
                      <span
                        style={{
                          fontSize: "var(--dg-fs-caption)",
                          fontWeight: 600,
                          color: "var(--dg-color-text-primary)",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {title}
                      </span>
                      <span
                        className="dg-tabular-nums"
                        style={{
                          fontSize: "var(--dg-fs-footnote)",
                          color: "var(--dg-color-text-secondary)",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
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
                        transition: "transform 150ms ease",
                        transform: isOpen ? "rotate(180deg)" : "none",
                      }}
                    />
                  </Button>
                  {isOpen ? (
                    <div
                      id={detailsId}
                      style={{
                        padding: compact ? "4px 8px 16px" : "4px 38px 18px 86px",
                        maxWidth: compact ? undefined : 680,
                      }}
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
        {total !== null ? (
          <span
            className="dg-tabular-nums"
            style={{ fontSize: "var(--dg-fs-footnote)", color: "var(--dg-color-text-muted)" }}
          >
            Showing {shownCount.toLocaleString("en-US")} of {total.toLocaleString("en-US")}
          </span>
        ) : null}
        {hasMore ? (
          <Button
            type="button"
            className="dg-btn dg-btn-secondary"
            loading={loadingMore}
            onClick={onLoadMore}
          >
            Show older
          </Button>
        ) : (
          <span
            style={{ fontSize: "var(--dg-fs-footnote)", color: "var(--dg-color-text-secondary)" }}
          >
            That&apos;s everything for these filters.
          </span>
        )}
      </div>
    </div>
  );
}
