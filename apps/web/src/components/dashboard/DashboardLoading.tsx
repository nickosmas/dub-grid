import type { CSSProperties } from "react";
import { Skeleton } from "@/components/ui/skeleton";

type DashboardLoadingVariant = "admin" | "user";

const cardStyle: CSSProperties = {
  display: "grid",
  alignContent: "start",
  gap: 12,
  padding: "20px",
  background: "var(--dg-color-surface)",
  borderRadius: "var(--dg-radius-md)",
  border: "1px solid var(--dg-color-border)",
};

const twoColumnStyle = (stacked: boolean): CSSProperties => ({
  display: "grid",
  gap: "var(--dg-space-lg)",
  gridTemplateColumns: stacked ? "1fr" : "1fr 1fr",
});

/** A card as the dashboard draws it: title, subtitle, then its rows. */
function CardSkeleton({
  rows,
  rowHeight = 44,
  style,
}: {
  rows: number;
  rowHeight?: number;
  style?: CSSProperties;
}) {
  return (
    <div style={{ ...cardStyle, ...style }}>
      <Skeleton className="dg-skeleton dg-skeleton--heading" style={{ width: "38%" }} />
      <Skeleton className="dg-skeleton dg-skeleton--text" style={{ width: "62%" }} />
      {Array.from({ length: rows }, (_, index) => (
        <Skeleton
          className="dg-skeleton"
          key={index}
          style={{ height: rowHeight, width: index % 2 === 0 ? "100%" : "92%" }}
        />
      ))}
    </div>
  );
}

/**
 * The dashboard's placeholder, drawn for the dashboard the viewer will get.
 *
 * A manager's page is four full-width bands: the action queue, their own
 * schedule row, then coverage beside open shifts and activity beside overtime.
 * A staff member's page is the floating week card on the left, then the shift
 * card beside two short cards and a rail of open shifts and requests. One
 * silhouette for both promised each viewer cards the other one has.
 */
export default function DashboardLoading({
  variant = "admin",
  isMobile = false,
  isTablet = false,
}: {
  variant?: DashboardLoadingVariant;
  isMobile?: boolean;
  isTablet?: boolean;
}) {
  const stacked = isMobile || isTablet;

  if (variant === "user") {
    const topGrid = (
      <div
        style={{
          display: "grid",
          columnGap: "var(--dg-space-xl)",
          rowGap: "var(--dg-space-lg)",
          gridTemplateColumns: isMobile ? "minmax(0, 1fr)" : "minmax(0, 680px) minmax(320px, 1fr)",
        }}
      >
        <div
          style={{
            ...cardStyle,
            gridColumn: isMobile ? undefined : "1",
            gridRow: isMobile ? undefined : "1 / span 2",
            minHeight: isMobile ? 220 : 320,
          }}
        >
          {/* The shift card (61b1): date tile and badge, then the shift. */}
          <div data-testid="dashboard-loading-shift-card" style={{ display: "flex", gap: 16 }}>
            <Skeleton className="dg-skeleton" style={{ width: 54, height: 58, borderRadius: 12 }} />
            <div style={{ display: "flex", flex: 1, flexDirection: "column", gap: 8 }}>
              <Skeleton
                className="dg-skeleton"
                style={{ width: 88, height: 22, borderRadius: 999 }}
              />
              <Skeleton className="dg-skeleton dg-skeleton--text" style={{ width: "40%" }} />
            </div>
          </div>
          <Skeleton
            className="dg-skeleton dg-skeleton--heading"
            style={{ width: "46%", height: 28 }}
          />
          <Skeleton className="dg-skeleton dg-skeleton--text" style={{ width: "38%" }} />
          <Skeleton className="dg-skeleton dg-skeleton--text" style={{ width: "62%" }} />
        </div>
        <CardSkeleton rows={1} rowHeight={40} />
        <CardSkeleton rows={2} rowHeight={40} />
      </div>
    );
    // The Home's floating card (item 61a): greeting, hours, then the week.
    const sideCard = (
      <div
        data-testid="dashboard-loading-side-card"
        style={{
          ...cardStyle,
          borderRadius: 20,
          gap: 14,
          padding: 24,
          width: stacked ? "100%" : 336,
          boxSizing: "border-box",
          flexShrink: 0,
        }}
      >
        <Skeleton className="dg-skeleton dg-skeleton--text" style={{ width: "48%" }} />
        <Skeleton
          className="dg-skeleton dg-skeleton--heading"
          style={{ width: "72%", height: 32 }}
        />
        <Skeleton className="dg-skeleton" style={{ width: "100%", height: 34 }} />
        <Skeleton className="dg-skeleton" style={{ width: "40%", height: 64 }} />
        {Array.from({ length: 7 }, (_, index) => (
          <Skeleton className="dg-skeleton" key={index} style={{ height: 36, width: "100%" }} />
        ))}
      </div>
    );
    const rail = (
      <CardSkeleton rows={3} rowHeight={88} style={stacked ? undefined : { width: 360 }} />
    );

    if (stacked) {
      return (
        <div style={{ display: "grid", gap: "var(--dg-space-xl)" }}>
          {sideCard}
          {topGrid}
          {rail}
        </div>
      );
    }

    return (
      <div style={{ display: "flex", columnGap: "var(--dg-space-xl)", alignItems: "flex-start" }}>
        {sideCard}
        <div style={{ display: "grid", flex: 1, gap: "var(--dg-space-xl)", minWidth: 0 }}>
          {topGrid}
          {rail}
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: "grid", gap: "var(--dg-space-lg)" }}>
      <CardSkeleton rows={5} />
      <CardSkeleton rows={1} rowHeight={72} />
      <div style={twoColumnStyle(stacked)}>
        <CardSkeleton rows={4} />
        <CardSkeleton rows={4} />
      </div>
      <div style={twoColumnStyle(stacked)}>
        <CardSkeleton rows={5} />
        <CardSkeleton rows={5} />
      </div>
    </div>
  );
}
