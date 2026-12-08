import type { CSSProperties, HTMLAttributes } from "react";
import type { ShiftRequestResultLines } from "@dubgrid/domain";
import { RequestResultIcon, requestResultColors } from "./RequestResultIcon";

/** What an approved request did to a shift, tinted by whether it gained, changed or lost it. */
export function RequestResultBanner({
  result,
  style,
  ...rest
}: { result: ShiftRequestResultLines; style?: CSSProperties } & HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      {...rest}
      style={{
        padding: "8px 10px",
        borderRadius: "var(--dg-radius-md)",
        background: requestResultColors(result.kind).tint,
        ...style,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 8,
          fontSize: "var(--dg-fs-label)",
          fontWeight: 600,
          color: "var(--dg-color-text-primary)",
        }}
      >
        <RequestResultIcon kind={result.kind} />
        <span>{result.title}</span>
      </div>
      <div
        style={{
          marginTop: 2,
          paddingLeft: 24,
          fontSize: "var(--dg-fs-caption)",
          color: "var(--dg-color-text-secondary)",
        }}
      >
        {result.approvedLine}
      </div>
    </div>
  );
}
