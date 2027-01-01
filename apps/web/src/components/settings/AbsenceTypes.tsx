"use client";

import { useRef } from "react";
import { useTheme } from "next-themes";
import { toast } from "sonner";
import type { AbsenceType, ShiftDisplayMode } from "@/types";
import { Button } from "@/components/Button";
import { EmptyState } from "@/components/EmptyState";
import {
  checkAbsenceTypeDependencies,
  deleteAbsenceType,
  upsertAbsenceType,
} from "@/features/settings/client";
import * as Sentry from "@/lib/sentry";
import {
  getCodeError,
  getLineTextError,
  normalizeCode,
  normalizeLineText,
} from "@/lib/form-validation";
import {
  DEFAULT_PREDEFINED_COLOR,
  FILLED_PILL_BORDER,
  PREDEFINED_COLOR_GROUPS,
  TRANSPARENT_BORDER,
  getPresetByBg,
  toDarkPillColors,
} from "@/lib/colors";
import { absenceStripeFill } from "@/lib/absence-stripes";
import { formatClientErrorMessage } from "@/lib/client-facing";
import { ColorSwatches } from "./ColorSwatches";
import {
  AddRowButton,
  EditableList,
  EditableListHeadings,
  EditableRow,
  EditorField,
  RowEditor,
} from "./EditableList";
import { useArchiveRow } from "./useArchiveRow";
import { useRowEditor, type RowId } from "./useRowEditor";

type AbsenceTypeDraft = Pick<AbsenceType, "label" | "name" | "color" | "border" | "text">;

const BLANK: AbsenceTypeDraft = {
  label: "",
  name: "",
  color: DEFAULT_PREDEFINED_COLOR.bg,
  border: TRANSPARENT_BORDER,
  text: DEFAULT_PREDEFINED_COLOR.text,
};
const NAME_RULES = {
  label: "Absence name",
  maxLength: 50,
  required: true,
  disallowUrl: true,
} as const;
const codeRules = (isNameMode: boolean) => ({
  label: "Absence code",
  maxLength: 6,
  required: !isNameMode,
  uppercase: true,
});

const isSameText = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

function toDraft({ label, name, color, border, text }: AbsenceType): AbsenceTypeDraft {
  return {
    label,
    name,
    color: color === "transparent" ? DEFAULT_PREDEFINED_COLOR.bg : color,
    border,
    text: text === "transparent" ? DEFAULT_PREDEFINED_COLOR.text : text,
  };
}

const serialize = ({ label, name, color, border, text }: AbsenceTypeDraft) =>
  JSON.stringify([label.trim().toUpperCase(), name.trim(), color, border, text]);

/** An absence as the schedule draws it: its own color, striped. */
function AbsencePill({ color, text, mode }: { color: string; text: string; mode: string }) {
  const { resolvedTheme } = useTheme();
  const fill = absenceStripeFill(color, resolvedTheme === "dark");
  return (
    <span
      data-absence-type-preview={mode}
      className="dg-settings-pill"
      style={{ background: fill.background, border: FILLED_PILL_BORDER, color: fill.text }}
    >
      {text}
    </span>
  );
}

export default function AbsenceTypesSettings({
  absenceTypes,
  orgId,
  onChange,
  canManageScheduleDefinitions,
  shiftDisplayMode = "code",
}: {
  absenceTypes: AbsenceType[];
  orgId: string;
  onChange: (types: AbsenceType[]) => void;
  canManageScheduleDefinitions: boolean;
  shiftDisplayMode?: ShiftDisplayMode;
}) {
  const isNameMode = shiftDisplayMode === "name";
  const { resolvedTheme } = useTheme();
  const isDarkTheme = resolvedTheme === "dark";
  const types = useRef(absenceTypes);
  types.current = absenceTypes;

  const errorsOf = (draft: AbsenceTypeDraft, id: RowId) => {
    const others = absenceTypes.filter((type) => type.id !== id);
    const saved = absenceTypes.find((type) => type.id === id);
    const hasName = draft.name.trim().length > 0;
    const hasCode = draft.label.trim().length > 0;
    return {
      name: !hasName
        ? null
        : (getLineTextError(draft.name, NAME_RULES) ??
          // Two that already share a name can still have their color changed.
          (!(saved && isSameText(saved.name, draft.name)) &&
          others.some((type) => isSameText(type.name, draft.name))
            ? "Another absence type already uses that name."
            : null)),
      code: !hasCode
        ? null
        : (getCodeError(draft.label, codeRules(isNameMode)) ??
          (others.some((type) => isSameText(type.label, draft.label))
            ? "Another absence type already uses that code."
            : null)),
    };
  };

  const save = async (draft: AbsenceTypeDraft, id: RowId) => {
    try {
      const saved = await upsertAbsenceType({
        id: id === "new" ? undefined : id,
        orgId,
        label:
          draft.label.trim() || !isNameMode
            ? normalizeCode(draft.label, codeRules(isNameMode))
            : "",
        name: normalizeLineText(draft.name, NAME_RULES),
        color: draft.color,
        border: draft.border,
        text: draft.text,
        sortOrder: types.current.find((type) => type.id === id)?.sortOrder ?? types.current.length,
      });
      const isListed = types.current.some((type) => type.id === saved.id);
      onChange(
        isListed
          ? types.current.map((type) => (type.id === saved.id ? saved : type))
          : [...types.current, saved],
      );
      toast.success("Absence type saved");
      return true;
    } catch (error) {
      Sentry.captureException(error);
      toast.error(formatClientErrorMessage(error, "Couldn't save that absence type."));
      return false;
    }
  };

  const editor = useRowEditor<AbsenceType, AbsenceTypeDraft>({
    guardId: "absence-types",
    rows: absenceTypes,
    blank: BLANK,
    toDraft,
    isSame: (a, b) => serialize(a) === serialize(b),
    isValid: (draft, id) => {
      const errors = errorsOf(draft, id);
      return (
        !!draft.name.trim() && (isNameMode || !!draft.label.trim()) && !errors.name && !errors.code
      );
    },
    onSave: save,
  });

  const { archive, isChecking, archiveDialog } = useArchiveRow<AbsenceType>({
    onCheck: (type) => checkAbsenceTypeDependencies(type.id, orgId),
    consequence: "It stays on past schedules but can't be picked for anything new.",
    onRemove: async (type, isPermanent) => {
      try {
        await deleteAbsenceType(type.id, orgId, isPermanent);
        editor.closeRow(type.id);
        onChange(types.current.filter((candidate) => candidate.id !== type.id));
        toast.success(isPermanent ? "Absence type deleted" : "Absence type archived");
      } catch (error) {
        Sentry.captureException(error);
        toast.error(
          isPermanent
            ? "Couldn't delete that absence type. Try again."
            : "Couldn't archive that absence type. Try again.",
        );
      }
    },
  });

  const { draft } = editor;
  const renderEditor = (type?: AbsenceType) => {
    const errors = errorsOf(draft, type?.id ?? "new");
    return (
      <RowEditor
        isNew={!type}
        isDirty={editor.isDirty}
        canSave={editor.canSave}
        saving={editor.saving}
        onSave={editor.save}
        onDiscard={editor.discard}
        onClose={editor.close}
        onArchive={type ? () => archive(type) : undefined}
        archiving={isChecking}
      >
        <EditorField label="Name" error={errors.name} style={{ flex: "3 1 240px" }}>
          <input
            value={draft.name}
            onChange={(event) => editor.edit({ name: event.target.value })}
            className="dg-input"
            maxLength={50}
            placeholder="e.g. Vacation"
            aria-invalid={errors.name ? true : undefined}
          />
        </EditorField>
        {isNameMode ? null : (
          <EditorField
            label="Code"
            hint="Up to 6 characters."
            error={errors.code}
            style={{ flex: "1 1 120px" }}
          >
            <input
              value={draft.label}
              onChange={(event) => editor.edit({ label: event.target.value.toUpperCase() })}
              className="dg-input"
              maxLength={6}
              placeholder="e.g. PTO"
              aria-invalid={errors.code ? true : undefined}
            />
          </EditorField>
        )}
        <div className="dg-editor-row">
          <span className="dg-editor-field-label">Color: {getPresetByBg(draft.color).name}</span>
          <ColorSwatches
            label="Color"
            groups={PREDEFINED_COLOR_GROUPS.map((group) => ({
              label: group.label,
              swatches: group.colors.map((color) => ({
                name: color.name,
                value: color.bg,
                shown: isDarkTheme ? toDarkPillColors(color.bg).bg : color.bg,
              })),
            }))}
            value={getPresetByBg(draft.color).bg}
            onChange={(bg) =>
              editor.edit({ color: bg, text: getPresetByBg(bg).text, border: TRANSPARENT_BORDER })
            }
          />
        </div>
        <div className="dg-editor-row dg-editor-row--inline">
          <span className="dg-editor-field-label">On the schedule</span>
          {isNameMode ? null : (
            <AbsencePill color={draft.color} text={draft.label.trim() || "Code"} mode="sample" />
          )}
          <AbsencePill color={draft.color} text={draft.name.trim() || "Name"} mode="sample" />
        </div>
      </RowEditor>
    );
  };

  if (absenceTypes.length === 0 && editor.openId === null) {
    return (
      <EmptyState
        size="compact"
        title="No absence types yet"
        description="Create the absence and call-off labels your schedulers use."
        action={
          canManageScheduleDefinitions ? (
            <Button
              onClick={() => editor.openEditor("new")}
              className="dg-btn dg-btn-secondary dg-btn-sm"
            >
              Add absence type
            </Button>
          ) : undefined
        }
      />
    );
  }

  return (
    <div ref={editor.listRef}>
      <EditableList>
        <EditableListHeadings>
          {isNameMode ? null : <span className="dg-edit-list-code">Code</span>}
          <span className="dg-edit-list-name">Name</span>
        </EditableListHeadings>
        {editor.shownRows.map((type) => (
          <div key={type.id} data-row-id={type.id}>
            {editor.openId === type.id ? (
              renderEditor(type)
            ) : (
              <EditableRow
                name={type.name}
                onEdit={canManageScheduleDefinitions ? () => editor.openEditor(type.id) : undefined}
              >
                {isNameMode ? (
                  <span className="dg-edit-list-name">
                    <AbsencePill color={type.color} text={type.name} mode="name" />
                  </span>
                ) : (
                  <>
                    <span className="dg-edit-list-code">
                      <AbsencePill color={type.color} text={type.label} mode="code" />
                    </span>
                    <span className="dg-edit-list-name">{type.name}</span>
                  </>
                )}
              </EditableRow>
            )}
          </div>
        ))}
        {editor.openId === "new" ? <div data-row-id="new">{renderEditor()}</div> : null}
        {canManageScheduleDefinitions ? (
          <AddRowButton onClick={() => editor.openEditor("new")}>Add absence type</AddRowButton>
        ) : null}
      </EditableList>
      {editor.unsavedChangesDialog}
      {archiveDialog}
    </div>
  );
}
