"use client";

import type { CSSProperties, ReactNode } from "react";
import { GripVertical } from "lucide-react";
import { Button } from "@/components/Button";
import { ButtonLoading } from "@/components/ButtonSpinner";
import { EditorActionRow } from "@/components/ui/editor-action-row";
import { EDITOR_ACTION_LABELS, getEditorDismissLabel } from "@/components/ui/editor-action-labels";
import { Hint } from "@/components/ui/hint";
import { hint } from "@/components/ui/hint.types";
import type { ReorderHandleProps } from "@/hooks/useSmoothReorder";
import { cn } from "@/lib/utils";

/** A settings list: a card whose rows each open their own editor in place. */
export function EditableList({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("dg-edit-list", className)}>{children}</div>;
}

/** The column names over the rows. Each child is one column, sized like the cells under it. */
export function EditableListHeadings({
  children,
  hasHandle = false,
}: {
  children: ReactNode;
  hasHandle?: boolean;
}) {
  return (
    <div className="dg-edit-list-headings">
      {hasHandle ? <span className="dg-edit-list-handle-space" /> : null}
      {children}
      <span className="dg-edit-list-action-space" />
    </div>
  );
}

export function ReorderHandle({
  name,
  handleProps,
}: {
  name: string;
  handleProps: ReorderHandleProps;
}) {
  return (
    <Hint content={hint("Drag or use arrow keys to reorder")}>
      <button
        type="button"
        {...handleProps}
        aria-label={`Reorder ${name}. Use Arrow Up or Arrow Down to move.`}
        className="dg-settings-reorder-handle"
      >
        <GripVertical size={16} aria-hidden="true" />
      </button>
    </Hint>
  );
}

/** One closed row: its cells, then Edit when the viewer may change it. */
export function EditableRow({
  name,
  onEdit,
  editLabel = "Edit",
  handle,
  children,
  style,
}: {
  /** Names the row for its Edit button's accessible label. */
  name: string;
  onEdit?: () => void;
  /** What opening the row does, such as "View" when nothing in it can be changed. */
  editLabel?: string;
  handle?: ReactNode;
  children: ReactNode;
  style?: CSSProperties;
}) {
  return (
    <div className="dg-edit-list-row" style={style}>
      {handle}
      {children}
      {onEdit ? (
        <Button
          type="button"
          onClick={onEdit}
          aria-label={`${editLabel} ${name}`}
          className="dg-btn dg-btn-secondary dg-btn-sm"
        >
          {editLabel}
        </Button>
      ) : null}
    </div>
  );
}

/**
 * The editor a row opens into: its fields, then Archive at the left and the
 * dismiss button and Save at the right.
 */
export function RowEditor({
  children,
  isNew = false,
  isDirty,
  canSave,
  saving = false,
  onSave,
  onDiscard,
  onClose,
  onArchive,
  archiving = false,
  archiveLabel = "Archive",
}: {
  children: ReactNode;
  isNew?: boolean;
  isDirty: boolean;
  canSave: boolean;
  saving?: boolean;
  onSave: () => unknown;
  /** Puts the fields back to what is saved and keeps the editor open. */
  onDiscard: () => void;
  /** Closes the editor, dropping a row that was never saved. */
  onClose: () => void;
  onArchive?: () => unknown;
  archiving?: boolean;
  archiveLabel?: string;
}) {
  return (
    <div className="dg-row-editor-slot">
      <div className="dg-row-editor">
        <div className="dg-row-editor-fields">{children}</div>
        <EditorActionRow
          className="dg-footer-bar dg-row-editor-footer"
          floating
          destructiveAction={
            onArchive && !isNew ? (
              <Button
                type="button"
                onClick={onArchive}
                loading={archiving}
                disabled={saving}
                className="dg-btn dg-btn-danger dg-btn-sm"
              >
                {archiveLabel}
              </Button>
            ) : undefined
          }
          secondaryAction={
            <Button
              type="button"
              onClick={isDirty && !isNew ? onDiscard : onClose}
              disabled={saving || archiving}
              className="dg-btn dg-btn-secondary dg-btn-sm"
            >
              {getEditorDismissLabel({ hasUnsavedChanges: isDirty, isCreating: isNew })}
            </Button>
          }
          primaryAction={
            <Button
              type="button"
              onClick={onSave}
              disabled={saving || archiving || !canSave}
              className="dg-btn dg-btn-primary dg-btn-sm"
            >
              <ButtonLoading loading={saving}>{EDITOR_ACTION_LABELS.save}</ButtonLoading>
            </Button>
          }
        />
      </div>
    </div>
  );
}

/** A field in a row editor. The label wraps the control, so the two are always linked. */
export function EditorField({
  label,
  hint: hintText,
  error,
  children,
  style,
}: {
  label: ReactNode;
  hint?: ReactNode;
  error?: string | null;
  children: ReactNode;
  style?: CSSProperties;
}) {
  return (
    <div className="dg-editor-field" style={style}>
      <label className="dg-editor-field-control">
        <span className="dg-editor-field-label">{label}</span>
        {children}
      </label>
      {error ? (
        <p role="alert" className="dg-editor-field-error">
          {error}
        </p>
      ) : hintText ? (
        <p className="dg-editor-field-hint">{hintText}</p>
      ) : null}
    </div>
  );
}

export function AddRowButton({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <div className="dg-edit-list-add">
      <Button type="button" onClick={onClick} className="dg-btn dg-btn-secondary dg-btn-sm">
        {children}
      </Button>
    </div>
  );
}
