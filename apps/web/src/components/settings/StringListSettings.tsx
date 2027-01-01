"use client";

import { useCallback, useMemo, useRef, useState, type CSSProperties } from "react";
import { pluralLabelNoun, singularLabel, singularLabelNoun } from "@dubgrid/domain";
import type { NamedItem } from "@/types";
import type { DependencyInfo } from "@/features/settings/client";
import { Button } from "@/components/Button";
import { EmptyState } from "@/components/EmptyState";
import { Switch } from "@/components/ui/switch";
import { useWizardMode } from "@/components/onboarding/WizardModeContext";
import { useSmoothReorder } from "@/hooks/useSmoothReorder";
import {
  getCodeError,
  getLineTextError,
  normalizeCode,
  normalizeLineText,
} from "@/lib/form-validation";
import { getCompactNamedItemLabel } from "@/lib/utils";
import {
  AddRowButton,
  EditableList,
  EditableListHeadings,
  EditableRow,
  EditorField,
  ReorderHandle,
  RowEditor,
} from "./EditableList";
import StringListWizardDraft from "./StringListWizardDraft";
import { useArchiveRow } from "./useArchiveRow";
import { useRowEditor, type RowId } from "./useRowEditor";

export interface StringListSettingsProps {
  label: string;
  items: NamedItem[];
  /**
   * Persist the edited list. `hardDeleteIds` lists IDs the user confirmed for
   * permanent deletion (no archived row left behind). The server always
   * re-verifies before performing a hard delete. Outside the setup wizard it
   * tells the user how it went, and throws when nothing was saved.
   */
  onSave: (items: NamedItem[], hardDeleteIds: number[]) => Promise<void>;
  placeholder: string;
  /** Noun for the add button ("role"). Defaults to the singular of `label`. */
  addLabel?: string;
  canEdit?: boolean;
  /** Keeps abbreviations behind a button in the setup wizard. */
  hideAbbr?: boolean;
  /** Checks what uses an item before it is archived. */
  onCheckDependencies?: (itemId: number) => Promise<DependencyInfo>;
  /** What archiving one of these leaves behind. */
  archiveConsequence?: string;
  /** Shows the switch that marks which roles a job can ask for. */
  showScheduleRoleToggle?: boolean;
  /** Certifications selectable as a role's requirement. Roles list only. */
  certifications?: NamedItem[];
  /** The organization's word for certifications, in the plural. */
  certificationLabel?: string;
  /** Shows the per-role picker for which certifications qualify someone for a role. */
  showRequiredCertifications?: boolean;
}

type ItemDraft = Pick<NamedItem, "name" | "abbr"> & {
  isScheduleRole: boolean;
  requiredCertificationIds: number[];
};

const DEFAULT_CONSEQUENCE = "It stays on past schedules but can't be picked for anything new.";
const BLANK: ItemDraft = {
  name: "",
  abbr: "",
  isScheduleRole: true,
  requiredCertificationIds: [],
};
const NAME_RULES = { label: "Name", maxLength: 80, required: true, disallowUrl: true } as const;
const ABBR_RULES = { label: "Abbreviation", maxLength: 20 } as const;

const automaticAbbr = (name: string) =>
  name.trim() ? getCompactNamedItemLabel({ name, abbr: "" }) : "";

/** An automatic abbreviation is left out of the draft, so it follows a rename. */
function toDraft(item: NamedItem): ItemDraft {
  const abbr = item.abbr.trim();
  return {
    name: item.name,
    abbr: abbr === automaticAbbr(item.name) ? "" : abbr,
    isScheduleRole: item.isScheduleRole ?? true,
    requiredCertificationIds: item.requiredCertificationIds ?? [],
  };
}

const serialize = (draft: ItemDraft) =>
  JSON.stringify([
    draft.name.trim(),
    draft.abbr.trim(),
    draft.isScheduleRole,
    [...draft.requiredCertificationIds].sort((a, b) => a - b),
  ]);

const nameKey = (name: string) => name.trim().replace(/\s+/g, " ").toLowerCase();

/**
 * An organization's roles or certifications. Each row opens and saves on its
 * own; the setup wizard keeps one draft of the whole list for its one save.
 */
export default function StringListSettings(props: StringListSettingsProps) {
  return useWizardMode() ? <StringListWizardDraft {...props} /> : <StringListRows {...props} />;
}

function StringListRows({
  label,
  items,
  onSave,
  placeholder,
  addLabel,
  canEdit = true,
  onCheckDependencies,
  archiveConsequence = DEFAULT_CONSEQUENCE,
  showScheduleRoleToggle = false,
  certifications,
  certificationLabel = "Certifications",
  showRequiredCertifications = false,
}: StringListSettingsProps) {
  const [order, setOrder] = useState<number[] | null>(null);
  const ordered = useMemo(() => {
    if (!order) return items;
    const place = new Map(order.map((id, index) => [id, index]));
    return [...items].sort(
      (a, b) => (place.get(a.id) ?? order.length) - (place.get(b.id) ?? order.length),
    );
  }, [items, order]);
  const list = useRef(ordered);
  list.current = ordered;

  const noun = singularLabelNoun(label);
  const activeCerts = useMemo(
    () => (certifications ?? []).filter((certification) => !certification.archivedAt),
    [certifications],
  );
  const showCerts = showRequiredCertifications && activeCerts.length > 0;
  const certificationNoun = singularLabelNoun(certificationLabel);
  const certsHeading = `${singularLabel(certificationLabel)} needed`;

  /** Whether the whole list was saved. The caller has already said so, or why not. */
  const persist = async (next: NamedItem[], hardDeleteIds: number[] = []) => {
    try {
      await onSave(
        next.map((item, sortOrder) => ({
          ...item,
          isScheduleRole: showScheduleRoleToggle
            ? (item.isScheduleRole ?? true)
            : item.isScheduleRole,
          requiredCertificationIds: showRequiredCertifications
            ? (item.requiredCertificationIds ?? [])
            : item.requiredCertificationIds,
          sortOrder,
        })),
        hardDeleteIds,
      );
      return true;
    } catch {
      return false;
    }
  };

  const errorsOf = (draft: ItemDraft, id: RowId) => {
    const isTaken = items.some(
      (item) => item.id !== id && nameKey(item.name) === nameKey(draft.name),
    );
    return {
      name: !draft.name.trim()
        ? null
        : (getLineTextError(draft.name, NAME_RULES) ??
          (isTaken ? `Another ${noun} already uses that name.` : null)),
      abbr: draft.abbr.trim() ? getCodeError(draft.abbr, ABBR_RULES) : null,
    };
  };

  const saveRow = (draft: ItemDraft, id: RowId) => {
    const name = normalizeLineText(draft.name, NAME_RULES);
    const change: Omit<NamedItem, "id" | "orgId" | "sortOrder"> = {
      name,
      abbr: normalizeCode(draft.abbr, ABBR_RULES) || automaticAbbr(name),
      ...(showScheduleRoleToggle ? { isScheduleRole: draft.isScheduleRole } : {}),
      ...(showRequiredCertifications
        ? { requiredCertificationIds: draft.requiredCertificationIds }
        : {}),
    };
    const current = list.current;
    return persist(
      id === "new"
        ? [...current, { id: -1, orgId: "", sortOrder: current.length, ...change }]
        : current.map((item) => (item.id === id ? { ...item, ...change } : item)),
    );
  };

  const editor = useRowEditor<NamedItem, ItemDraft>({
    guardId: `string-list:${label}`,
    rows: ordered,
    blank: BLANK,
    toDraft,
    isSame: (a, b) => serialize(a) === serialize(b),
    isValid: (draft, id) => {
      const errors = errorsOf(draft, id);
      return !!draft.name.trim() && !errors.name && !errors.abbr;
    },
    onSave: saveRow,
  });

  const { archive, isChecking, archiveDialog } = useArchiveRow<NamedItem>({
    onCheck: onCheckDependencies ? (item) => onCheckDependencies(item.id) : undefined,
    consequence: archiveConsequence,
    onRemove: async (item, isPermanent) => {
      const isSaved = await persist(
        list.current.filter((candidate) => candidate.id !== item.id),
        isPermanent ? [item.id] : [],
      );
      if (isSaved) editor.closeRow(item.id);
    },
    onRename: (item) => editor.focusName(item.id),
  });

  const canReorder = canEdit && editor.openId === null;
  const reorder = useSmoothReorder({
    items: ordered,
    enabled: canReorder && order === null,
    getId: useCallback((item: NamedItem) => item.id, []),
    onReorder: async (sourceIdx, dropIdx) => {
      if (sourceIdx === dropIdx) return;
      const next = [...list.current];
      const [moved] = next.splice(sourceIdx, 1);
      if (!moved) return;
      next.splice(dropIdx, 0, moved);
      setOrder(next.map((item) => item.id));
      await persist(next);
      // Saved, the list now arrives in this order; not saved, it goes back.
      setOrder(null);
    },
  });

  const needed = (item: NamedItem) =>
    (item.requiredCertificationIds ?? [])
      .map(
        (id) =>
          activeCerts.find((certification) => certification.id === id)?.name ??
          `Unknown ${certificationNoun}`,
      )
      .join(" or ") || "None";
  const abbrOf = (item: NamedItem) => item.abbr.trim() || automaticAbbr(item.name);
  const limits = (item: NamedItem) => (item.isScheduleRole === false ? "No" : "Yes");

  const { draft } = editor;
  const renderEditor = (item?: NamedItem) => {
    const errors = editor.saving ? { name: null, abbr: null } : errorsOf(draft, item?.id ?? "new");
    const auto = automaticAbbr(draft.name);
    return (
      <RowEditor
        isNew={!item}
        isDirty={editor.isDirty}
        canSave={editor.canSave}
        saving={editor.saving}
        onSave={editor.save}
        onDiscard={editor.discard}
        onClose={editor.close}
        onArchive={item ? () => archive(item) : undefined}
        archiving={isChecking}
      >
        <EditorField label="Name" error={errors.name} style={{ flex: "3 1 360px" }}>
          <input
            value={draft.name}
            onChange={(event) => editor.edit({ name: event.target.value })}
            className="dg-input"
            maxLength={80}
            placeholder={placeholder}
            aria-invalid={errors.name ? true : undefined}
          />
        </EditorField>
        <EditorField
          label="Abbreviation"
          error={errors.abbr}
          hint={
            auto && !draft.abbr.trim()
              ? `Leave empty to use ${auto}.`
              : "Used where space is tight."
          }
          style={{ flex: "1 1 120px" }}
        >
          <input
            value={draft.abbr}
            onChange={(event) => editor.edit({ abbr: event.target.value })}
            className="dg-input"
            maxLength={20}
            placeholder={auto}
            aria-invalid={errors.abbr ? true : undefined}
          />
        </EditorField>
        {showCerts ? (
          <CertificationsNeeded
            heading={certsHeading}
            roleNoun={noun}
            certificationNoun={certificationNoun}
            certifications={activeCerts}
            value={draft.requiredCertificationIds}
            onChange={(requiredCertificationIds) => editor.edit({ requiredCertificationIds })}
          />
        ) : null}
        {showScheduleRoleToggle ? (
          <div className="dg-editor-row dg-editor-card dg-editor-card--switch">
            <div>
              <span className="dg-editor-field-label">Can limit jobs</span>
              <p className="dg-editor-field-hint">
                {draft.isScheduleRole
                  ? `You can choose this ${noun} under Who can work it in Jobs.`
                  : `This ${noun} isn't offered under Who can work it in Jobs.`}
              </p>
            </div>
            <Switch
              checked={draft.isScheduleRole}
              onChange={(isScheduleRole) => editor.edit({ isScheduleRole })}
              ariaLabel="Can limit jobs"
            />
          </div>
        ) : null}
      </RowEditor>
    );
  };

  const addText = `Add ${addLabel ?? noun}`;
  if (items.length === 0 && editor.openId === null) {
    return (
      <EmptyState
        size="compact"
        title={`No ${pluralLabelNoun(label)} yet`}
        action={
          canEdit ? (
            <Button
              onClick={() => editor.openEditor("new")}
              className="dg-btn dg-btn-secondary dg-btn-sm"
            >
              {addText}
            </Button>
          ) : undefined
        }
      />
    );
  }

  return (
    <div ref={editor.listRef}>
      <EditableList>
        <EditableListHeadings hasHandle={canEdit}>
          <span className="dg-edit-list-name">Name</span>
          <span className="dg-edit-list-abbr">Abbreviation</span>
          {showCerts ? <span className="dg-edit-list-needs">{certsHeading}</span> : null}
          {showScheduleRoleToggle ? (
            <span className="dg-edit-list-limits">Can limit jobs</span>
          ) : null}
        </EditableListHeadings>
        {editor.shownRows.map((item, index) => {
          const motion = reorder.getItemMotion(item);
          const isOpen = editor.openId === item.id;
          return (
            <div
              key={item.id}
              data-row-id={item.id}
              ref={(node) => reorder.setItemNode(item, node)}
              className="dg-settings-reorder-item"
              data-dragging={motion.isDragging ? "true" : undefined}
              data-drag-phase={motion.dragPhase ?? undefined}
              data-moving={motion.isMoving ? "true" : undefined}
              style={{ "--dg-settings-reorder-offset": `${motion.offsetY}px` } as CSSProperties}
            >
              {isOpen ? (
                renderEditor(item)
              ) : (
                <EditableRow
                  name={item.name}
                  onEdit={canEdit ? () => editor.openEditor(item.id) : undefined}
                  handle={
                    !canEdit ? null : canReorder ? (
                      <ReorderHandle name={item.name} handleProps={reorder.getHandleProps(index)} />
                    ) : (
                      <span className="dg-edit-list-handle-space" />
                    )
                  }
                >
                  <span className="dg-edit-list-name">
                    {item.name}
                    <span className="dg-edit-list-narrow">Abbreviation: {abbrOf(item)}</span>
                    {showCerts ? (
                      <span className="dg-edit-list-narrow">
                        {certsHeading}: {needed(item)}
                      </span>
                    ) : null}
                    {showScheduleRoleToggle ? (
                      <span className="dg-edit-list-narrow">Can limit jobs: {limits(item)}</span>
                    ) : null}
                  </span>
                  <span className="dg-edit-list-abbr dg-edit-list-wide">{abbrOf(item)}</span>
                  {showCerts ? (
                    <span
                      className="dg-edit-list-needs dg-edit-list-wide"
                      data-none={item.requiredCertificationIds?.length ? undefined : ""}
                    >
                      {needed(item)}
                    </span>
                  ) : null}
                  {showScheduleRoleToggle ? (
                    <span className="dg-edit-list-limits dg-edit-list-wide">{limits(item)}</span>
                  ) : null}
                </EditableRow>
              )}
            </div>
          );
        })}
        {editor.openId === "new" ? <div data-row-id="new">{renderEditor()}</div> : null}
        {canEdit ? (
          <AddRowButton onClick={() => editor.openEditor("new")}>{addText}</AddRowButton>
        ) : null}
      </EditableList>
      {editor.unsavedChangesDialog}
      {archiveDialog}
    </div>
  );
}

function CertificationsNeeded({
  heading,
  roleNoun,
  certificationNoun,
  certifications,
  value,
  onChange,
}: {
  heading: string;
  roleNoun: string;
  certificationNoun: string;
  certifications: NamedItem[];
  value: number[];
  onChange: (ids: number[]) => void;
}) {
  return (
    <div className="dg-editor-row dg-editor-card">
      <div className="dg-editor-card-heading">
        <span className="dg-editor-field-label">
          {heading}{" "}
          <span className="dg-editor-card-count">
            {certifications.filter(({ id }) => value.includes(id)).length} of{" "}
            {certifications.length}
          </span>
        </span>
        <Button
          type="button"
          onClick={() => onChange(value.length ? [] : certifications.map(({ id }) => id))}
          className="dg-btn dg-btn-ghost dg-btn-sm"
        >
          {value.length ? "Clear all" : "Select all"}
        </Button>
      </div>
      <p className="dg-editor-field-hint">
        {value.length === 0
          ? `Check nothing to let anyone have this ${roleNoun}.`
          : value.length === 1
            ? `Staff need this ${certificationNoun} to have this ${roleNoun}.`
            : `Staff need any one of those checked to have this ${roleNoun}.`}
      </p>
      <div role="group" aria-label={heading} className="dg-editor-checks">
        {certifications.map((certification) => (
          <label key={certification.id} className="dg-editor-check">
            <input
              type="checkbox"
              className="dg-checkbox"
              checked={value.includes(certification.id)}
              onChange={() =>
                onChange(
                  value.includes(certification.id)
                    ? value.filter((id) => id !== certification.id)
                    : [...value, certification.id],
                )
              }
            />
            {certification.name}
          </label>
        ))}
      </div>
    </div>
  );
}
