import type { CSSProperties, ReactNode } from "react";

/** A calendar with a green check in its bottom corner: the shift is published. */
export function PublishedIcon({
  size = 14,
  ground = "var(--dg-color-surface)",
}: {
  size?: number;
  /** What the icon sits on, so the ring around the check matches it. */
  ground?: string;
}) {
  const badge = Math.round(size * 0.72);
  const overhang = Math.round(badge / 3);
  return (
    <span
      aria-hidden="true"
      data-published-icon
      style={{
        position: "relative",
        display: "inline-block",
        width: size,
        height: size,
        flexShrink: 0,
      }}
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="var(--dg-color-text-subtle)"
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
        style={{ display: "block" }}
      >
        <path d="M8 2v4" />
        <path d="M16 2v4" />
        <rect width="18" height="18" x="3" y="4" rx="2" />
        <path d="M3 10h18" />
      </svg>
      <span
        style={{
          position: "absolute",
          right: -overhang,
          bottom: -overhang,
          width: badge,
          height: badge,
          borderRadius: "50%",
          background: "var(--dg-color-success)",
          boxShadow: `0 0 0 2px ${ground}`,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <svg
          width={Math.round(badge * 0.62)}
          height={Math.round(badge * 0.62)}
          viewBox="0 0 24 24"
          fill="none"
          stroke="var(--dg-color-text-inverse)"
          strokeWidth={4}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M20 6 9 17l-5-5" />
        </svg>
      </span>
    </span>
  );
}

/** "Published Dec 3, 2026, 10:31 AM PST by Nic Kosmas." with the published icon before it. */
export function PublishedLine({
  children,
  ground,
  style,
}: {
  children: ReactNode;
  ground?: string;
  style?: CSSProperties;
}) {
  return (
    <div
      data-published-line
      style={{
        display: "flex",
        alignItems: "flex-start",
        gap: 8,
        fontSize: "var(--dg-fs-caption)",
        lineHeight: "18px",
        color: "var(--dg-color-text-muted)",
        ...style,
      }}
    >
      <span style={{ display: "flex", paddingTop: 2 }}>
        <PublishedIcon ground={ground} />
      </span>
      <span style={{ minWidth: 0, whiteSpace: "pre-line" }}>{children}</span>
    </div>
  );
}
