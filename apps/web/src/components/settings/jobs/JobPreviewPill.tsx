"use client";

import { useTheme } from "next-themes";
import { TruncationHint } from "@/components/ui/truncation-hint";
import { borderColor, getPresetByBg, toDarkPillColors } from "@/lib/colors";
import type { ShiftDisplayMode } from "@/types";

/** A job as the schedule grid draws it: its shift, then the job under it. */
export function JobPreviewPill({
  primary,
  secondary,
  bg,
  mode = "code",
  previewId,
}: {
  primary: string;
  secondary?: string | null;
  bg: string;
  mode?: ShiftDisplayMode;
  previewId?: string;
}) {
  const { resolvedTheme } = useTheme();
  const preset = getPresetByBg(bg);
  const display = resolvedTheme === "dark" ? toDarkPillColors(preset.bg) : preset;

  return (
    <div
      data-job-shift-preview={previewId}
      className={`dg-job-pill${mode === "name" ? " dg-job-pill--name" : ""}`}
      style={{
        background: display.bg,
        borderColor: borderColor(display.text),
        color: display.text,
      }}
    >
      <TruncationHint content={primary}>
        <span className="dg-job-pill-shift">{primary}</span>
      </TruncationHint>
      {secondary ? (
        <TruncationHint content={secondary}>
          <span className="dg-job-pill-job">{secondary}</span>
        </TruncationHint>
      ) : null}
    </div>
  );
}
