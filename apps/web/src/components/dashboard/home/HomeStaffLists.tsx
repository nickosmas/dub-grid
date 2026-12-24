"use client";

import type { CSSProperties, ReactNode } from "react";
import { PersonAvatar } from "@/components/ui/person-avatar";
import type { HomeCardTone } from "./homeShiftCardModel";
import type { HomeListRow, HomeStaffLists as HomeStaffListsModel } from "./homeStaffListsModel";

const PILL: Record<HomeCardTone, { bg: string; fg: string }> = {
  green: { bg: "var(--dg-color-success-bg)", fg: "var(--dg-color-success-text)" },
  blue: { bg: "var(--dg-color-info-bg)", fg: "var(--dg-color-info-text)" },
  amber: { bg: "var(--dg-color-warning-bg)", fg: "var(--dg-color-status-warning-text)" },
  red: { bg: "var(--dg-color-danger-bg)", fg: "var(--dg-color-danger-text)" },
  quiet: { bg: "var(--dg-color-bg-secondary)", fg: "var(--dg-color-text-secondary)" },
};

function ListCard({
  title,
  testId,
  children,
}: {
  title: string;
  testId: string;
  children: ReactNode;
}) {
  return (
    <section
      data-testid={testId}
      data-tour={testId}
      style={{
        background: "var(--dg-color-surface)",
        border: "1px solid var(--dg-color-border)",
        borderRadius: 14,
        minWidth: 0,
        overflow: "hidden",
      }}
    >
      <div style={{ borderBottom: "1px solid var(--dg-color-border)", padding: "14px 20px" }}>
        <h3
          style={{
            color: "var(--dg-color-text-primary)",
            fontSize: 15,
            fontWeight: 600,
            margin: 0,
          }}
        >
          {title}
        </h3>
      </div>
      <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>{children}</ul>
    </section>
  );
}

function Row({
  lead,
  title,
  meta,
  trailing,
}: {
  lead?: ReactNode;
  title: string;
  meta: string;
  trailing: ReactNode;
}) {
  return (
    <li
      style={{
        alignItems: "center",
        borderTop: "1px solid var(--dg-color-border)",
        display: "flex",
        gap: 12,
        marginTop: -1,
        padding: "13px 20px",
      }}
    >
      {lead}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ color: "var(--dg-color-text-primary)", fontSize: 14, fontWeight: 600 }}>
          {title}
        </div>
        {meta ? (
          <div
            className="dg-tabular-nums"
            style={{ color: "var(--dg-color-text-muted)", fontSize: 13 }}
          >
            {meta}
          </div>
        ) : null}
      </div>
      {trailing}
    </li>
  );
}

/**
 * Teammates' asks waiting on the viewer, at the very top of the Home (owner,
 * 2026-12-06): what needs you comes before your own week. Nothing when none.
 */
export function HomeNeedsYouList<AskPayload>({
  asks,
  renderAskActions,
}: {
  asks: readonly HomeListRow<AskPayload>[];
  renderAskActions: (payload: AskPayload) => ReactNode;
}) {
  if (asks.length === 0) return null;
  return (
    <ListCard title="Needs you" testId="home-needs-you">
      {asks.map((row) =>
        row.kind === "ask" ? (
          <Row
            key={row.key}
            lead={<PersonAvatar person={row.person} name={row.personName} size={36} />}
            title={row.title}
            meta={row.meta}
            trailing={
              <div style={{ display: "flex", flexShrink: 0, gap: 8 }}>
                {renderAskActions(row.payload)}
              </div>
            }
          />
        ) : null,
      )}
    </ListCard>
  );
}

/**
 * Open shifts for you and Your requests, under the Home shift card (61c). A
 * list shows only with rows: one takes the width, none draws nothing (owner,
 * 2026-12-08).
 */
export default function HomeStaffLists<OpenPayload, AskPayload>({
  lists,
  stacked,
  renderOpenAction,
  renderAskActions,
  style,
}: {
  lists: HomeStaffListsModel<OpenPayload, AskPayload>;
  stacked: boolean;
  renderOpenAction: (payload: OpenPayload) => ReactNode;
  renderAskActions: (payload: AskPayload) => ReactNode;
  style?: CSSProperties;
}) {
  const hasOpen = lists.open.length > 0;
  const hasRequests = lists.requests.length > 0;
  if (!hasOpen && !hasRequests) return null;
  return (
    <div
      data-testid="home-staff-lists"
      style={{
        alignItems: "start",
        display: "grid",
        gap: 20,
        gridTemplateColumns:
          stacked || !(hasOpen && hasRequests) ? "minmax(0, 1fr)" : "repeat(2, minmax(0, 1fr))",
        ...style,
      }}
    >
      {hasOpen ? (
        <ListCard title="Open shifts for you" testId="home-open-shifts">
          {lists.open.map((row) =>
            row.kind === "open" ? (
              <Row
                key={row.key}
                title={row.title}
                meta={row.meta}
                trailing={renderOpenAction(row.payload)}
              />
            ) : null,
          )}
        </ListCard>
      ) : null}
      {hasRequests ? (
        <ListCard title="Your requests" testId="home-your-requests">
          {lists.requests.map((row: HomeListRow<AskPayload>) =>
            row.kind === "mine" ? (
              <Row
                key={row.key}
                title={row.title}
                meta={row.meta}
                trailing={
                  <span
                    style={{
                      alignItems: "center",
                      background: PILL[row.pill.tone].bg,
                      borderRadius: 11,
                      color: PILL[row.pill.tone].fg,
                      display: "inline-flex",
                      fontSize: 12,
                      fontWeight: 600,
                      height: 22,
                      padding: "0 9px",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {row.pill.label}
                  </span>
                }
              />
            ) : row.kind === "ask" ? (
              <Row
                key={row.key}
                lead={<PersonAvatar person={row.person} name={row.personName} size={36} />}
                title={row.title}
                meta={row.meta}
                trailing={
                  <div style={{ display: "flex", flexShrink: 0, gap: 8 }}>
                    {renderAskActions(row.payload)}
                  </div>
                }
              />
            ) : null,
          )}
        </ListCard>
      ) : null}
    </div>
  );
}
