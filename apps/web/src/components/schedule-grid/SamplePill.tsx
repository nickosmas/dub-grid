"use client";

import { useLayoutEffect, useRef, type CSSProperties } from "react";
import { FILLED_PILL_BORDER } from "@/lib/colors";
import type { ShiftDisplayMode } from "@/types";
import { fitGridText, gridFitLine, gridFitSize } from "./gridFit";

/**
 * A worked shift as a pill on the schedule, for the settings that preview one.
 * It follows ScheduleGrid's single pill: codes share a line, "D · S"; names take
 * a line each; text too wide for the pill is set smaller, never cut off.
 */
export function SamplePill({
  primary,
  secondary,
  background,
  color,
  mode,
  className,
  style,
  previewId,
}: {
  primary: string;
  secondary?: string | null;
  background: string;
  color: string;
  mode: ShiftDisplayMode;
  className?: string;
  style?: CSSProperties;
  previewId?: string;
}) {
  const pillRef = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    const pill = pillRef.current;
    if (!pill) return;
    fitGridText(pill);
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => fitGridText(pill));
    observer.observe(pill);
    return () => observer.disconnect();
  }, [primary, secondary, mode]);

  const isNames = mode === "name";
  return (
    <div
      ref={pillRef}
      data-shift-pill="single"
      data-job-shift-preview={previewId}
      className={className}
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        minWidth: 0,
        padding: isNames ? "2px 6px" : "2px 3px",
        overflow: "hidden",
        border: FILLED_PILL_BORDER,
        borderRadius: "var(--dg-radius-md)",
        background,
        color,
        ...style,
      }}
    >
      <span
        data-pill-fit=""
        style={{
          ...gridFitLine(isNames ? "var(--dg-fs-caption)" : "var(--dg-fs-title)", {
            wrap: isNames && !secondary,
          }),
          fontWeight: 600,
          lineHeight: 1.2,
        }}
      >
        {primary}
        {secondary && !isNames ? (
          <>
            <span
              aria-hidden="true"
              style={{
                margin: "0 2px",
                fontSize: gridFitSize("var(--dg-fs-footnote)"),
                fontWeight: 700,
                opacity: 0.5,
              }}
            >
              ·
            </span>
            <span
              style={{
                color: "color-mix(in srgb, currentColor 90%, transparent)",
                fontSize: gridFitSize("var(--dg-fs-footnote)"),
                fontWeight: 700,
              }}
            >
              {secondary}
            </span>
          </>
        ) : null}
      </span>
      {secondary && isNames ? (
        <span
          data-pill-fit=""
          style={{
            ...gridFitLine("var(--dg-fs-footnote)"),
            marginTop: 1,
            fontWeight: 700,
            lineHeight: 1.3,
            color: "color-mix(in srgb, currentColor 90%, transparent)",
          }}
        >
          {secondary}
        </span>
      ) : null}
    </div>
  );
}
