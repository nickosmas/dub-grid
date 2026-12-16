"use client";

import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";

/** A dashboard card: its title with a quiet count, an optional line under it, then its body. */
export function TeamCard({
  title,
  count,
  subtitle,
  trailing,
  testId,
  id,
  bodyStyle,
  children,
}: {
  title: string;
  count?: string | null;
  subtitle?: ReactNode;
  trailing?: ReactNode;
  testId?: string;
  id?: string;
  bodyStyle?: CSSProperties;
  children: ReactNode;
}) {
  return (
    <section
      className="dg-card"
      data-testid={testId}
      id={id}
      aria-label={title}
      style={{ minWidth: 0, scrollMarginTop: 16 }}
    >
      <div className="dg-card-header" style={{ alignItems: "center", display: "flex", gap: 12 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h2
            className="dg-card-title"
            style={{ alignItems: "baseline", display: "flex", gap: 8, margin: 0 }}
          >
            {title}
            {count ? (
              <span
                className="dg-tabular-nums"
                style={{ color: "var(--dg-color-text-subtle)", fontSize: 15, fontWeight: 500 }}
              >
                {count}
              </span>
            ) : null}
          </h2>
          {subtitle ? (
            <div className="dg-card-subtitle dg-tabular-nums" style={{ marginTop: 2 }}>
              {subtitle}
            </div>
          ) : null}
        </div>
        {trailing}
      </div>
      <div style={{ padding: "4px 18px", ...bodyStyle }}>{children}</div>
    </section>
  );
}

export type TileTone = "green" | "amber" | "red" | "gray";

const TILE: Record<TileTone, { bg: string; fg: string }> = {
  green: { bg: "var(--dg-color-success-bg)", fg: "var(--dg-color-success-text)" },
  amber: { bg: "var(--dg-color-warning-bg)", fg: "var(--dg-color-status-warning-text)" },
  red: { bg: "var(--dg-color-danger-bg)", fg: "var(--dg-color-danger-text)" },
  gray: { bg: "var(--dg-color-bg-secondary)", fg: "var(--dg-color-text-secondary)" },
};

/** A small square holding an icon in a request's colors. */
export function IconTile({ tone, children }: { tone: TileTone; children: ReactNode }) {
  return (
    <span
      aria-hidden
      style={{
        alignItems: "center",
        background: TILE[tone].bg,
        borderRadius: 8,
        color: TILE[tone].fg,
        display: "flex",
        flexShrink: 0,
        height: 36,
        justifyContent: "center",
        width: 36,
      }}
    >
      {children}
    </span>
  );
}

/** A day as a tile: "Tue" over "15". */
export function DayTile({ weekday, day }: { weekday: string; day: number }) {
  return (
    <span
      aria-hidden
      style={{
        alignItems: "center",
        background: "var(--dg-color-bg-secondary)",
        borderRadius: 8,
        display: "flex",
        flexDirection: "column",
        flexShrink: 0,
        height: 40,
        justifyContent: "center",
        width: 40,
      }}
    >
      <span
        style={{
          color: "var(--dg-color-text-subtle)",
          fontSize: 12,
          fontWeight: 500,
          lineHeight: "13px",
        }}
      >
        {weekday}
      </span>
      <span
        className="dg-tabular-nums"
        style={{
          color: "var(--dg-color-text-primary)",
          fontSize: 16,
          fontWeight: 700,
          lineHeight: "19px",
        }}
      >
        {day}
      </span>
    </span>
  );
}

const ROW: CSSProperties = {
  alignItems: "center",
  borderTop: "1px solid var(--dg-color-border-light)",
  color: "inherit",
  display: "flex",
  gap: 12,
  marginTop: -1,
  padding: "10px 0",
  textDecoration: "none",
};

/** A row: a tile, a bold title over a quiet line, and what ends it; a link when given one. */
export function TileRow({
  lead,
  title,
  meta,
  end,
  href,
  ariaLabel,
}: {
  lead: ReactNode;
  title: ReactNode;
  meta: ReactNode;
  end?: ReactNode;
  href?: string;
  ariaLabel?: string;
}) {
  const content = (
    <>
      {lead}
      <span style={{ display: "flex", flex: 1, flexDirection: "column", minWidth: 0 }}>
        <span
          className="dg-type-content-group-heading"
          style={{
            color: "var(--dg-color-text-primary)",
            fontSize: 14,
            fontWeight: 600,
            lineHeight: "20px",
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
            color: "var(--dg-color-text-muted)",
            fontSize: 13,
            lineHeight: "18px",
            overflowWrap: "anywhere",
          }}
        >
          {meta}
        </span>
      </span>
      {end}
      {href ? (
        <ChevronRight
          size={15}
          aria-hidden
          style={{ color: "var(--dg-color-text-faint)", flexShrink: 0 }}
        />
      ) : null}
    </>
  );
  if (href) {
    return (
      <li style={{ listStyle: "none" }}>
        <Link href={href} aria-label={ariaLabel} className="dg-team-row" style={ROW}>
          {content}
        </Link>
      </li>
    );
  }
  return <li style={{ ...ROW, listStyle: "none" }}>{content}</li>;
}

export function RowList({ children }: { children: ReactNode }) {
  return <ul style={{ margin: 0, padding: 0 }}>{children}</ul>;
}

/** A quiet blue text link with a chevron, for a card's foot. */
export function FootLink({
  href,
  onClick,
  children,
}: {
  href?: string;
  onClick?: () => void;
  children: ReactNode;
}) {
  const style: CSSProperties = {
    alignItems: "center",
    background: "none",
    border: "none",
    color: "var(--dg-color-brand)",
    cursor: "pointer",
    display: "inline-flex",
    font: "inherit",
    fontSize: 13,
    fontWeight: 500,
    gap: 2,
    padding: 0,
    textDecoration: "none",
    whiteSpace: "nowrap",
  };
  const inner = (
    <>
      {children}
      <ChevronRight size={14} aria-hidden />
    </>
  );
  return href ? (
    <Link href={href} style={style}>
      {inner}
    </Link>
  ) : (
    <button type="button" onClick={onClick} style={style}>
      {inner}
    </button>
  );
}

export function CardFoot({ children }: { children: ReactNode }) {
  return (
    <div
      style={{
        alignItems: "center",
        borderTop: "1px solid var(--dg-color-border-light)",
        display: "flex",
        gap: 12,
        justifyContent: "space-between",
        margin: "0 -18px",
        padding: "10px 18px 6px",
      }}
    >
      {children}
    </div>
  );
}

/**
 * The foot of a card that holds rows back: what it shows out of how many
 * ("4 of 9 short shifts") and See all (owner, 2026-12-16), so nobody takes
 * the preview for the whole list.
 */
export function MoreFoot({
  label,
  href,
  onClick,
}: {
  label: string;
  href?: string;
  onClick?: () => void;
}) {
  return (
    <CardFoot>
      <span style={{ color: "var(--dg-color-text-subtle)", fontSize: 13 }}>{label}</span>
      <FootLink href={href} onClick={onClick}>
        See all
      </FootLink>
    </CardFoot>
  );
}
