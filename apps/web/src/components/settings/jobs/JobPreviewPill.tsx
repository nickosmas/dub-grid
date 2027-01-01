"use client";

import { useTheme } from "next-themes";
import { SamplePill } from "@/components/schedule-grid/SamplePill";
import { getPresetByBg, toDarkPillColors } from "@/lib/colors";
import type { ShiftDisplayMode } from "@/types";

/** A job as the schedule grid draws it, at the size of a day there. */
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
    <SamplePill
      primary={primary}
      secondary={secondary}
      background={display.bg}
      color={display.text}
      mode={mode}
      previewId={previewId}
      className={`dg-job-pill${mode === "name" ? " dg-job-pill--name" : ""}`}
    />
  );
}
