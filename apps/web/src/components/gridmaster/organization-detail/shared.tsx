import { describeEmploymentStatus } from "@dubgrid/domain";
import type { CSSProperties, ReactNode } from "react";
import { Hint } from "@/components/ui/hint";
import { hint } from "@/components/ui/hint.types";

// Shared presentational helpers for the OrganizationDetail tabs.

export function StatusDot({ status }: { status: string }) {
  const color =
    status === "active"
      ? "var(--dg-color-success)"
      : status === "inactive"
        ? "var(--dg-color-warning)"
        : "var(--dg-color-danger)";
  return (
    <span
      style={{
        display: "flex",
        alignItems: "center",
        gap: 6,
        fontSize: "var(--dg-fs-caption)",
        fontWeight: 500,
      }}
    >
      <span
        style={{ width: 7, height: 7, borderRadius: "50%", background: color, flexShrink: 0 }}
      />
      <span style={{ color: "var(--dg-color-text-secondary)" }}>
        {describeEmploymentStatus(status)}
      </span>
    </span>
  );
}

export function InfoRow({
  label,
  value,
  stacked = false,
}: {
  label: string;
  value: ReactNode;
  /** The label above its value, for a grid whose tracks are too narrow for both. */
  stacked?: boolean;
}) {
  return (
    <div
      style={
        stacked
          ? { display: "grid", gap: 2, alignContent: "start" }
          : { display: "flex", gap: 8, marginBottom: 10 }
      }
    >
      <span
        style={{
          fontSize: "var(--dg-fs-caption)",
          fontWeight: 600,
          color: "var(--dg-color-text-subtle)",
          minWidth: 120,
          flexShrink: 0,
        }}
      >
        {label}
      </span>
      <span
        style={{
          minWidth: 0,
          overflowWrap: "anywhere",
          fontSize: "var(--dg-fs-label)",
          color: "var(--dg-color-text-primary)",
        }}
      >
        {value || "-"}
      </span>
    </div>
  );
}

/** Equal tiles, three across on a phone. */
export const miniStatGridStyle: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(100px, 1fr))",
  gap: 12,
};

export function MiniStat({
  label,
  value,
  valueHint,
}: {
  label: string;
  value: number;
  valueHint?: readonly string[];
}) {
  return (
    <div
      style={{
        textAlign: "center",
        padding: "12px 16px",
        background: "var(--dg-color-bg)",
        borderRadius: "var(--dg-radius-md)",
      }}
    >
      <Hint content={(valueHint ?? []).map(hint)} disabled={!valueHint}>
        <div
          style={{
            fontSize: "var(--dg-fs-card-title)",
            fontWeight: 700,
            color: "var(--dg-color-text-primary)",
          }}
        >
          {value}
        </div>
      </Hint>
      <div
        style={{
          fontSize: "var(--dg-fs-footnote)",
          color: "var(--dg-color-text-muted)",
          marginTop: 2,
        }}
      >
        {label}
      </div>
    </div>
  );
}
