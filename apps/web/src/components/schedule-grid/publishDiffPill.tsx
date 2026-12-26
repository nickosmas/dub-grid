import type { ComponentPropsWithoutRef, CSSProperties } from "react";

export type PublishDiffPillKind = "new" | "modified" | "time" | "deleted" | "given";

type PublishDiffTone = {
  /** The grid's mark for the kind: its rings, outlines and the banner's key. */
  background: string;
  /** A shade deep enough to carry `text`, for a filled chip. */
  fill: string;
  text: string;
  /** The kind's own words on the page, for an outlined chip. */
  ink: string;
};

export function getPublishDiffTone(kind: PublishDiffPillKind): PublishDiffTone {
  switch (kind) {
    case "new":
      return {
        background: "rgba(22, 163, 74, 0.94)",
        fill: "#15803d",
        text: "var(--dg-color-text-inverse)",
        ink: "var(--dg-color-success-text)",
      };
    case "modified":
    case "time":
      return {
        background: "rgba(217, 119, 6, 0.94)",
        fill: "#b45309",
        text: "var(--dg-color-text-inverse)",
        ink: "var(--dg-color-warning-text)",
      };
    case "deleted":
      return {
        background: "rgba(220, 38, 38, 0.94)",
        fill: "#dc2626",
        text: "var(--dg-color-text-inverse)",
        ink: "var(--dg-color-danger-text)",
      };
    case "given":
      return {
        background: "rgba(82, 82, 91, 0.94)",
        fill: "#52525b",
        text: "var(--dg-color-text-inverse)",
        ink: "var(--dg-color-text-secondary)",
      };
    default:
      return {
        background: "rgba(22, 163, 74, 0.94)",
        fill: "#15803d",
        text: "var(--dg-color-text-inverse)",
        ink: "var(--dg-color-success-text)",
      };
  }
}

const basePublishDiffPillStyle: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  maxWidth: "100%",
  fontSize: "var(--dg-fs-badge)",
  fontWeight: 700,
  lineHeight: 1,
  whiteSpace: "nowrap",
  minWidth: 0,
  overflowX: "clip",
  textOverflow: "ellipsis",
  padding: "2px 6px",
  border: "1px solid rgba(255, 255, 255, 0.2)",
  borderRadius: 3,
  boxShadow: "0 1px 3px rgba(0, 0, 0, 0.18)",
  letterSpacing: "0.01em",
};

type PublishDiffPillProps = ComponentPropsWithoutRef<"span"> & {
  kind: PublishDiffPillKind;
  /** A draft change: the tone as a dashed outline on the surface, not a fill. */
  outlined?: boolean;
};

export function PublishDiffPill({
  kind,
  outlined = false,
  style,
  children,
  ...props
}: PublishDiffPillProps) {
  const tone = getPublishDiffTone(kind);
  const colors = outlined
    ? {
        color: tone.ink,
        background: "var(--dg-color-surface)",
        border: `1px dashed ${tone.background}`,
      }
    : { color: tone.text, background: tone.fill };

  return (
    <span
      {...props}
      style={{
        ...basePublishDiffPillStyle,
        ...colors,
        ...style,
      }}
    >
      {children}
    </span>
  );
}
