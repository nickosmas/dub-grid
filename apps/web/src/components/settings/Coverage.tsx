"use client";

import { useMemo, useState } from "react";
import { DEFAULT_ORGANIZATION_LABELS, pluralLabelNoun } from "@dubgrid/domain";
import { toast } from "sonner";
import type {
  AssignableShiftOption,
  CoverageRequirement,
  FocusArea,
  JobDefinition,
  NamedItem,
  ShiftCategory,
} from "@/types";
import { Button } from "@/components/Button";
import { EmptyState } from "@/components/EmptyState";
import { NumberField } from "@/components/ui/number-field";
import { UnsavedChangesBar, UnsavedChangesScope } from "@/components/ui/UnsavedChangesBar";
import { saveCoverageRequirementsBatch } from "@/features/settings/client";
import { changeFailedMessage } from "@/lib/organization-view-cookie";
import * as Sentry from "@/lib/sentry";
import { DaysAndMaxDialog } from "./coverage/DaysAndMaxDialog";
import {
  buildCoverageOptions,
  buildCoverageTable,
  buildDraft,
  draftRequirements,
  isCoverageTargetOption,
  isSameAllWeek,
  requirementKey,
  requirementMatchesOption,
  serializeDraft,
  summarizeDays,
  withConsistentMaximum,
  type CoverageDraft,
  type CoverageTable,
} from "./coverage/coverage-table";
import { SectionCard } from "./shared";

/** One job on one shift in one schedule area. */
interface CoverageCell {
  key: string;
  focusArea: FocusArea;
  jobId: number;
  shiftId: number | null;
  /** "Supervisor, Day Shift" */
  label: string;
  saved: CoverageDraft;
}

/** An unsaved change, and the saved requirement it was made over. */
interface CoverageEdit {
  draft: CoverageDraft;
  over: string;
}

function CoverageCellContent({
  cell,
  draft,
  canEdit,
  onChange,
  onOpenDays,
}: {
  cell: CoverageCell;
  draft: CoverageDraft;
  canEdit: boolean;
  onChange: (draft: CoverageDraft) => void;
  onOpenDays: () => void;
}) {
  const sameAllWeek = isSameAllWeek(draft);
  return (
    <>
      <div className="dg-coverage-cell">
        {sameAllWeek && canEdit ? (
          <NumberField
            aria-label={`Minimum staff, ${cell.label}`}
            className="dg-coverage-stepper"
            min={0}
            max={999}
            emptyValue={0}
            value={draft.values[0] ?? 0}
            onChange={(value) =>
              onChange(withConsistentMaximum({ ...draft, everyDay: true, values: [value] }))
            }
          />
        ) : (
          <div className="dg-coverage-days dg-tabular-nums">
            {(sameAllWeek ? [String(draft.values[0] ?? 0)] : summarizeDays(draft.values)).map(
              (line) => (
                <div key={line}>{line}</div>
              ),
            )}
          </div>
        )}
        {canEdit ? (
          <Button
            type="button"
            className="dg-coverage-link"
            aria-label={`Days and max, ${cell.label}`}
            onClick={onOpenDays}
          >
            Days and max
          </Button>
        ) : null}
      </div>
      {draft.maxStaff != null ? (
        <div className="dg-coverage-note dg-tabular-nums">Maximum {draft.maxStaff}</div>
      ) : null}
    </>
  );
}

function CoverageAreaCard({
  focusArea,
  table,
  cellFor,
  draftFor,
  canEdit,
  shiftsWithoutJobOff,
  onChange,
  onOpenDays,
}: {
  focusArea: FocusArea;
  table: CoverageTable;
  cellFor: (option: AssignableShiftOption) => CoverageCell;
  draftFor: (cell: CoverageCell) => CoverageDraft;
  canEdit: boolean;
  shiftsWithoutJobOff: boolean;
  onChange: (cell: CoverageCell, draft: CoverageDraft) => void;
  onOpenDays: (cell: CoverageCell) => void;
}) {
  return (
    <SectionCard noPadding>
      <div className="dg-card-header-bar">
        <h2 className="dg-card-title">{focusArea.name}</h2>
      </div>
      {table.rows.length === 0 ? (
        <EmptyState
          size="compact"
          title="No coverage targets yet"
          description={`Create shifts or scheduled jobs for ${focusArea.name} before adding coverage.`}
          style={{ margin: "12px 16px" }}
        />
      ) : (
        <div className="dg-coverage-scroll">
          <table className="dg-coverage-table">
            <thead>
              <tr>
                <th scope="col">Job</th>
                {table.shifts.map((shift) => (
                  <th key={shift.id} scope="col">
                    {shift.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {table.rows.map((row) => (
                <tr key={row.jobId}>
                  <th scope="row">
                    <span className="dg-type-content-group-heading">{row.name}</span>
                    {shiftsWithoutJobOff && row.isShiftOnly ? (
                      <span className="dg-coverage-note">
                        Auto-build won&apos;t fill this while shifts need a job. It still counts
                        toward coverage.
                      </span>
                    ) : null}
                  </th>
                  {table.shifts.map((shift) => {
                    const option = row.options.get(shift.id);
                    if (!option) return <td key={shift.id} />;
                    const cell = cellFor(option);
                    return (
                      <td key={shift.id}>
                        <CoverageCellContent
                          cell={cell}
                          draft={draftFor(cell)}
                          canEdit={canEdit}
                          onChange={(draft) => onChange(cell, draft)}
                          onOpenDays={() => onOpenDays(cell)}
                        />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </SectionCard>
  );
}

export default function CoverageRequirementsSettings({
  orgId,
  focusAreas,
  shiftCategories,
  jobs,
  orgRoles = [],
  certifications = [],
  coverageRequirements,
  onCoverageRequirementsChange,
  canEdit,
  defaultShiftEnabled = true,
  focusAreaLabel = DEFAULT_ORGANIZATION_LABELS.focusArea,
}: {
  orgId: string;
  focusAreas: FocusArea[];
  shiftCategories: ShiftCategory[];
  jobs: JobDefinition[];
  orgRoles?: NamedItem[];
  certifications?: NamedItem[];
  coverageRequirements: CoverageRequirement[];
  onCoverageRequirementsChange: (reqs: CoverageRequirement[]) => void;
  canEdit: boolean;
  defaultShiftEnabled?: boolean;
  focusAreaLabel?: string;
}) {
  const focusAreasTerm = pluralLabelNoun(focusAreaLabel);
  const assignableOptions = useMemo(
    () =>
      buildCoverageOptions({
        shiftCategories,
        jobs,
        focusAreas,
        orgRoles,
        certifications,
        shiftDisplayMode: "name",
      }),
    [certifications, focusAreas, jobs, orgRoles, shiftCategories],
  );
  // With shifts without a job turned off, one keeps its row only while it has
  // a requirement, which still counts and can be set to 0.
  const coverageOptions = useMemo(
    () =>
      assignableOptions.filter(
        (option) =>
          isCoverageTargetOption(option) &&
          (defaultShiftEnabled ||
            !option.isShiftOnly ||
            coverageRequirements.some(
              (requirement) =>
                requirement.focusAreaId === option.focusAreaId &&
                requirementMatchesOption(requirement, option),
            )),
      ),
    [assignableOptions, coverageRequirements, defaultShiftEnabled],
  );

  const areas = useMemo(
    () =>
      focusAreas
        .filter((focusArea) => !focusArea.archivedAt)
        .map((focusArea) => ({
          focusArea,
          table: buildCoverageTable(
            coverageOptions.filter((option) => option.focusAreaId === focusArea.id),
          ),
        })),
    [coverageOptions, focusAreas],
  );

  const cells = useMemo(() => {
    const byKey = new Map<string, CoverageCell>();
    for (const { focusArea, table } of areas) {
      for (const row of table.rows) {
        for (const option of row.options.values()) {
          const key = requirementKey(focusArea.id, option);
          byKey.set(key, {
            key,
            focusArea,
            jobId: option.jobId,
            shiftId: option.shiftId ?? null,
            label: `${row.name}, ${option.shiftName ?? option.groupLabel}`,
            saved: buildDraft(coverageRequirements, focusArea.id, option),
          });
        }
      }
    }
    return byKey;
  }, [areas, coverageRequirements]);

  const [edits, setEdits] = useState<Record<string, CoverageEdit>>({});
  const [saving, setSaving] = useState(false);
  const [openCell, setOpenCell] = useState<CoverageCell | null>(null);

  // A requirement someone else changed in the meantime drops the edit made
  // over the old one; every other edit stays.
  const draftFor = (cell: CoverageCell): CoverageDraft => {
    const edit = edits[cell.key];
    return edit && edit.over === serializeDraft(cell.saved) ? edit.draft : cell.saved;
  };
  const changed = [...cells.values()].filter(
    (cell) => serializeDraft(draftFor(cell)) !== serializeDraft(cell.saved),
  );

  const handleChange = (cell: CoverageCell, draft: CoverageDraft) =>
    setEdits((previous) => ({
      ...previous,
      [cell.key]: { draft, over: serializeDraft(cell.saved) },
    }));

  const handleSave = async (): Promise<boolean> => {
    const sent = changed.map((cell) => ({ cell, draft: draftFor(cell) }));
    if (sent.length === 0) return true;
    setSaving(true);
    try {
      const { items, results } = await saveCoverageRequirementsBatch(
        orgId,
        sent.map(({ cell, draft }) => ({
          focusAreaId: cell.focusArea.id,
          jobId: cell.jobId,
          preferredShiftId: cell.shiftId,
          requirements: draftRequirements(draft),
        })),
      );
      const failed = sent.filter((_, index) => !results[index]?.ok);
      setEdits((previous) => {
        const next = { ...previous };
        sent.forEach(({ cell, draft }, index) => {
          const edit = next[cell.key];
          // What was typed while the save ran is still unsaved.
          if (results[index]?.ok && edit?.draft === draft) {
            delete next[cell.key];
            return;
          }
          if (!edit) return;
          const saved = buildDraft(items, cell.focusArea.id, cell);
          next[cell.key] = { ...edit, over: serializeDraft(saved) };
        });
        return next;
      });
      onCoverageRequirementsChange(items);
      if (failed.length > 0) {
        toast.error(
          changeFailedMessage(
            `Couldn't save ${failed.length} of ${sent.length} coverage requirements. Try again.`,
          ),
        );
        return false;
      }
      toast.success(sent.length > 1 ? "Coverage requirements saved" : "Coverage requirement saved");
      return true;
    } catch (error) {
      Sentry.captureException(error);
      toast.error(changeFailedMessage("Couldn't save the coverage requirements. Try again."));
      return false;
    } finally {
      setSaving(false);
    }
  };

  if (areas.length === 0 || coverageOptions.length === 0) {
    return (
      <EmptyState
        size="compact"
        title={areas.length === 0 ? `No ${focusAreasTerm} yet` : "No coverage targets yet"}
        description={
          areas.length === 0
            ? `Create ${focusAreasTerm} first, then set coverage for each.`
            : "Create shifts or scheduled jobs first, then set how many people each needs."
        }
      />
    );
  }

  return (
    <UnsavedChangesScope>
      {areas.map(({ focusArea, table }) => (
        <CoverageAreaCard
          key={focusArea.id}
          focusArea={focusArea}
          table={table}
          cellFor={(option) => cells.get(requirementKey(focusArea.id, option))!}
          draftFor={draftFor}
          canEdit={canEdit}
          shiftsWithoutJobOff={!defaultShiftEnabled}
          onChange={handleChange}
          onOpenDays={setOpenCell}
        />
      ))}
      {canEdit ? (
        <UnsavedChangesBar
          dirty={changed.length > 0}
          saving={saving}
          onDiscard={() => setEdits({})}
          onSave={() => void handleSave()}
          leaveSave={handleSave}
        />
      ) : null}
      {openCell ? (
        <DaysAndMaxDialog
          title={openCell.label}
          areaName={openCell.focusArea.name}
          draft={draftFor(cells.get(openCell.key) ?? openCell)}
          onDone={(draft) => {
            handleChange(cells.get(openCell.key) ?? openCell, draft);
            setOpenCell(null);
          }}
          onClose={() => setOpenCell(null)}
        />
      ) : null}
    </UnsavedChangesScope>
  );
}
