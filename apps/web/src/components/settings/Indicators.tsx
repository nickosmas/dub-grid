"use client";

import { useRef } from "react";
import { useTheme } from "next-themes";
import { toast } from "sonner";
import type { IndicatorType, ShiftCategory, ShiftDisplayMode } from "@/types";
import { Button } from "@/components/Button";
import { EmptyState } from "@/components/EmptyState";
import { NoteDot } from "@/components/schedule-grid/noteDots";
import {
  checkIndicatorTypeDependencies,
  deleteIndicatorType,
  upsertIndicatorType,
} from "@/features/settings/client";
import * as Sentry from "@/lib/sentry";
import { formatClientErrorMessage } from "@/lib/client-facing";
import {
  DEFAULT_PREDEFINED_COLOR_BG,
  FILLED_PILL_BORDER,
  getReadableTextColor,
  resolveShiftPillColors,
} from "@/lib/colors";
import { getLineTextError, normalizeLineText } from "@/lib/form-validation";
import { DEFAULT_SCHEDULE_NOTE_COLOR, SCHEDULE_NOTE_COLORS } from "@/lib/schedule-note-colors";
import { ColorSwatches } from "./ColorSwatches";
import { AddRowButton, EditableList, EditableRow, EditorField, RowEditor } from "./EditableList";
import { useArchiveRow } from "./useArchiveRow";
import { useRowEditor, type RowId } from "./useRowEditor";

type NoteDraft = Pick<IndicatorType, "name" | "color">;

const BLANK: NoteDraft = { name: "", color: DEFAULT_SCHEDULE_NOTE_COLOR };
const NAME_RULES = {
  label: "Schedule note name",
  maxLength: 50,
  required: true,
  disallowUrl: true,
} as const;

const isSameText = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** A shift of the organization's own, with the note's dot where the schedule puts it. */
function NotePreview({
  color,
  shift,
  shiftDisplayMode,
}: {
  color: string;
  shift?: ShiftCategory;
  shiftDisplayMode: ShiftDisplayMode;
}) {
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === "dark";
  const fill = shift?.color ?? DEFAULT_PREDEFINED_COLOR_BG;
  const pill = resolveShiftPillColors(
    { color: fill, text: getReadableTextColor(fill), border: "" },
    isDark,
  );
  const code = shiftDisplayMode === "code" ? shift?.abbr?.trim() : "";
  return (
    <span
      className="dg-settings-note-preview"
      style={{ background: pill.color, border: FILLED_PILL_BORDER, color: pill.text }}
    >
      {code || shift?.name || "Shift"}
      <span className="dg-settings-note-preview-dot">
        <NoteDot color={color} rimColor={pill.text} isDark={isDark} />
      </span>
    </span>
  );
}

export default function Indicators({
  indicatorTypes,
  orgId,
  onChange,
  canManageIndicatorTypes,
  shiftCategories = [],
  shiftDisplayMode = "code",
}: {
  indicatorTypes: IndicatorType[];
  orgId: string;
  onChange: (types: IndicatorType[]) => void;
  canManageIndicatorTypes: boolean;
  /** The first of these is what the preview draws the dot on. */
  shiftCategories?: ShiftCategory[];
  shiftDisplayMode?: ShiftDisplayMode;
}) {
  const notes = useRef(indicatorTypes);
  notes.current = indicatorTypes;

  const nameErrorOf = (draft: NoteDraft, id: RowId) => {
    if (!draft.name.trim()) return null;
    const isTaken = indicatorTypes.some(
      (note) => note.id !== id && isSameText(note.name, draft.name),
    );
    return (
      getLineTextError(draft.name, NAME_RULES) ??
      (isTaken ? "Another schedule note already uses that name." : null)
    );
  };

  const save = async (draft: NoteDraft, id: RowId) => {
    try {
      const saved = await upsertIndicatorType({
        id: id === "new" ? undefined : id,
        orgId,
        name: normalizeLineText(draft.name, NAME_RULES),
        color: draft.color,
        sortOrder: notes.current.find((note) => note.id === id)?.sortOrder ?? notes.current.length,
      });
      const isListed = notes.current.some((note) => note.id === saved.id);
      onChange(
        isListed
          ? notes.current.map((note) => (note.id === saved.id ? saved : note))
          : [...notes.current, saved],
      );
      toast.success("Schedule note saved");
      return true;
    } catch (error) {
      Sentry.captureException(error);
      toast.error(formatClientErrorMessage(error, "Couldn't save that schedule note."));
      return false;
    }
  };

  const editor = useRowEditor<IndicatorType, NoteDraft>({
    guardId: "schedule-notes",
    rows: indicatorTypes,
    blank: BLANK,
    toDraft: ({ name, color }) => ({ name, color }),
    isSame: (a, b) =>
      a.name.trim() === b.name.trim() && a.color.toLowerCase() === b.color.toLowerCase(),
    isValid: (draft, id) => !!draft.name.trim() && !nameErrorOf(draft, id),
    onSave: save,
  });

  const { archive, isChecking, archiveDialog } = useArchiveRow<IndicatorType>({
    onCheck: (note) => checkIndicatorTypeDependencies(note.id, orgId),
    consequence: "Notes already placed stay, but it can't be picked for anything new.",
    onRemove: async (note, isPermanent) => {
      try {
        await deleteIndicatorType(note.id, orgId, isPermanent);
        editor.closeRow(note.id);
        onChange(notes.current.filter((candidate) => candidate.id !== note.id));
        toast.success(isPermanent ? "Schedule note deleted" : "Schedule note archived");
      } catch (error) {
        Sentry.captureException(error);
        toast.error(
          isPermanent
            ? "Couldn't delete that schedule note. Try again."
            : "Couldn't archive that schedule note. Try again.",
        );
      }
    },
  });

  const { draft } = editor;
  const presetColor = SCHEDULE_NOTE_COLORS.find(({ value }) => isSameText(value, draft.color));
  const renderEditor = (note?: IndicatorType) => {
    const nameError = editor.saving ? null : nameErrorOf(draft, note?.id ?? "new");
    return (
      <RowEditor
        isNew={!note}
        isDirty={editor.isDirty}
        canSave={editor.canSave}
        saving={editor.saving}
        onSave={editor.save}
        onDiscard={editor.discard}
        onClose={editor.close}
        onArchive={note ? () => archive(note) : undefined}
        archiving={isChecking}
      >
        <EditorField label="Name" error={nameError} style={{ flex: "1 1 100%" }}>
          <input
            value={draft.name}
            onChange={(event) => editor.edit({ name: event.target.value })}
            className="dg-input"
            maxLength={50}
            placeholder="e.g. Readings"
            aria-invalid={nameError ? true : undefined}
          />
        </EditorField>
        <div className="dg-editor-row">
          <span className="dg-editor-field-label">Color: {presetColor?.name ?? "Custom"}</span>
          <div className="dg-settings-note-colors">
            <ColorSwatches
              label="Color"
              size="md"
              groups={[{ swatches: [...SCHEDULE_NOTE_COLORS] }]}
              value={draft.color}
              onChange={(color) => editor.edit({ color })}
            />
            <label
              className="dg-settings-custom-color"
              data-chosen={presetColor ? undefined : true}
            >
              <input
                type="color"
                value={draft.color.startsWith("#") ? draft.color : DEFAULT_SCHEDULE_NOTE_COLOR}
                onChange={(event) => editor.edit({ color: event.target.value })}
              />
              Custom color
            </label>
          </div>
        </div>
        <div className="dg-editor-row dg-editor-row--inline">
          <span className="dg-editor-field-label">On the schedule</span>
          <NotePreview
            color={draft.color}
            shift={shiftCategories.find((shift) => !shift.archivedAt)}
            shiftDisplayMode={shiftDisplayMode}
          />
        </div>
      </RowEditor>
    );
  };

  if (indicatorTypes.length === 0 && editor.openId === null) {
    return (
      <EmptyState
        size="compact"
        title="No schedule notes yet"
        description="Schedule notes flag readings, conflicts, and other details on a person's shift."
        action={
          canManageIndicatorTypes ? (
            <Button
              onClick={() => editor.openEditor("new")}
              className="dg-btn dg-btn-secondary dg-btn-sm"
            >
              Add schedule note
            </Button>
          ) : undefined
        }
      />
    );
  }

  return (
    <div ref={editor.listRef}>
      <EditableList>
        {editor.shownRows.map((note) => (
          <div key={note.id} data-row-id={note.id}>
            {editor.openId === note.id ? (
              renderEditor(note)
            ) : (
              <EditableRow
                name={note.name}
                onEdit={canManageIndicatorTypes ? () => editor.openEditor(note.id) : undefined}
              >
                <NoteDot color={note.color} rimColor="var(--dg-color-border)" size={14} />
                <span className="dg-edit-list-name">{note.name}</span>
              </EditableRow>
            )}
          </div>
        ))}
        {editor.openId === "new" ? <div data-row-id="new">{renderEditor()}</div> : null}
        {canManageIndicatorTypes ? (
          <AddRowButton onClick={() => editor.openEditor("new")}>Add schedule note</AddRowButton>
        ) : null}
      </EditableList>
      {editor.unsavedChangesDialog}
      {archiveDialog}
    </div>
  );
}
