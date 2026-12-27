"use client";

import { ChevronDown } from "lucide-react";
import type { RequestSectionKey } from "@dubgrid/domain";
import type { ReactNode } from "react";
import { Button } from "@/components/Button";
import { Hint, MaybeHint } from "@/components/ui/hint";
import { hint } from "@/components/ui/hint.types";
import {
  REQUESTER_FACE_SIZE,
  RequesterFace,
  showsRequesterFaces,
  type RequesterOf,
} from "./RequesterFace";
import { InlineSwapMark } from "./RequestDetailParts";
import { RequestPeriodBand } from "./RequestPeriodBand";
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
                const isOpen = openId === request.id;
                const row = describeRow(request, group.section);
                const detailsId = `request-details-${group.key}-${request.id}`;
                const actions = renderRowActions(request);
                return (
                  <li
                    key={request.id}
                    data-request-id={request.id}
                    data-tour="request-waiting"
                    aria-current={focusId === request.id ? "true" : undefined}
                    style={{
                      borderBottom: "1px solid var(--dg-color-border-subtle)",
                      ...(focusId === request.id
                        ? {
                            outline: "2px solid var(--dg-color-border-focus)",
                            outlineOffset: -2,
                            borderRadius: "var(--dg-radius-md)",
                          }
                        : {}),
                    }}
                  >
                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: compact
                          ? "minmax(0, 1fr) 28px"
                          : "minmax(0, 1fr) auto 28px",
                        alignItems: "center",
                        columnGap: 10,
                        padding: "4px 0",
                        borderRadius: "var(--dg-radius-md)",
                        background: isOpen ? "var(--dg-color-surface-hover)" : "transparent",
                      }}
                    >
                      <Button
                        type="button"
                        aria-expanded={isOpen}
                        aria-controls={detailsId}
                        onClick={() => onToggle(request.id)}
                        style={{
                          display: "grid",
                          gridTemplateColumns: withFaces
                            ? `62px ${REQUESTER_FACE_SIZE}px minmax(0, 1fr)`
                            : "62px minmax(0, 1fr)",
                          alignItems: "center",
                          columnGap: 12,
                          minWidth: 0,
                          padding: "8px",
                          margin: 0,
                          border: "none",
                          background: "transparent",
                          textAlign: "left",
                          whiteSpace: "normal",
                          font: "inherit",
                          color: "inherit",
                          cursor: "pointer",
                        }}
                      >
                        <span
                          className="dg-tabular-nums"
                          style={{ display: "flex", flexDirection: "column", gap: 2 }}
                        >
                          <span
                            style={{
                              fontSize: "var(--dg-fs-footnote)",
                              color: "var(--dg-color-text-muted)",
                            }}
                          >
                            {row.weekday}
                          </span>
                          <span
                            style={{
                              fontSize: "var(--dg-fs-caption)",
                              fontWeight: 600,
                              color: "var(--dg-color-text-primary)",
                            }}
                          >
                            {row.date}
                          </span>
                        </span>
                        {withFaces ? (
                          <RequesterFace request={request} requesterOf={requesterOf} />
                        ) : null}
                        <span
                          style={{ minWidth: 0, display: "flex", flexDirection: "column", gap: 2 }}
                        >
                          <span
                            style={{
                              fontSize: "var(--dg-fs-caption)",
                              fontWeight: 600,
                              color: "var(--dg-color-text-primary)",
                              overflowWrap: "anywhere",
                            }}
                          >
                            {row.who}
                            {row.swapsWith ? (
                              <>
                                {"\u00a0"}
                                <InlineSwapMark /> {row.swapsWith}
                              </>
                            ) : null}
                          </span>
                          <span
                            className="dg-tabular-nums"
                            style={{
                              fontSize: "var(--dg-fs-footnote)",
                              color: "var(--dg-color-text-secondary)",
                              overflowWrap: "anywhere",
                            }}
                          >
                            {row.summary}
                          </span>
                          {/* Open, the banner below says who it waits on. */}
                          {row.waiting && !isOpen ? (
                            <span
                              style={{
                                fontSize: "var(--dg-fs-footnote)",
                                color: "var(--dg-color-warning-text)",
                              }}
                            >
                              {row.waiting}
                            </span>
                          ) : null}
                        </span>
                      </Button>
                      {compact ? null : (
                        <span
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "flex-end",
                            gap: 8,
                          }}
                        >
                          {row.timeLeft ? (
                            <MaybeHint content={row.timeLeftHint}>
                              <span
                                className="dg-tabular-nums"
                                style={{
                                  fontSize: "var(--dg-fs-footnote)",
                                  color: "var(--dg-color-text-muted)",
                                  whiteSpace: "nowrap",
                                }}
                              >
                                {row.timeLeft}
                              </span>
                            </MaybeHint>
                          ) : null}
                          {actions}
                        </span>
                      )}
                      <Hint content={hint(isOpen ? "Hide details" : "Show details")}>
                        <Button
                          type="button"
                          aria-label={`${isOpen ? "Hide details" : "Show details"}: ${spokenWho(row)}, ${row.summary}`}
                          aria-expanded={isOpen}
                          aria-controls={detailsId}
                          onClick={() => onToggle(request.id)}
                          style={{
                            width: 28,
                            height: 28,
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            padding: 0,
                            border: "none",
                            background: "transparent",
                            cursor: "pointer",
                          }}
                        >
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
                      </Hint>
                    </div>
                    {compact && actions ? (
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                          padding: "0 8px 12px 72px",
                        }}
                      >
                        {row.timeLeft ? (
                          <MaybeHint content={row.timeLeftHint}>
                            <span
                              className="dg-tabular-nums"
                              style={{
                                flex: 1,
                                fontSize: "var(--dg-fs-footnote)",
                                color: "var(--dg-color-text-muted)",
                              }}
                            >
                              {row.timeLeft}
                            </span>
                          </MaybeHint>
                        ) : null}
                        {actions}
                      </div>
                    ) : null}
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
        );
      })}
    </div>
  );
}
