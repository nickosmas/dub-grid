"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { capitalizeFirst, singularLabel } from "@dubgrid/domain";
import { toast } from "sonner";
import type { Department, FocusArea } from "@/types";
import { Button } from "@/components/Button";
import { EmptyState } from "@/components/EmptyState";
import {
  checkDepartmentDependencies,
  checkFocusAreaDependencies,
} from "@/features/settings/client";
import { useSmoothReorder } from "@/hooks/useSmoothReorder";
import { formatClientErrorMessage } from "@/lib/client-facing";
import * as Sentry from "@/lib/sentry";
import { AddRowButton, EditableRow, EditorField, ReorderHandle, RowEditor } from "../EditableList";
import { SectionCard } from "../shared";
import { useArchiveRow } from "../useArchiveRow";
import { useRowEditor, type RowId } from "../useRowEditor";
import { DepartmentAreas } from "./DepartmentAreas";
import {
  departmentDraftErrors,
  isSameDepartmentDraft,
  keptAreas,
  renameDepartment,
  toDepartmentDraft,
  type AreaDraft,
  type DepartmentDraft,
} from "./department-drafts";
import {
  activeAreasOf,
  areaFailureMessage,
  departmentAbbr,
  saveDepartmentSection,
  type DepartmentType,
  type SaveSectionInput,
  type SaveSectionResult,
} from "./save-section";

export interface DepartmentSectionProps {
  title: string;
  description: string;
  type: DepartmentType;
  departments: Department[];
  focusAreas: FocusArea[];
  orgId: string;
  canEdit: boolean;
  /** The organization's labels, such as "Departments" and "Wings". */
  departmentLabel: string;
  focusAreaLabel: string;
  onDepartmentsChange: (departments: Department[]) => void;
  onFocusAreasChange: (focusAreas: FocusArea[]) => void;
}

const NEW_DEPARTMENT_ID = -1;
const FIRST_NEW_AREA_ID = -1;

const KEPT_ON_PAST_SCHEDULES = "It stays on past schedules but can't be picked for anything new.";

function sectionDepartments(departments: readonly Department[], type: DepartmentType) {
  return departments
    .filter((department) => department.type === type && !department.archivedAt)
    .sort((a, b) => a.sortOrder - b.sortOrder);
}

/** Every schedule area of a section's departments, archived ones included. */
function sectionAreas(departments: readonly Department[], focusAreas: readonly FocusArea[]) {
  const ids = new Set(departments.map(({ id }) => id));
  return focusAreas.filter((area) => area.departmentId != null && ids.has(area.departmentId));
}

/**
 * The departments on the schedule, or the administrative teams: a list whose
 * rows each open an editor of their own, and whose order saves as it changes.
 */
export function DepartmentSection({
  title,
  description,
  type,
  departments,
  focusAreas,
  orgId,
  canEdit,
  departmentLabel,
  focusAreaLabel,
  onDepartmentsChange,
  onFocusAreasChange,
}: DepartmentSectionProps) {
  const isScheduled = type === "scheduled";
  const noun = isScheduled ? singularLabel(departmentLabel).toLowerCase() : "team";
  const areaNoun = singularLabel(focusAreaLabel).toLowerCase();
  const areasNoun = focusAreaLabel.trim().toLowerCase();
  const labels = {
    departmentLabel: capitalizeFirst(noun),
    areaLabel: capitalizeFirst(areaNoun),
  };

  const saved = useRef({ departments, focusAreas });
  saved.current = { departments, focusAreas };
  const nextAreaId = useRef(FIRST_NEW_AREA_ID - 1);

  // Every save sends the whole section, so one waits for the one before it and
  // starts from what that left.
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const saveNext = (
    next: () => Omit<
      SaveSectionInput,
      "orgId" | "type" | "departments" | "focusAreas" | "departmentLabel" | "areaLabel"
    > | null,
  ): Promise<SaveSectionResult | null> => {
    const run = queue.current.then(async () => {
      const change = next();
      if (!change) return null;
      const result = await saveDepartmentSection({
        ...saved.current,
        ...change,
        ...labels,
        orgId,
        type,
      });
      if (result.areaError) Sentry.captureException(result.areaError);
      saved.current = {
        departments: result.departments,
        focusAreas: result.focusAreas ?? saved.current.focusAreas,
      };
      if (result.focusAreas) onFocusAreasChange(result.focusAreas);
      onDepartmentsChange(result.departments);
      return result;
    });
    queue.current = run.catch(() => undefined);
    return run;
  };

  const current = () => {
    const nextDepartments = sectionDepartments(saved.current.departments, type);
    return {
      nextDepartments,
      nextFocusAreas: sectionAreas(nextDepartments, saved.current.focusAreas),
    };
  };

  // ── Order ───────────────────────────────────────────────────────────────
  const [order, setOrder] = useState<number[] | null>(null);
  const latestOrder = useRef<number[] | null>(null);
  const rows = sectionDepartments(departments, type);
  if (order) rows.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));

  const saveOrder = async (ids: number[]) => {
    setOrder(ids);
    latestOrder.current = ids;
    const isLatest = () => latestOrder.current === ids;
    try {
      const result = await saveNext(() => {
        // A later move already holds this one.
        if (!isLatest()) return null;
        const { nextDepartments, nextFocusAreas } = current();
        const place = ({ id }: Department) => {
          const at = ids.indexOf(id);
          return at < 0 ? ids.length : at;
        };
        return {
          nextDepartments: [...nextDepartments].sort((a, b) => place(a) - place(b)),
          nextFocusAreas,
        };
      });
      if (!result) return;
      if (result.failedAreaWrites > 0) {
        toast.error(areaFailureMessage("Order", areasNoun, result));
      } else if (isLatest()) {
        toast.success("Order saved", { id: `departments-order-${type}` });
      }
    } catch (error) {
      Sentry.captureException(error);
      toast.error(formatClientErrorMessage(error, "Couldn't save the order."));
    } finally {
      if (isLatest()) setOrder(null);
    }
  };

  // ── One department ──────────────────────────────────────────────────────
  // A new department whose schedule areas failed: it exists now, so its editor
  // opens again over the saved row with what is left to save.
  const [unfinished, setUnfinished] = useState<{ id: number; draft: DepartmentDraft } | null>(null);

  const saveDraft = async (draft: DepartmentDraft, rowId: RowId) => {
    const id = rowId === "new" ? NEW_DEPARTMENT_ID : rowId;
    try {
      const result = await saveNext(() => {
        const { nextDepartments, nextFocusAreas } = current();
        const existing = nextDepartments.find((department) => department.id === id);
        const department: Department = {
          ...(existing ?? { id, orgId, type, abbr: "", sortOrder: nextDepartments.length }),
          name: draft.name,
          abbr:
            existing && existing.name === draft.name ? existing.abbr : departmentAbbr(draft.name),
        };
        const savedAreas = new Map(nextFocusAreas.map((area) => [area.id, area]));
        const otherAreas = nextFocusAreas.filter(
          (area) => area.departmentId !== id || !!area.archivedAt,
        );
        return {
          nextDepartments: existing
            ? nextDepartments.map((other) => (other.id === id ? department : other))
            : [...nextDepartments, department],
          nextFocusAreas: isScheduled
            ? [
                ...otherAreas,
                ...keptAreas(draft).map((area, sortOrder) => ({
                  ...(savedAreas.get(area.id) ?? { orgId, departmentId: id }),
                  id: area.id,
                  name: area.name,
                  sortOrder,
                })),
              ]
            : nextFocusAreas,
          hardDeleteAreaIds: new Set(draft.hardDeleteAreaIds),
        };
      });
      if (!result) return false;
      if (result.failedAreaWrites === 0) {
        toast.success(`${capitalizeFirst(noun)} saved`);
        return true;
      }
      toast.error(areaFailureMessage(draft.name.trim(), areasNoun, result));
      const left: DepartmentDraft = {
        ...draft,
        areas: keptAreas(draft).map((area) => {
          const item = result.savedAreas.get(area.id);
          return item ? { id: item.id, name: item.name } : area;
        }),
      };
      const realId = result.departmentIds.get(id);
      if (rowId !== "new" || realId == null) {
        editor.edit(left);
        return false;
      }
      setUnfinished({ id: realId, draft: left });
      return true;
    } catch (error) {
      Sentry.captureException(error);
      toast.error(formatClientErrorMessage(error, `Couldn't save that ${noun}.`));
      return false;
    }
  };

  const errorsOf = (draft: DepartmentDraft, id: RowId) =>
    departmentDraftErrors({
      draft,
      id: id === "new" ? null : id,
      siblings: rows,
      focusAreas,
      ...labels,
    });

  const editor = useRowEditor<Department, DepartmentDraft>({
    guardId: `departments:${type}`,
    rows,
    blank: {
      name: "",
      areas: isScheduled ? [{ id: FIRST_NEW_AREA_ID, name: "" }] : [],
      hardDeleteAreaIds: [],
    },
    toDraft: (department) => toDepartmentDraft(department, focusAreas),
    isSame: isSameDepartmentDraft,
    isValid: (draft, id) => errorsOf(draft, id).isValid,
    onSave: saveDraft,
  });
  const { draft, edit, openEditor, openId } = editor;

  useEffect(() => {
    if (!unfinished || openId !== null || !rows.some(({ id }) => id === unfinished.id)) return;
    openEditor(unfinished.id);
    edit(unfinished.draft);
    setUnfinished(null);
  }, [edit, openEditor, openId, rows, unfinished]);

  const reorder = useSmoothReorder({
    items: editor.shownRows,
    enabled: canEdit && !editor.saving,
    getId: useCallback((department: Department) => department.id, []),
    onReorder: (from, to) => {
      const ids = editor.shownRows.map(({ id }) => id);
      ids.splice(to, 0, ...ids.splice(from, 1));
      void saveOrder(ids);
    },
  });

  // ── Archiving ───────────────────────────────────────────────────────────
  const department = useArchiveRow<Department>({
    onCheck: ({ id }) => checkDepartmentDependencies(id, orgId),
    consequence: isScheduled
      ? KEPT_ON_PAST_SCHEDULES
      : "Its people keep their access, but nobody new can be added to it.",
    onRename: ({ id }) => editor.focusName(id),
    onRemove: async ({ id, name }, isPermanent) => {
      try {
        const result = await saveNext(() => {
          const { nextDepartments, nextFocusAreas } = current();
          return {
            nextDepartments: nextDepartments.filter((other) => other.id !== id),
            nextFocusAreas: nextFocusAreas.filter((area) => area.departmentId !== id),
            hardDeleteDepartmentIds: new Set(isPermanent ? [id] : []),
          };
        });
        if (!result) return;
        editor.closeRow(id);
        const outcome = `${name} ${isPermanent ? "deleted" : "archived"}`;
        if (result.failedAreaWrites > 0) {
          toast.error(`${outcome}, but not all its ${areasNoun} were. Try again.`);
        } else {
          toast.success(outcome);
        }
      } catch (error) {
        Sentry.captureException(error);
        toast.error(
          formatClientErrorMessage(
            error,
            `Couldn't ${isPermanent ? "delete" : "archive"} that ${noun}.`,
          ),
        );
      }
    },
  });

  const dropArea = (id: number) => edit({ areas: draft.areas.filter((area) => area.id !== id) });
  const area = useArchiveRow<AreaDraft>({
    onCheck: ({ id }) => checkFocusAreaDependencies(id, orgId),
    consequence: `${KEPT_ON_PAST_SCHEDULES} Nothing changes until you save.`,
    onRemove: async ({ id }, isPermanent) => {
      dropArea(id);
      if (isPermanent) edit({ hardDeleteAreaIds: [...draft.hardDeleteAreaIds, id] });
    },
  });

  const renderEditor = (row?: Department) => {
    const errors = errorsOf(draft, row?.id ?? "new");
    const nameError = editor.saving ? null : errors.name;
    return (
      <RowEditor
        isNew={!row}
        isDirty={editor.isDirty}
        canSave={editor.canSave}
        saving={editor.saving}
        onSave={editor.save}
        onDiscard={editor.discard}
        onClose={editor.close}
        onArchive={row ? () => department.archive(row) : undefined}
        archiving={department.isChecking}
        archiveLabel={isScheduled ? `Archive ${noun}` : "Archive"}
      >
        <EditorField
          label={`${capitalizeFirst(noun)} name`}
          error={nameError}
          style={{ flex: "1 1 100%" }}
        >
          <input
            className="dg-input"
            value={draft.name}
            aria-invalid={nameError ? true : undefined}
            onChange={(event) => edit(renameDepartment(draft, event.target.value))}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              event.preventDefault();
              void editor.save();
            }}
          />
        </EditorField>
        {isScheduled ? (
          <DepartmentAreas
            areas={draft.areas}
            errors={editor.saving ? {} : errors.areas}
            title={focusAreaLabel}
            noun={areaNoun}
            departmentNoun={noun}
            onChange={(areas) => edit({ areas })}
            onAdd={() => edit({ areas: [...draft.areas, { id: nextAreaId.current--, name: "" }] })}
            onRemove={(removed) => (removed.id < 0 ? dropArea(removed.id) : area.archive(removed))}
          />
        ) : null}
      </RowEditor>
    );
  };

  return (
    <SectionCard noPadding>
      <div className="dg-card-header-bar" style={{ paddingInline: 16 }}>
        <div style={{ minWidth: 0 }}>
          <h2 className="dg-card-title">{title}</h2>
          <p className="dg-card-description">{description}</p>
        </div>
      </div>
      <div ref={editor.listRef}>
        {rows.length === 0 && openId === null ? (
          <EmptyState
            size="compact"
            title={`No ${title.toLowerCase()} yet`}
            action={
              canEdit ? (
                <Button
                  type="button"
                  onClick={() => openEditor("new")}
                  className="dg-btn dg-btn-secondary dg-btn-sm"
                >
                  Add {noun}
                </Button>
              ) : undefined
            }
            style={{ margin: "12px 16px" }}
          />
        ) : null}
        {editor.shownRows.map((row, index) => {
          const motion = reorder.getItemMotion(row);
          const areas = isScheduled ? activeAreasOf(row.id, focusAreas) : [];
          return (
            <div
              key={row.id}
              data-row-id={row.id}
              ref={(node) => reorder.setItemNode(row, node)}
              className="dg-settings-reorder-group"
              data-dragging={motion.isDragging ? "true" : undefined}
              data-drag-phase={motion.dragPhase ?? undefined}
              data-moving={motion.isMoving ? "true" : undefined}
              style={{ "--dg-settings-reorder-offset": `${motion.offsetY}px` } as CSSProperties}
            >
              {openId === row.id ? (
                renderEditor(row)
              ) : (
                <EditableRow
                  name={row.name}
                  onEdit={canEdit ? () => openEditor(row.id) : undefined}
                  handle={
                    canEdit ? (
                      <ReorderHandle name={row.name} handleProps={reorder.getHandleProps(index)} />
                    ) : undefined
                  }
                >
                  <div className="dg-edit-list-name">
                    {row.name}
                    {areas.length > 1 ? (
                      <p className="dg-area-box-note">
                        {focusAreaLabel}: {areas.map(({ name }) => name).join(", ")}
                      </p>
                    ) : null}
                  </div>
                </EditableRow>
              )}
            </div>
          );
        })}
        {openId === "new" ? <div data-row-id="new">{renderEditor()}</div> : null}
        {canEdit ? <AddRowButton onClick={() => openEditor("new")}>Add {noun}</AddRowButton> : null}
      </div>
      {editor.unsavedChangesDialog}
      {department.archiveDialog}
      {area.archiveDialog}
    </SectionCard>
  );
}
