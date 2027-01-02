import type { ShiftCategory, ShiftDisplayMode } from "@/types";
import { pluralLabelNoun, singularLabelNoun } from "@dubgrid/domain";
import { withArticle } from "@/lib/organization-words";
import { Button } from "@/components/Button";
import { getJobShiftColorOverride, getJobShiftTimeOverride } from "@/lib/job-placement";
import { getPresetByBg } from "@/lib/colors";
import { fmt12h } from "@/lib/utils";
import type { ColorUse } from "../PresetSwatches";
import { PresetColorPicker, PresetColorDot, TimeInput12h } from "../shared";
import { EditorSection } from "./EditorSection";
import { JobPreviewPill } from "./JobPreviewPill";
import {
  DEFAULT_JOB_PRESET_COLOR,
  getShiftPreviewPrimaryLabel,
  shiftTimes,
  toggleId,
  withShiftColor,
  withShifts,
  withShiftTime,
  type JobFormState,
} from "./job-form";

type UpdateForm = (update: (form: JobFormState) => JobFormState) => void;

function hoursText(start: string | null | undefined, end: string | null | undefined): string {
  return start && end ? `${fmt12h(start)} - ${fmt12h(end)}` : "No set hours";
}

function ShiftRow({
  form,
  onChange,
  shift,
  area,
  previewJob,
  shiftDisplayMode,
  colorUses,
  disabled,
}: {
  form: JobFormState;
  onChange: UpdateForm;
  shift: ShiftCategory;
  /** The shift's area, when another shift has the same name. */
  area: string | null;
  previewJob: string | null;
  shiftDisplayMode: ShiftDisplayMode;
  colorUses: ColorUse[];
  disabled: boolean;
}) {
  const isChosen = form.applicableShiftIds.includes(shift.id);
  const fullName = area ? `${shift.name}, ${area}` : shift.name;
  const shiftHours = hoursText(shift.startTime, shift.endTime);
  const shiftColor = shift.color ?? DEFAULT_JOB_PRESET_COLOR;
  const ownColor = getJobShiftColorOverride(form, shift.id);
  const ownTime = getJobShiftTimeOverride(form, shift.id);
  const color = ownColor ?? shiftColor;
  const times = shiftTimes(form, shift);

  return (
    <div className="dg-job-shift-row">
      <label className="dg-job-shift-name">
        <input
          type="checkbox"
          className="dg-checkbox"
          aria-label={fullName}
          checked={isChosen}
          disabled={disabled}
          onChange={() =>
            onChange((prev) => withShifts(prev, toggleId(prev.applicableShiftIds, shift.id)))
          }
        />
        <span className="min-w-0">
          <span className="dg-job-shift-title">{shift.name}</span>
          {area ? <span className="dg-job-shift-area">{area}</span> : null}
        </span>
      </label>
      {isChosen ? (
        <>
          <div className="dg-job-shift-time">
            <div role="group" aria-label={`${fullName} time`} className="dg-job-time-range">
              <TimeInput12h
                required
                label={`${fullName} starts`}
                value={times.startTime}
                disabled={disabled}
                onChange={(startTime) =>
                  onChange((prev) => withShiftTime(prev, shift, { startTime }))
                }
              />
              <span>to</span>
              <TimeInput12h
                required
                label={`${fullName} ends`}
                value={times.endTime}
                disabled={disabled}
                onChange={(endTime) => onChange((prev) => withShiftTime(prev, shift, { endTime }))}
              />
            </div>
            {ownTime && !disabled ? (
              <Button
                type="button"
                className="dg-job-link dg-job-reset"
                aria-label={`Reset to shift time, ${shiftHours}, for ${fullName}`}
                onClick={() => onChange((prev) => withShiftTime(prev, shift, null))}
              >
                {`Reset to shift time, ${shiftHours}`}
              </Button>
            ) : null}
          </div>
          <div className="dg-job-shift-color">
            <PresetColorPicker
              field
              label={`Color for ${fullName}`}
              valueBg={color}
              uses={colorUses}
              disabled={disabled}
              onChange={(preset) => onChange((prev) => withShiftColor(prev, shift, preset.bg))}
            />
            {ownColor && !disabled ? (
              <Button
                type="button"
                className="dg-job-link dg-job-reset"
                aria-label={`Reset to shift color, ${getPresetByBg(shiftColor).name}, for ${fullName}`}
                onClick={() => onChange((prev) => withShiftColor(prev, shift, null))}
              >
                <PresetColorDot bg={shiftColor} size={14} />
                Reset to shift color
              </Button>
            ) : null}
          </div>
          <div className="dg-job-shift-preview">
            <JobPreviewPill
              primary={getShiftPreviewPrimaryLabel({
                shiftName: shift.name,
                shiftAbbr: shift.abbr,
                shiftDisplayMode,
              })}
              secondary={previewJob}
              bg={color}
              mode={shiftDisplayMode}
              previewId={String(shift.id)}
            />
          </div>
        </>
      ) : (
        <>
          <span className="dg-job-shift-time dg-job-shift-off">{shiftHours}</span>
          <span className="dg-job-shift-color dg-edit-list-wide" />
          <span className="dg-job-shift-preview dg-edit-list-wide" />
        </>
      )}
    </div>
  );
}

/** Which shifts a job is worked on, each with the time, color and look it has there. */
export function ShiftsSection({
  form,
  onChange,
  shifts,
  sharedAreaByShiftId,
  previewJob,
  shiftDisplayMode,
  colorUses,
  focusAreaLabel,
  disabled,
}: {
  form: JobFormState;
  onChange: UpdateForm;
  /** The shifts in the chosen areas. */
  shifts: readonly ShiftCategory[];
  sharedAreaByShiftId: ReadonlyMap<number, string | null>;
  previewJob: string | null;
  shiftDisplayMode: ShiftDisplayMode;
  /** The colors of the shifts and the general jobs. */
  colorUses: ColorUse[];
  focusAreaLabel: string;
  disabled: boolean;
}) {
  const chosen = shifts.filter((shift) => form.applicableShiftIds.includes(shift.id));
  const changed = chosen.filter(
    (shift) =>
      getJobShiftTimeOverride(form, shift.id) != null ||
      getJobShiftColorOverride(form, shift.id) != null,
  ).length;
  const allChosen = shifts.length > 0 && chosen.length === shifts.length;
  const summary =
    chosen.length === 0
      ? "No shifts chosen"
      : `${chosen.length} of ${shifts.length} shifts${changed > 0 ? `, ${changed} changed for this job` : ""}`;

  return (
    <EditorSection
      title="Which shifts it is worked on"
      help="Each shift keeps its own time and color unless you change it for this job."
      summary={summary}
    >
      {shifts.length === 0 ? (
        <p className="dg-job-note">
          {form.focusAreaIds.length === 0
            ? `Choose ${withArticle(singularLabelNoun(focusAreaLabel))} to see its shifts.`
            : `No shifts exist in the chosen ${pluralLabelNoun(focusAreaLabel)} yet.`}
        </p>
      ) : (
        <div
          className={`dg-job-shifts${shiftDisplayMode === "name" ? " dg-job-shifts--names" : ""}`}
        >
          <div className="dg-job-shift-row dg-job-shift-headings">
            <label className="dg-job-shift-name">
              <input
                type="checkbox"
                className="dg-checkbox"
                aria-label="Select all shifts"
                checked={allChosen}
                disabled={disabled}
                onChange={() =>
                  onChange((prev) =>
                    withShifts(prev, allChosen ? [] : shifts.map((shift) => shift.id)),
                  )
                }
              />
              <span className="dg-edit-list-wide">Shift</span>
              <span className="dg-edit-list-narrow">All shifts</span>
            </label>
            <span className="dg-job-shift-time dg-edit-list-wide">Time</span>
            <span className="dg-job-shift-color dg-edit-list-wide">Color</span>
            <span className="dg-job-shift-preview dg-edit-list-wide">On grid</span>
          </div>
          {shifts.map((shift) => (
            <ShiftRow
              key={shift.id}
              form={form}
              onChange={onChange}
              shift={shift}
              area={sharedAreaByShiftId.get(shift.id) ?? null}
              previewJob={previewJob}
              shiftDisplayMode={shiftDisplayMode}
              colorUses={colorUses}
              disabled={disabled}
            />
          ))}
        </div>
      )}
    </EditorSection>
  );
}
