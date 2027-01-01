"use client";

import { useId } from "react";
import { useTheme } from "next-themes";
import type { ShiftDisplayMode } from "@/types";
import { NumberField } from "@/components/ui/number-field";
import { SpanTabs } from "@/components/ui/span-tabs";
import {
  PREDEFINED_COLOR_GROUPS,
  TRANSPARENT_BORDER,
  getPresetByBg,
  toDarkPillColors,
} from "@/lib/colors";
import { getShiftRangeMinutes } from "@dubgrid/schedule-core";
import { ColorSwatches } from "../ColorSwatches";
import { JobPreviewPill } from "./JobPreviewPill";
import { TimeOfDaySelect } from "./TimeOfDaySelect";
import { getJobPreviewLabel, type JobFormState } from "./job-form";

type HoursMode = "length" | "time";

function switchHours(form: JobFormState, mode: HoursMode): JobFormState {
  if (mode === "time") {
    return {
      ...form,
      defaultStartTime: "07:00",
      defaultEndTime: "15:00",
      defaultDurationHours: null,
      defaultDurationMinutes: null,
    };
  }
  const { defaultStartTime: start, defaultEndTime: end } = form;
  const minutes = start && end ? getShiftRangeMinutes(start, end) : 8 * 60;
  return {
    ...form,
    defaultStartTime: null,
    defaultEndTime: null,
    defaultDurationHours: Math.floor(minutes / 60),
    defaultDurationMinutes: minutes % 60,
  };
}

/** A general job has no shift to take its hours and color from, so it has its own. */
export function GeneralJobFields({
  form,
  onChange,
  shiftDisplayMode,
  disabled,
}: {
  form: JobFormState;
  onChange: (update: (form: JobFormState) => JobFormState) => void;
  shiftDisplayMode: ShiftDisplayMode;
  disabled: boolean;
}) {
  const hoursId = useId();
  const { resolvedTheme } = useTheme();
  const mode: HoursMode =
    form.defaultStartTime != null || form.defaultEndTime != null ? "time" : "length";
  const setLength = (
    change: Partial<Pick<JobFormState, "defaultDurationHours" | "defaultDurationMinutes">>,
  ) => onChange((prev) => ({ ...prev, defaultStartTime: null, defaultEndTime: null, ...change }));
  const setTime = (change: Partial<Pick<JobFormState, "defaultStartTime" | "defaultEndTime">>) =>
    onChange((prev) => ({
      ...prev,
      defaultDurationHours: null,
      defaultDurationMinutes: null,
      ...change,
    }));

  return (
    <>
      <div role="group" aria-labelledby={hoursId} className="dg-job-hours">
        <span id={hoursId} className="dg-editor-field-label">
          Hours
        </span>
        <SpanTabs
          aria-label="Hours"
          value={mode}
          onChange={(next) => {
            if (next !== mode) onChange((prev) => switchHours(prev, next));
          }}
          items={[
            { value: "length", label: "Length", disabled },
            { value: "time", label: "Start and end", disabled },
          ]}
        />
        {mode === "length" ? (
          <div className="dg-job-time-range">
            <NumberField
              nullable
              aria-label="Hours"
              min={0}
              max={23}
              className="dg-job-number"
              value={form.defaultDurationHours}
              onChange={(defaultDurationHours) => setLength({ defaultDurationHours })}
              disabled={disabled}
            />
            <span>hours</span>
            <NumberField
              nullable
              aria-label="Minutes"
              min={0}
              max={59}
              className="dg-job-number"
              value={form.defaultDurationMinutes}
              onChange={(defaultDurationMinutes) => setLength({ defaultDurationMinutes })}
              disabled={disabled}
            />
            <span>minutes</span>
          </div>
        ) : (
          <div className="dg-job-time-range">
            <TimeOfDaySelect
              label="Start"
              value={form.defaultStartTime}
              onChange={(defaultStartTime) => setTime({ defaultStartTime })}
              disabled={disabled}
            />
            <span>to</span>
            <TimeOfDaySelect
              label="End"
              value={form.defaultEndTime}
              onChange={(defaultEndTime) => setTime({ defaultEndTime })}
              disabled={disabled}
            />
          </div>
        )}
      </div>
      <div className="dg-job-color">
        <div className="dg-job-color-row">
          <span className="dg-editor-field-label">Color: {getPresetByBg(form.color).name}</span>
          <JobPreviewPill
            primary={getJobPreviewLabel({
              jobName: form.name,
              jobAbbr: form.abbr,
              shiftDisplayMode,
            })}
            bg={form.color}
            mode={shiftDisplayMode}
          />
        </div>
        {disabled ? null : (
          <ColorSwatches
            label="Color"
            groups={PREDEFINED_COLOR_GROUPS.map((group) => ({
              label: group.label,
              swatches: group.colors.map((color) => ({
                name: color.name,
                value: color.bg,
                shown: resolvedTheme === "dark" ? toDarkPillColors(color.bg).bg : color.bg,
              })),
            }))}
            value={getPresetByBg(form.color).bg}
            onChange={(bg) =>
              onChange((prev) => ({
                ...prev,
                color: bg,
                text: getPresetByBg(bg).text,
                border: TRANSPARENT_BORDER,
              }))
            }
          />
        )}
      </div>
    </>
  );
}
