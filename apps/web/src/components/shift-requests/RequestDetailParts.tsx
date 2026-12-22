import type { ReactNode } from "react";
import { Hint } from "@/components/ui/hint";
import { hint } from "@/components/ui/hint.types";
import { REQUEST_GLYPH_BARE_VIEWBOX, REQUEST_GLYPH_PATHS } from "@dubgrid/design-tokens";
import type {
  ShiftRequestBanner,
  ShiftRequestBannerGlyph,
  ShiftRequestBannerTone,
} from "@dubgrid/domain";
import { getScheduleDateTileParts, withScheduleWeekday } from "@dubgrid/schedule-core";

const TONE_COLORS: Record<ShiftRequestBannerTone, { fill: string; tint: string }> = {
  gained: { fill: "var(--dg-color-result-gained)", tint: "var(--dg-color-result-gained-bg)" },
  changed: { fill: "var(--dg-color-result-changed)", tint: "var(--dg-color-result-changed-bg)" },
  handed_on: {
    fill: "var(--dg-color-result-handed-on)",
    tint: "var(--dg-color-result-handed-on-bg)",
  },
  lost: { fill: "var(--dg-color-result-lost)", tint: "var(--dg-color-result-lost-bg)" },
  none: { fill: "var(--dg-color-result-handed-on)", tint: "var(--dg-color-result-handed-on-bg)" },
  teammate: {
    fill: "var(--dg-color-request-teammate)",
    tint: "var(--dg-color-request-teammate-bg)",
  },
  manager: { fill: "var(--dg-color-result-changed)", tint: "var(--dg-color-result-changed-bg)" },
};

function GlyphPaths({ glyph }: { glyph: ShiftRequestBannerGlyph }) {
  return (
    <>
      {REQUEST_GLYPH_PATHS[glyph].map((d) => (
        <path key={d} d={d} />
      ))}
    </>
  );
}

/** What an opened request did, or who it waits on and what answering does. */
export function RequestBanner({ banner }: { banner: ShiftRequestBanner }) {
  const colors = TONE_COLORS[banner.tone];
  return (
    <div
      data-request-banner={banner.tone}
      style={{
        display: "flex",
        alignItems: "flex-start",
        gap: 10,
        padding: "10px 12px",
        borderRadius: "var(--dg-radius-md)",
        background: colors.tint,
      }}
    >
      <svg
        aria-hidden="true"
        width={20}
        height={20}
        viewBox="0 0 24 24"
        style={{ flexShrink: 0, marginTop: 1 }}
      >
        <circle cx="12" cy="12" r="11" fill={colors.fill} />
        <g
          fill="none"
          stroke="var(--dg-color-text-inverse)"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <GlyphPaths glyph={banner.glyph} />
        </g>
      </svg>
      <div style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
        <span
          style={{
            fontSize: "var(--dg-fs-caption)",
            fontWeight: 600,
            color: "var(--dg-color-text-primary)",
          }}
        >
          {banner.title}
        </span>
        <span
          style={{ fontSize: "var(--dg-fs-footnote)", color: "var(--dg-color-text-secondary)" }}
        >
          {banner.line}
        </span>
      </div>
    </div>
  );
}

/** The arrows glyph turned to point along two stacked shifts. */
export function SwapMark() {
  return (
    <span style={{ display: "flex", justifyContent: "center", padding: "2px 0" }}>
      <Hint content={hint("Swaps with")}>
        <span role="img" aria-label="swaps with" style={{ display: "inline-flex" }}>
          <svg
            aria-hidden="true"
            width={28}
            height={28}
            viewBox={REQUEST_GLYPH_BARE_VIEWBOX}
            style={{ transform: "rotate(90deg)" }}
          >
            <g
              fill="none"
              stroke="var(--dg-color-result-changed)"
              strokeWidth={1.5}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <GlyphPaths glyph="arrows" />
            </g>
          </svg>
        </span>
      </Hint>
    </span>
  );
}

export interface RequestShiftBlockProps {
  /** Whose shift it is: "Your shift", "Laura's shift", "Open shift". */
  label: string;
  shiftName: string;
  /** The shift is gone: a call-off or cover was approved. */
  struck?: boolean;
  jobs?: ReactNode;
  date: string;
  todayIso: string;
  time: string | null;
  focusArea: string | null;
  /** The absence the request trades this shift for ("Sick absence"), and who covers it. */
  absence?: { label: string; covering: string | null } | null;
}

/** One shift of a request as a card: its date tile, then whose shift, what, when and where. */
export function RequestShiftBlock({
  label,
  shiftName,
  struck = false,
  jobs,
  date,
  todayIso,
  time,
  focusArea,
  absence,
}: RequestShiftBlockProps) {
  const tile = getScheduleDateTileParts(date, todayIso);
  const shownTime = time && tile.namesMonth ? withScheduleWeekday(time, date) : time;
  return (
    <div
      data-request-shift-card=""
      style={{
        display: "grid",
        gridTemplateColumns: "48px minmax(0, 1fr)",
        columnGap: 12,
        alignItems: "start",
        padding: "10px 12px",
        border: "1px solid var(--dg-color-border)",
        borderRadius: "var(--dg-radius-md)",
        background: "var(--dg-color-surface)",
      }}
    >
      <span
        role="img"
        aria-label={tile.accessibilityLabel}
        style={{
          width: 48,
          height: 48,
          borderRadius: "var(--dg-radius-md)",
          background: "var(--dg-color-surface-alt)",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          lineHeight: 1.1,
        }}
      >
        <span
          style={{
            fontSize: "var(--dg-fs-footnote)",
            fontWeight: 600,
            color: "var(--dg-color-text-secondary)",
          }}
        >
          {tile.topLabel}
        </span>
        <span
          className="dg-tabular-nums"
          style={{ fontSize: 18, fontWeight: 700, color: "var(--dg-color-text-primary)" }}
        >
          {tile.dayLabel}
        </span>
        {tile.yearLabel ? (
          <span
            className="dg-tabular-nums"
            style={{ fontSize: "var(--dg-fs-micro)", color: "var(--dg-color-text-muted)" }}
          >
            {tile.yearLabel}
          </span>
        ) : null}
      </span>
      <div style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
        <span style={{ fontSize: "var(--dg-fs-footnote)", color: "var(--dg-color-text-muted)" }}>
          {label}
        </span>
        <span
          style={{
            fontSize: "var(--dg-fs-caption)",
            fontWeight: 600,
            color: "var(--dg-color-text-primary)",
            textDecoration: struck ? "line-through" : undefined,
          }}
        >
          {shiftName}
        </span>
        {jobs}
        {shownTime ? (
          <span
            className="dg-tabular-nums"
            style={{ fontSize: "var(--dg-fs-footnote)", color: "var(--dg-color-text-secondary)" }}
          >
            {shownTime}
          </span>
        ) : null}
        {focusArea ? (
          <span
            style={{ fontSize: "var(--dg-fs-footnote)", color: "var(--dg-color-text-secondary)" }}
          >
            {focusArea}
          </span>
        ) : null}
        {absence ? (
          <span
            style={{
              marginTop: 6,
              paddingTop: 6,
              borderTop: "1px solid var(--dg-color-border-subtle)",
              fontSize: "var(--dg-fs-footnote)",
              color: "var(--dg-color-text-secondary)",
            }}
          >
            <strong style={{ fontWeight: 600, color: "var(--dg-color-text-primary)" }}>
              {absence.label}
            </strong>{" "}
            in place of this shift
            {absence.covering ? `, with ${absence.covering} covering` : ""}
          </span>
        ) : null}
      </div>
    </div>
  );
}

/** A manager's own words on a request, in a box of their own. */
export function RequestNoteBox({ heading, text }: { heading: string; text: string }) {
  return (
    <div
      style={{
        padding: "10px 12px",
        border: "1px solid var(--dg-color-border)",
        borderRadius: "var(--dg-radius-md)",
        display: "flex",
        flexDirection: "column",
        gap: 2,
      }}
    >
      <span
        style={{
          fontSize: "var(--dg-fs-footnote)",
          fontWeight: 600,
          color: "var(--dg-color-text-secondary)",
        }}
      >
        {heading}
      </span>
      <span
        style={{
          fontSize: "var(--dg-fs-caption)",
          color: "var(--dg-color-text-primary)",
          whiteSpace: "pre-wrap",
        }}
      >
        {text}
      </span>
    </div>
  );
}
