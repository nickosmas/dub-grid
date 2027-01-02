"use client";

import { useRef } from "react";
import { useTheme } from "next-themes";
import { toast } from "sonner";
import { DEFAULT_ORGANIZATION_LABELS, pluralLabelNoun, singularLabelNoun } from "@dubgrid/domain";
import type { FocusArea, ShiftCategory, ShiftDisplayMode } from "@/types";
import { Button } from "@/components/Button";
import { EmptyState } from "@/components/EmptyState";
import { NumberField } from "@/components/ui/number-field";
import {
  checkShiftCategoryDependencies,
  deleteShiftCategory,
  upsertShiftCategory,
} from "@/features/settings/client";
import {
  DEFAULT_PREDEFINED_COLOR_BG,
  FILLED_PILL_BORDER,
  PREDEFINED_COLORS,
  getPresetByBg,
  toDarkPillColors,
} from "@/lib/colors";
import { formatClientErrorMessage } from "@/lib/client-facing";
import {
  getCodeError,
  getLineTextError,
  normalizeCode,
  normalizeLineText,
} from "@/lib/form-validation";
import * as Sentry from "@/lib/sentry";
import { calcNetDuration, fmt12h } from "@/lib/utils";
import { AddRowButton, EditableRow, EditorField, RowEditor } from "./EditableList";
import { PresetSwatches } from "./PresetSwatches";
import { SectionCard, TimeInput12h } from "./shared";
import {
  SHIFT_CODE_MAX_LENGTH,
  automaticShiftCode,
  isSameShiftDraft,
  shiftCode,
  shiftHoursProblem,
  toShiftDraft,
  type ShiftDraft,
} from "./shift-form";
import { useArchiveRow } from "./useArchiveRow";
import { useRowEditor, type RowId } from "./useRowEditor";

const NAME_RULES = { label: "Shift name", maxLength: 50, required: true, disallowUrl: true };
const CODE_RULES = { label: "Shift code", maxLength: SHIFT_CODE_MAX_LENGTH, uppercase: true };

const isSameText = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** "7:00 AM - 3:30 PM" and "8h after a 30m break", or that there are none. */
function ShiftHours({
  startTime,
  endTime,
  breakMinutes,
}: Pick<ShiftCategory, "startTime" | "endTime" | "breakMinutes">) {
  const length = calcNetDuration(startTime, endTime, breakMinutes);
  if (!length) return <>No set hours</>;
  return (
    <>
      {fmt12h(startTime)} - {fmt12h(endTime)} ({length}
      {breakMinutes ? ` after a ${breakMinutes}m break` : ""})
    </>
  );
}

function ShiftPill({ color, text, mode }: { color: string; text: string; mode: string }) {
  const { resolvedTheme } = useTheme();
  const preset = getPresetByBg(color);
  const pill = resolvedTheme === "dark" ? toDarkPillColors(preset.bg) : preset;
  return (
    <span
      data-shift-category-preview={mode}
      className="dg-settings-pill"
      style={{ background: pill.bg, border: FILLED_PILL_BORDER, color: pill.text }}
    >
      {text}
    </span>
  );
}

/** Each schedule area's shifts. One opens at a time, and each saves on its own. */
export default function ShiftCategoriesSettings({
  shiftCategories,
  focusAreas,
  orgId,
  onChange,
  canManageScheduleDefinitions,
  shiftDisplayMode = "code",
  focusAreaLabel = DEFAULT_ORGANIZATION_LABELS.focusArea,
}: {
  shiftCategories: ShiftCategory[];
  focusAreas: FocusArea[];
  orgId: string;
  onChange: (categories: ShiftCategory[]) => void;
  canManageScheduleDefinitions: boolean;
  shiftDisplayMode?: ShiftDisplayMode;
  focusAreaLabel?: string;
}) {
  const areaNoun = singularLabelNoun(focusAreaLabel);
  const areasNoun = pluralLabelNoun(focusAreaLabel);
  const isNameMode = shiftDisplayMode === "name";
  const shifts = useRef(shiftCategories);
  shifts.current = shiftCategories;

  const inArea = (focusAreaId: number | null) =>
    shiftCategories.filter((shift) => (shift.focusAreaId ?? null) === focusAreaId);

  const blankFor = (focusAreaId: number | null): ShiftDraft => ({
    name: "",
    code: "",
    color:
      PREDEFINED_COLORS[inArea(focusAreaId).length % PREDEFINED_COLORS.length]?.bg ??
      DEFAULT_PREDEFINED_COLOR_BG,
    startTime: null,
    endTime: null,
    breakMinutes: null,
    focusAreaId,
  });

  // A name and a code are each used once in a schedule area.
  const errorsOf = (draft: ShiftDraft, id: RowId) => {
    const others = inArea(draft.focusAreaId).filter((shift) => shift.id !== id);
    const code = shiftCode(draft.code, draft.name);
    return {
      name: !draft.name.trim()
        ? null
        : (getLineTextError(draft.name, NAME_RULES) ??
          (others.some((shift) => isSameText(shift.name, draft.name))
            ? `Another shift in this ${areaNoun} already uses that name.`
            : null)),
      code:
        isNameMode || !code
          ? null
          : ((draft.code.trim() ? getCodeError(draft.code, CODE_RULES) : null) ??
            (others.some((shift) => shiftCode(shift.abbr, shift.name) === code)
              ? draft.code.trim()
                ? `Another shift in this ${areaNoun} already uses that code.`
                : `Another shift in this ${areaNoun} already uses ${code}. Enter a different code.`
              : null)),
      hours: shiftHoursProblem(draft),
    };
  };

  const save = async (draft: ShiftDraft, id: RowId) => {
    try {
      const name = normalizeLineText(draft.name, NAME_RULES);
      const saved = await upsertShiftCategory({
        id: id === "new" ? undefined : id,
        orgId,
        name,
        abbr: draft.code.trim()
          ? normalizeCode(draft.code, CODE_RULES)
          : automaticShiftCode(name) || null,
        startTime: draft.startTime || null,
        endTime: draft.endTime || null,
        color: draft.color,
        sortOrder:
          shifts.current.find((shift) => shift.id === id)?.sortOrder ??
          inArea(draft.focusAreaId).length,
        focusAreaId: draft.focusAreaId,
        breakMinutes: draft.breakMinutes,
      });
      onChange(
        shifts.current.some((shift) => shift.id === saved.id)
          ? shifts.current.map((shift) => (shift.id === saved.id ? saved : shift))
          : [...shifts.current, saved],
      );
      toast.success("Shift saved");
      return true;
    } catch (error) {
      Sentry.captureException(error);
      toast.error(formatClientErrorMessage(error, "Couldn't save that shift. Try again."));
      return false;
    }
  };

  const editor = useRowEditor<ShiftCategory, ShiftDraft>({
    guardId: "shift-categories-editor",
    rows: shiftCategories,
    blank: blankFor(null),
    toDraft: (shift) => toShiftDraft(shift, DEFAULT_PREDEFINED_COLOR_BG),
    isSame: isSameShiftDraft,
    isValid: (draft, id) =>
      !!draft.name.trim() && !Object.values(errorsOf(draft, id)).some((problem) => problem),
    onSave: save,
  });
  const { draft } = editor;

  const { archive, isChecking, archiveDialog } = useArchiveRow<ShiftCategory>({
    onCheck: (shift) => checkShiftCategoryDependencies(shift.id, orgId),
    consequence: "It stays on past schedules but can't be picked for anything new.",
    onRemove: async (shift, isPermanent) => {
      try {
        await deleteShiftCategory(shift.id, orgId, isPermanent);
        editor.closeRow(shift.id);
        onChange(shifts.current.filter((candidate) => candidate.id !== shift.id));
        toast.success(isPermanent ? "Shift deleted" : "Shift archived");
      } catch (error) {
        Sentry.captureException(error);
        toast.error(
          formatClientErrorMessage(
            error,
            `Couldn't ${isPermanent ? "delete" : "archive"} that shift. Try again.`,
          ),
        );
      }
    },
  });

  const renderEditor = (shift?: ShiftCategory) => {
    const errors = editor.saving
      ? { name: null, code: null, hours: null }
      : errorsOf(draft, shift?.id ?? "new");
    const auto = automaticShiftCode(draft.name);
    const colorName = getPresetByBg(draft.color).name;
    return (
      <RowEditor
        isNew={!shift}
        isDirty={editor.isDirty}
        canSave={editor.canSave}
        saving={editor.saving}
        onSave={editor.save}
        onDiscard={editor.discard}
        onClose={editor.close}
        onArchive={shift ? () => archive(shift) : undefined}
        archiving={isChecking}
      >
        <EditorField label="Name" error={errors.name} style={{ flex: "3 1 240px" }}>
          <input
            value={draft.name}
            onChange={(event) => editor.edit({ name: event.target.value })}
            className="dg-input"
            maxLength={50}
            placeholder="e.g. Day Shift"
            aria-invalid={errors.name ? true : undefined}
          />
        </EditorField>
        {isNameMode ? null : (
          <EditorField
            label="Code"
            error={errors.code}
            hint={
              auto && !draft.code.trim()
                ? `Leave empty to use ${auto}.`
                : `Up to ${SHIFT_CODE_MAX_LENGTH} characters.`
            }
            style={{ flex: "1 1 120px" }}
          >
            <input
              value={draft.code}
              onChange={(event) => editor.edit({ code: event.target.value.toUpperCase() })}
              className="dg-input"
              maxLength={SHIFT_CODE_MAX_LENGTH}
              placeholder={auto || "e.g. D"}
              aria-invalid={errors.code ? true : undefined}
            />
          </EditorField>
        )}
        <div className="dg-editor-row">
          <div className="dg-shift-hours">
            <div className="dg-editor-field-control">
              <span className="dg-editor-field-label">Start</span>
              <TimeInput12h
                label="Start"
                value={draft.startTime}
                onChange={(startTime) => editor.edit({ startTime })}
              />
            </div>
            <div className="dg-editor-field-control">
              <span className="dg-editor-field-label">End</span>
              <TimeInput12h
                label="End"
                value={draft.endTime}
                onChange={(endTime) => editor.edit({ endTime })}
              />
            </div>
            <label className="dg-editor-field-control">
              <span className="dg-editor-field-label">Break (min)</span>
              <NumberField
                nullable
                min={0}
                max={480}
                value={draft.breakMinutes}
                onChange={(breakMinutes) => editor.edit({ breakMinutes })}
                placeholder="None"
                style={{ width: 120 }}
              />
            </label>
          </div>
          {errors.hours ? (
            <p role="alert" className="dg-editor-field-error">
              {errors.hours}
            </p>
          ) : (
            <p className="dg-editor-field-hint">
              <ShiftHours {...draft} />
            </p>
          )}
        </div>
        <div className="dg-editor-row">
          <span className="dg-editor-field-label">Color: {colorName}</span>
          <PresetSwatches
            label="Color"
            value={draft.color}
            uses={[
              ...shiftCategories
                .filter((other) => other.id !== shift?.id)
                .map((other) => ({
                  bg: other.color ?? DEFAULT_PREDEFINED_COLOR_BG,
                  name: other.name,
                  code: isNameMode ? null : shiftCode(other.abbr, other.name),
                })),
              {
                bg: draft.color,
                name: draft.name.trim() || "This shift",
                code: isNameMode ? null : shiftCode(draft.code, draft.name),
              },
            ]}
            onChange={(color) => editor.edit({ color })}
          />
        </div>
        <div className="dg-editor-row dg-editor-row--inline">
          <span className="dg-editor-field-label">On the schedule</span>
          <ShiftPill
            color={draft.color}
            text={
              isNameMode ? draft.name.trim() || "Name" : shiftCode(draft.code, draft.name) || "Code"
            }
            mode="sample"
          />
        </div>
      </RowEditor>
    );
  };

  const addingTo = editor.openId === "new" ? draft.focusAreaId : undefined;

  return (
    <div ref={editor.listRef} className="dg-job-cards">
      {focusAreas.length === 0 ? (
        <EmptyState
          size="compact"
          title={`No ${areasNoun} yet`}
          description={`Create ${areasNoun} first, then add shifts to each one.`}
        />
      ) : null}
      {focusAreas.map((area) => {
        const rows = editor.shownRows.filter((shift) => shift.focusAreaId === area.id);
        const isAdding = addingTo === area.id;
        const add = () => editor.openEditor("new", blankFor(area.id));
        return (
          <SectionCard key={area.id} noPadding>
            <div className="dg-card-header-bar dg-job-card-head">
              <h2 className="dg-card-title">{area.name}</h2>
            </div>
            {rows.length === 0 && !isAdding ? (
              <EmptyState
                size="compact"
                title="No shifts yet"
                action={
                  canManageScheduleDefinitions ? (
                    <Button
                      type="button"
                      onClick={add}
                      className="dg-btn dg-btn-secondary dg-btn-sm"
                    >
                      Add shift
                    </Button>
                  ) : undefined
                }
                style={{ margin: "12px 16px" }}
              />
            ) : (
              <>
                {rows.map((shift) => (
                  <div key={shift.id} data-row-id={shift.id}>
                    {editor.openId === shift.id ? (
                      renderEditor(shift)
                    ) : (
                      <EditableRow
                        name={shift.name}
                        onEdit={
                          canManageScheduleDefinitions
                            ? () => editor.openEditor(shift.id)
                            : undefined
                        }
                      >
                        {isNameMode ? null : (
                          <span className="dg-edit-list-code">
                            <ShiftPill
                              color={shift.color ?? DEFAULT_PREDEFINED_COLOR_BG}
                              text={shiftCode(shift.abbr, shift.name)}
                              mode="code"
                            />
                          </span>
                        )}
                        <span className="dg-edit-list-name">
                          {isNameMode ? (
                            <ShiftPill
                              color={shift.color ?? DEFAULT_PREDEFINED_COLOR_BG}
                              text={shift.name}
                              mode="name"
                            />
                          ) : (
                            shift.name
                          )}
                          <span className="dg-edit-list-narrow">
                            <ShiftHours {...shift} />
                          </span>
                        </span>
                        <span className="dg-edit-list-needs dg-edit-list-wide dg-tabular-nums">
                          <ShiftHours {...shift} />
                        </span>
                      </EditableRow>
                    )}
                  </div>
                ))}
                {isAdding ? <div data-row-id="new">{renderEditor()}</div> : null}
                {canManageScheduleDefinitions ? (
                  <AddRowButton onClick={add}>Add shift</AddRowButton>
                ) : null}
              </>
            )}
          </SectionCard>
        );
      })}
      {editor.unsavedChangesDialog}
      {archiveDialog}
    </div>
  );
}
