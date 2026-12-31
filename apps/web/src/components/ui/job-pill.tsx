"use client";

import { useTheme } from "next-themes";
import { resolveJobChipTone, type JobChipTone } from "@dubgrid/design-tokens";

const TONE_CONTEXT = {
  surfaceSecondary: "var(--dg-color-surface-alt)",
  border: "var(--dg-color-border)",
  textMuted: "var(--dg-color-text-muted)",
  warningSoft: "var(--dg-color-warning-bg)",
  warningBorder: "var(--dg-color-warning-border)",
  warningText: "var(--dg-color-warning-text)",
};

/**
 * A job in its own color, for lists people read down looking for one. A shift
 * read in full names its job as text instead. Mentored alone gets a plain pill.
 */
export function JobPill({
  job,
  mentored = false,
  tone,
}: {
  job: string | null;
  mentored?: boolean;
  /** The organization's own color for the job; without one its name picks it. */
  tone?: JobChipTone | null;
}) {
  const { resolvedTheme } = useTheme();
  if (!job && !mentored) return null;
  const label = job ?? "Mentored";
  const colors =
    (job ? tone : null) ?? resolveJobChipTone(job ?? "", resolvedTheme === "dark", TONE_CONTEXT);
  return (
    <span
      data-job-pill=""
      style={{
        alignItems: "center",
        background: colors.backgroundColor,
        border: `1px solid ${colors.borderColor}`,
        borderRadius: "var(--dg-radius-sm)",
        color: colors.textColor,
        display: "inline-flex",
        flexWrap: "wrap",
        fontSize: "var(--dg-type-badge-size)",
        fontWeight: 600,
        gap: "0 4px",
        lineHeight: 1.4,
        maxWidth: "100%",
        overflowWrap: "anywhere",
        padding: "1px 8px",
      }}
    >
      {label}
      {job && mentored ? <span style={{ fontWeight: 500 }}>Mentored</span> : null}
    </span>
  );
}
