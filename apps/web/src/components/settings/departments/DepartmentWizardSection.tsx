"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from "react";
import { capitalizeFirst, singularLabel } from "@dubgrid/domain";
import { toast } from "sonner";
import { Button } from "@/components/Button";
import { useNavigationGuard } from "@/components/NavigationGuardProvider";
import { useRegisterWizardEditor } from "@/components/onboarding/WizardModeContext";
import {
  checkDepartmentDependencies,
  checkFocusAreaDependencies,
} from "@/features/settings/client";
import { useSmoothReorder } from "@/hooks/useSmoothReorder";
import { formatClientErrorMessage } from "@/lib/client-facing";
import * as Sentry from "@/lib/sentry";
import { AddRowButton, ReorderHandle } from "../EditableList";
import { SectionCard } from "../shared";
import { useArchiveRow } from "../useArchiveRow";
import { DepartmentAreas } from "./DepartmentAreas";
import type { DepartmentSectionProps } from "./DepartmentSection";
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
  areaFailureMessage,
  departmentAbbr,
  saveDepartmentSection,
  type SaveSectionResult,
} from "./save-section";

interface WizardRow extends DepartmentDraft {
  /** Below 0 for one not saved yet. */
  id: number;
}

const IN_USE = "It stays on past schedules but can't be picked for anything new.";

/**
 * A section as the onboarding wizard shows it: every department open at once,
 * and nothing saved until Continue saves the whole step.
 */
export function DepartmentWizardSection({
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
  const labels = {
    departmentLabel: capitalizeFirst(noun),
    areaLabel: capitalizeFirst(areaNoun),
  };

  const savedDepartments = useMemo(
    () =>
      departments
        .filter((department) => department.type === type && !department.archivedAt)
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [departments, type],
  );
  const savedRows = useMemo<WizardRow[]>(
    () =>
      savedDepartments.map((department) => ({
        id: department.id,
        ...toDepartmentDraft(department, focusAreas),
      })),
    [focusAreas, savedDepartments],
  );

  const [rows, setRows] = useState(savedRows);
  const [hardDeleteIds, setHardDeleteIds] = useState<ReadonlySet<number>>(new Set());
  const nextId = useRef(-1);
  const nameInputs = useRef(new Map<number, HTMLInputElement>());

  // What a save put in place replaces the draft, so a retry after a later
  // section failed doesn't add the same rows again under their old ids.
  // Compared by content: the other section's save leaves this draft alone.
  const savedKey = JSON.stringify(savedRows);
  const [syncedKey, setSyncedKey] = useState(savedKey);
  if (syncedKey !== savedKey) {
    setSyncedKey(savedKey);
    setRows(savedRows);
    setHardDeleteIds(new Set());
  }

  const named = rows.filter((row) => row.name.trim());
  const isDirty =
    named.length !== savedRows.length ||
    named.some(
      (row, index) =>
        row.id !== savedRows[index].id || !isSameDepartmentDraft(row, savedRows[index]),
    );

  const keptRows = named.map((row) => ({ ...row, areas: keptAreas(row) }));
  const errorsById = new Map(
    rows.map((row) => [
      row.id,
      departmentDraftErrors({
        draft: row,
        id: row.id,
        siblings: named,
        // Names as the step would leave them, not as they are saved now.
        focusAreas: [
          ...focusAreas.filter(
            (area) => !savedDepartments.some(({ id }) => id === area.departmentId),
          ),
          ...keptRows.flatMap((other) =>
            other.areas.map((area) => ({ ...area, departmentId: other.id })),
          ),
        ],
        ...labels,
      }),
    ]),
  );
  const hasErrors = rows.some((row) => {
    if (!row.name.trim()) return false;
    return !errorsById.get(row.id)?.isValid;
  });

  const changeRow = (id: number, change: Partial<DepartmentDraft>) =>
    setRows((current) => current.map((row) => (row.id === id ? { ...row, ...change } : row)));
  const removeRow = (id: number) => setRows((current) => current.filter((row) => row.id !== id));

  const addRow = () => {
    const id = nextId.current--;
    setRows((current) => [
      ...current,
      {
        id,
        name: "",
        areas: isScheduled ? [{ id: nextId.current--, name: "" }] : [],
        hardDeleteAreaIds: [],
      },
    ]);
    requestAnimationFrame(() => nameInputs.current.get(id)?.focus());
  };

  const save = async () => {
    if (hasErrors) throw new Error("Validation errors prevent save.");
    const savedById = new Map(savedDepartments.map((department) => [department.id, department]));
    const areasById = new Map(focusAreas.map((area) => [area.id, area]));
    const archivedAreas = focusAreas.filter(
      (area) => area.archivedAt && keptRows.some(({ id }) => id === area.departmentId),
    );
    let result: SaveSectionResult;
    try {
      result = await saveDepartmentSection({
        orgId,
        type,
        departments,
        focusAreas,
        nextDepartments: keptRows.map((row, sortOrder) => {
          const existing = savedById.get(row.id);
          return {
            ...(existing ?? { id: row.id, orgId, type }),
            name: row.name,
            abbr: existing?.name === row.name ? existing.abbr : departmentAbbr(row.name),
            sortOrder,
          };
        }),
        nextFocusAreas: [
          ...archivedAreas,
          ...keptRows.flatMap((row) =>
            row.areas.map((area, sortOrder) => ({
              ...(areasById.get(area.id) ?? { orgId, departmentId: row.id }),
              id: area.id,
              name: area.name,
              sortOrder,
            })),
          ),
        ],
        hardDeleteDepartmentIds: hardDeleteIds,
        hardDeleteAreaIds: new Set(rows.flatMap((row) => row.hardDeleteAreaIds)),
        ...labels,
      });
    } catch (error) {
      Sentry.captureException(error);
      toast.error(formatClientErrorMessage(error, `Couldn't save ${title.toLowerCase()}.`));
      throw error;
    }
    if (result.focusAreas) onFocusAreasChange(result.focusAreas);
    onDepartmentsChange(result.departments);
    if (result.failedAreaWrites > 0) {
      toast.error(areaFailureMessage(title, focusAreaLabel.toLowerCase(), result));
      if (result.areaError) Sentry.captureException(result.areaError);
      throw result.areaError ?? new Error("Some schedule areas did not save.");
    }
    toast.success(`${title} saved`);
  };

  useNavigationGuard(`departments:${type}`, { isDirty: () => isDirty });
  useRegisterWizardEditor(
    `departments:${type}`,
    { isDirty: () => isDirty, hasErrors: () => hasErrors, save },
    canEdit,
  );

  const reorder = useSmoothReorder({
    items: rows,
    enabled: true,
    getId: useCallback((row: WizardRow) => row.id, []),
    onReorder: (from, to) =>
      setRows((current) => {
        const next = [...current];
        next.splice(to, 0, ...next.splice(from, 1));
        return next;
      }),
  });

  const departmentRemoval = useArchiveRow<WizardRow>({
    onCheck: ({ id }) => checkDepartmentDependencies(id, orgId),
    consequence: IN_USE,
    onRename: ({ id }) => nameInputs.current.get(id)?.select(),
    onRemove: async ({ id }, isPermanent) => {
      removeRow(id);
      if (isPermanent) setHardDeleteIds((current) => new Set([...current, id]));
    },
  });
  const areaRemoval = useArchiveRow<AreaDraft & { rowId: number }>({
    onCheck: ({ id }) => checkFocusAreaDependencies(id, orgId),
    consequence: IN_USE,
    onRemove: async ({ id, rowId }, isPermanent) => {
      const row = rows.find((candidate) => candidate.id === rowId);
      if (!row) return;
      changeRow(rowId, {
        areas: row.areas.filter((area) => area.id !== id),
        hardDeleteAreaIds: isPermanent ? [...row.hardDeleteAreaIds, id] : row.hardDeleteAreaIds,
      });
    },
  });

  const handleNameKeyDown = (
    event: KeyboardEvent<HTMLInputElement>,
    row: WizardRow,
    index: number,
  ) => {
    if (event.key === "Enter") {
      event.preventDefault();
      if (!row.name.trim()) return;
      const next = rows[index + 1];
      if (next) nameInputs.current.get(next.id)?.focus();
      else addRow();
    }
    if (event.key === "Backspace" && !row.name && row.id < 0) {
      event.preventDefault();
      removeRow(row.id);
      nameInputs.current.get(rows[index - 1]?.id)?.focus();
    }
  };

  return (
    <SectionCard noPadding>
      <div className="dg-card-header-bar" style={{ paddingInline: 16 }}>
        <div style={{ minWidth: 0 }}>
          <h3 className="dg-card-title">{title}</h3>
          <p className="dg-card-description">{description}</p>
        </div>
      </div>
      {rows.map((row, index) => {
        const motion = reorder.getItemMotion(row);
        const errors = errorsById.get(row.id);
        return (
          <div
            key={row.id}
            ref={(node) => reorder.setItemNode(row, node)}
            className="dg-settings-reorder-group dg-department-wizard-row"
            data-dragging={motion.isDragging ? "true" : undefined}
            data-drag-phase={motion.dragPhase ?? undefined}
            data-moving={motion.isMoving ? "true" : undefined}
            style={{ "--dg-settings-reorder-offset": `${motion.offsetY}px` } as CSSProperties}
          >
            <div className="dg-area-box-row">
              <ReorderHandle
                name={row.name || `new ${noun}`}
                handleProps={reorder.getHandleProps(index)}
              />
              <input
                ref={(node) => {
                  if (node) nameInputs.current.set(row.id, node);
                  else nameInputs.current.delete(row.id);
                }}
                className="dg-input"
                aria-label={`${capitalizeFirst(noun)} name`}
                aria-invalid={errors?.name ? true : undefined}
                placeholder={`${capitalizeFirst(noun)} name`}
                value={row.name}
                onChange={(event) => changeRow(row.id, renameDepartment(row, event.target.value))}
                onKeyDown={(event) => handleNameKeyDown(event, row, index)}
              />
              <Button
                type="button"
                aria-label={`${row.id < 0 ? "Remove" : "Archive"} ${row.name || `new ${noun}`}`}
                onClick={() => (row.id < 0 ? removeRow(row.id) : departmentRemoval.archive(row))}
                className={`dg-btn dg-btn-sm ${row.id < 0 ? "dg-btn-secondary" : "dg-btn-danger"}`}
              >
                {row.id < 0 ? "Remove" : "Archive"}
              </Button>
            </div>
            {errors?.name && row.name.trim() ? (
              <p role="alert" className="dg-area-box-error">
                {errors.name}
              </p>
            ) : null}
            {isScheduled ? (
              <div className="dg-department-wizard-areas">
                <DepartmentAreas
                  areas={row.areas}
                  errors={errors?.areas ?? {}}
                  title={focusAreaLabel}
                  noun={areaNoun}
                  departmentNoun={noun}
                  onChange={(areas) => changeRow(row.id, { areas })}
                  onAdd={() =>
                    changeRow(row.id, {
                      areas: [...row.areas, { id: nextId.current--, name: "" }],
                    })
                  }
                  onRemove={(area) =>
                    area.id < 0
                      ? changeRow(row.id, {
                          areas: row.areas.filter((other) => other.id !== area.id),
                        })
                      : areaRemoval.archive({ ...area, rowId: row.id })
                  }
                />
              </div>
            ) : null}
          </div>
        );
      })}
      {canEdit ? <AddRowButton onClick={addRow}>Add {noun}</AddRowButton> : null}
      {departmentRemoval.archiveDialog}
      {areaRemoval.archiveDialog}
    </SectionCard>
  );
}
