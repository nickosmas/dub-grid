"use client";

import type { CSSProperties } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { HOME_SIDE_CARD_WIDTH } from "./home/HomeSideCard";
import { MOBILE, TABLET, useMediaQuery } from "@/hooks/useMediaQuery";

const cardStyle: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 12,
  padding: "20px",
  background: "var(--dg-color-surface)",
  borderRadius: "var(--dg-radius-md)",
  border: "1px solid var(--dg-color-border)",
  boxSizing: "border-box",
  minWidth: 0,
  overflow: "hidden",
};

/**
 * The page frame and content column the dashboard draws in, shared with its
 * placeholder so the skeleton sits exactly where the Home will.
 */
export function dashboardFrameStyles(isMobile: boolean, isTablet: boolean) {
  // On a wide enough viewport the Home is a fixed two-pane layout: the page
  // never scrolls, and each pane scrolls on its own.
  const locked = !isMobile && !isTablet;
  const page: CSSProperties = {
    fontFamily: "var(--font-sans)",
    ...(locked
      ? {
          display: "flex",
          flexDirection: "column",
          height: "calc(100dvh - var(--dg-app-shell-header-height))",
          overflow: "hidden",
        }
      : {}),
  };
  const content: CSSProperties = {
    // In the locked layout each pane owns its scroll, so the outer padding is
    // dropped and content runs to the bottom edge; the panes carry their own.
    paddingTop: locked ? 16 : isMobile ? 16 : isTablet ? 24 : 32,
    paddingBottom: locked ? 0 : isMobile ? 16 : isTablet ? 24 : 32,
    // The canonical page gutter, shared with the header logo and every other
    // page so the logo stays put across routes (see globals.css). The Home's
    // card sits at the window's left edge, inset like the canvas (item 61a).
    paddingLeft: locked ? 20 : "var(--dg-page-gutter)",
    paddingRight: "var(--dg-page-gutter)",
    maxWidth: locked ? "none" : 1560,
    margin: "0 auto",
    width: "100%",
    boxSizing: "border-box",
    display: "flex",
    flexDirection: "column",
    gap: "var(--dg-space-xl)",
    ...(locked ? { flex: 1, minHeight: 0, overflow: "hidden" } : {}),
  };
  return { locked, page, content };
}

function ListCardSkeleton({ rows }: { rows: number }) {
  return (
    <div style={{ ...cardStyle, flex: 1 }}>
      <Skeleton className="dg-skeleton dg-skeleton--heading" style={{ width: "38%" }} />
      <Skeleton className="dg-skeleton dg-skeleton--text" style={{ width: "62%" }} />
      {Array.from({ length: rows }, (_, index) => (
        <Skeleton
          className="dg-skeleton"
          key={index}
          style={{ flexShrink: 0, height: 44, width: index % 2 === 0 ? "100%" : "92%" }}
        />
      ))}
    </div>
  );
}

function ShiftCardSkeleton({ minHeight }: { minHeight: number | string }) {
  return (
    <div
      data-testid="dashboard-loading-shift-card"
      style={{ ...cardStyle, flex: "1 1 auto", gap: 14, minHeight }}
    >
      {/* Badge and title on the left, the date tile at the top right. */}
      <div style={{ display: "flex", gap: 16, justifyContent: "space-between" }}>
        <div style={{ display: "flex", flex: 1, flexDirection: "column", gap: 10 }}>
          <Skeleton className="dg-skeleton" style={{ width: 88, height: 22, borderRadius: 999 }} />
          <Skeleton
            className="dg-skeleton dg-skeleton--heading"
            style={{ width: "46%", height: 28 }}
          />
          <Skeleton className="dg-skeleton dg-skeleton--text" style={{ width: "30%" }} />
        </div>
        <Skeleton
          className="dg-skeleton"
          style={{ flexShrink: 0, width: 48, height: 54, borderRadius: 10 }}
        />
      </div>
      <div
        style={{
          display: "grid",
          gap: 10,
          gridTemplateColumns: "repeat(auto-fill, minmax(min(200px, 100%), 1fr))",
        }}
      >
        {Array.from({ length: 4 }, (_, index) => (
          <Skeleton className="dg-skeleton" key={index} style={{ height: 52 }} />
        ))}
      </div>
      <Skeleton className="dg-skeleton dg-skeleton--text" style={{ width: "62%" }} />
      <div style={{ flex: 1 }} />
      <Skeleton className="dg-skeleton dg-skeleton--text" style={{ width: "44%" }} />
    </div>
  );
}

/** The Home's blue card: date, greeting, period row, hours, then a row per day. */
function SideCardSkeleton({ stacked }: { stacked: boolean }) {
  return (
    <div
      data-testid="dashboard-loading-side-card"
      style={{
        ...cardStyle,
        borderRadius: 20,
        flex: stacked ? undefined : 1,
        flexShrink: 0,
        gap: 14,
        padding: 24,
        width: stacked ? "100%" : HOME_SIDE_CARD_WIDTH,
      }}
    >
      <Skeleton className="dg-skeleton dg-skeleton--text" style={{ width: "48%" }} />
      <Skeleton className="dg-skeleton dg-skeleton--heading" style={{ width: "72%", height: 32 }} />
      <Skeleton className="dg-skeleton" style={{ width: "100%", height: 34, flexShrink: 0 }} />
      <Skeleton className="dg-skeleton" style={{ width: "40%", height: 64, flexShrink: 0 }} />
      {stacked ? (
        // The band's day tiles (61e).
        <div style={{ display: "flex", gap: 6, overflow: "hidden" }}>
          {Array.from({ length: 6 }, (_, index) => (
            <Skeleton
              className="dg-skeleton"
              key={index}
              style={{ flexShrink: 0, height: 64, width: 76 }}
            />
          ))}
        </div>
      ) : (
        // A row per day, as many as the card's height holds.
        Array.from({ length: 14 }, (_, index) => (
          <Skeleton
            className="dg-skeleton"
            key={index}
            style={{ flexShrink: 0, height: 44, width: "100%" }}
          />
        ))
      )}
    </div>
  );
}

/**
 * The dashboard's placeholder, filling the page as the Home does: the blue
 * card the full height on the left, the shift card and the lists beside it
 * (items 61a to 61f).
 */
export default function DashboardLoading({
  isMobile = false,
  isTablet = false,
}: {
  isMobile?: boolean;
  isTablet?: boolean;
}) {
  const stacked = isMobile || isTablet;
  const lists = (
    <div
      style={{
        display: "flex",
        flexDirection: stacked ? "column" : "row",
        flexShrink: 0,
        gap: "var(--dg-space-xl)",
      }}
    >
      <ListCardSkeleton rows={3} />
      <ListCardSkeleton rows={3} />
    </div>
  );

  if (stacked) {
    return (
      <div
        data-testid="dashboard-loading"
        style={{ display: "flex", flexDirection: "column", gap: "var(--dg-space-xl)" }}
      >
        <SideCardSkeleton stacked />
        <ShiftCardSkeleton minHeight="max(320px, 45dvh)" />
        {lists}
      </div>
    );
  }

  return (
    <div
      data-testid="dashboard-loading"
      style={{ display: "flex", flex: 1, gap: "var(--dg-space-xl)", minHeight: 0 }}
    >
      <div
        style={{ display: "flex", flexDirection: "column", minHeight: 0, padding: "8px 0 20px" }}
      >
        <SideCardSkeleton stacked={false} />
      </div>
      <div
        style={{
          display: "flex",
          flex: 1,
          flexDirection: "column",
          gap: "var(--dg-space-xl)",
          minHeight: 0,
          minWidth: 0,
          overflow: "hidden",
          padding: "8px 0 20px",
        }}
      >
        <ShiftCardSkeleton minHeight={260} />
        {lists}
      </div>
    </div>
  );
}

/** The placeholder in the page's own frame, for loading before the view mounts. */
export function DashboardLoadingScreen() {
  const isMobile = useMediaQuery(MOBILE);
  const isTablet = useMediaQuery(TABLET);
  const frame = dashboardFrameStyles(isMobile, isTablet);
  return (
    <div style={frame.page}>
      <div style={frame.content}>
        <DashboardLoading isMobile={isMobile} isTablet={isTablet} />
      </div>
    </div>
  );
}
