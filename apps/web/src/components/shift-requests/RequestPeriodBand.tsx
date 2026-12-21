/** The scrolling page's top padding, which a pinned band covers. */
export const REQUEST_LIST_INSET = "--request-list-inset";

/**
 * A stretch of a long request list, such as Today or Last week: a gray band
 * with small quiet text, so it reads as a divider and never as one more
 * request's title (owner, 2026-12-21). It stays at the top while its rows
 * scroll under it.
 */
export function RequestPeriodBand({
  as: Heading,
  count,
  headingId,
  title,
}: {
  as: "h3" | "h4";
  /** Null while more of it may load. */
  count: number | null;
  headingId: string;
  title: string;
}) {
  return (
    <div
      style={{
        position: "sticky",
        top: `calc(-1px - var(${REQUEST_LIST_INSET}, 0px))`,
        zIndex: 1,
        display: "flex",
        alignItems: "baseline",
        justifyContent: "space-between",
        gap: 8,
        // Its words line up with the rows' own, 8px in.
        margin: "0 -4px",
        padding: "5px 12px",
        background: "var(--dg-color-bg-secondary)",
        color: "var(--dg-color-text-muted)",
        fontSize: "var(--dg-fs-footnote)",
      }}
    >
      <Heading id={headingId} style={{ margin: 0, font: "inherit", fontWeight: 600 }}>
        {title}
      </Heading>
      {count == null ? null : (
        <span className="dg-tabular-nums">{count.toLocaleString("en-US")}</span>
      )}
    </div>
  );
}
