"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DEFAULT_ORGANIZATION_LABELS, pluralLabelNoun, singularLabelNoun } from "@dubgrid/domain";
import { withArticle } from "@/lib/organization-words";
import type {
  Department,
  FocusArea,
  JobDefinition,
  NamedItem,
  Organization,
  ShiftCategory,
} from "@/types";
import { EmptyState } from "@/components/EmptyState";
import { Banner } from "@/components/ui/Banner";
import { useUnsavedChangesPrompt } from "@/components/ui/use-unsaved-changes-prompt";
import { compareJobsByQualificationSeniority } from "@/lib/assignable-shifts";
import { isDefaultShiftSystemJob, isRegularStaffSystemJob } from "@/lib/system-jobs";
import { AddRowButton } from "./EditableList";
import { DefaultShiftCard, DefaultShiftToggle } from "./jobs/DefaultShift";
import { JobCard } from "./jobs/JobCard";
import { JobRow, type OpenJobRow } from "./jobs/JobRow";
import {
  getJobSection,
  newGeneralJob,
  newScheduledJob,
  sortByOrder,
  unsavedDefaultShiftJob,
  type JobRecord,
  type JobSection,
} from "./jobs/job-form";

export { DefaultShiftCard, DefaultShiftToggle };

const SECTION_TEXT = {
  scheduled: {
    title: "Scheduled Jobs",
    description: "Work done on a shift, like Charge Nurse.",
    empty: "No scheduled jobs yet",
    add: "Add scheduled job",
  },
  shiftless: {
    title: "General Jobs",
    description: "Work outside a shift, like Office.",
    empty: "No general jobs yet",
    add: "Add general job",
  },
} as const;

export default function JobsSettings({
  jobs,
  orgId,
  orgRoles,
  certifications,
  departments = [],
  focusAreas = [],
  shiftCategories = [],
  roleLabel,
  certificationLabel,
  onChange,
  canManageScheduleDefinitions,
  organization,
  onOrganizationSave,
}: {
  jobs: JobDefinition[];
  orgId: string;
  orgRoles: NamedItem[];
  certifications: NamedItem[];
  departments?: Department[];
  focusAreas?: FocusArea[];
  shiftCategories?: ShiftCategory[];
  roleLabel: string;
  certificationLabel: string;
  onChange: (jobs: JobDefinition[]) => void;
  canManageScheduleDefinitions: boolean;
  organization?: Organization;
  onOrganizationSave?: (o: Organization) => void;
}) {
  const [local, setLocal] = useState<JobRecord[]>(jobs);
  const nextTmpId = useRef(-1);
  const defaultShiftEnabled = organization?.defaultShiftEnabled ?? true;
  const focusAreaLabel = organization?.focusAreaLabel || DEFAULT_ORGANIZATION_LABELS.focusArea;
  const departmentLabel = organization?.departmentLabel || DEFAULT_ORGANIZATION_LABELS.department;

  useEffect(() => {
    setLocal((previous) => {
      const unsaved = previous.filter((job) => job.isNew);
      return [...jobs, ...unsaved];
    });
  }, [jobs]);

  const scheduleRoles = useMemo(
    () => orgRoles.filter((role) => role.isScheduleRole !== false),
    [orgRoles],
  );
  const activeShiftCategories = useMemo(
    () => sortByOrder(shiftCategories.filter((shift) => !shift.archivedAt)),
    [shiftCategories],
  );
  const activeScheduledDepartments = useMemo(
    () =>
      sortByOrder(
        departments.filter(
          (department) => !department.archivedAt && department.type === "scheduled",
        ),
      ),
    [departments],
  );
  const visibleRows = useMemo(
    () => local.filter((job) => !isRegularStaffSystemJob(job) && !isDefaultShiftSystemJob(job)),
    [local],
  );
  const defaultShiftRows = useMemo(() => {
    const existing = local.find((job) => isDefaultShiftSystemJob(job));
    if (existing) return [existing];

    const defaultDepartmentId =
      activeScheduledDepartments.find((department) =>
        focusAreas.some(
          (focusArea) =>
            focusArea.departmentId === department.id &&
            activeShiftCategories.some((shift) => shift.focusAreaId === focusArea.id),
        ),
      )?.id ?? null;
    const focusAreaIds =
      defaultDepartmentId == null
        ? []
        : focusAreas
            .filter((focusArea) => focusArea.departmentId === defaultDepartmentId)
            .map((focusArea) => focusArea.id);

    return [
      unsavedDefaultShiftJob(orgId, {
        departmentIds: defaultDepartmentId != null ? [defaultDepartmentId] : [],
        focusAreaIds,
        applicableShiftIds: activeShiftCategories
          .filter((shift) => shift.focusAreaId != null && focusAreaIds.includes(shift.focusAreaId))
          .map((shift) => shift.id),
      }),
    ];
  }, [activeScheduledDepartments, activeShiftCategories, focusAreas, orgId]);
  const rowsInSection = useCallback(
    (section: JobSection) => {
      const rows = visibleRows.filter((job) => getJobSection(job) === section);
      const persisted = rows
        .filter((job) => !job.isNew)
        .sort((left, right) =>
          compareJobsByQualificationSeniority(left, right, orgRoles, certifications),
        );
      return [...persisted, ...rows.filter((job) => job.isNew)];
    },
    [certifications, orgRoles, visibleRows],
  );
  const canCreateScheduledJob =
    activeScheduledDepartments.length > 0 &&
    activeShiftCategories.some((shift) => shift.focusAreaId != null);

  const emitPersistedJobs = useCallback(
    (nextJobs: JobRecord[]) => {
      onChange(nextJobs.filter((job) => !job.isNew));
    },
    [onChange],
  );

  // One job is open at a time. Opening another leaves the first, which asks
  // about any edit in it.
  const [openRow, setOpenRow] = useState<OpenJobRow | null>(null);
  const afterLeaving = useRef<() => void>(() => {});
  const handleOpenRow = useCallback((id: number, row: OpenJobRow | null) => {
    setOpenRow((current) => (row || current?.id === id ? row : current));
  }, []);
  const { requestClose, unsavedChangesDialog } = useUnsavedChangesPrompt({
    hasUnsavedChanges: openRow?.isDirty ?? false,
    onDiscard: () => {
      openRow?.close();
      afterLeaving.current();
    },
    onSave: openRow?.save,
    onSaved: () => afterLeaving.current(),
  });
  const leaveOpenRow = (then: () => void) => {
    afterLeaving.current = then;
    if (!requestClose()) return;
    openRow?.close();
    then();
  };

  const addJob = (create: typeof newScheduledJob) =>
    leaveOpenRow(() =>
      setLocal((previous) => [...previous, create(nextTmpId.current--, orgId, previous.length)]),
    );

  const handleSaved = useCallback(
    (saved: JobDefinition, previousId: number) => {
      const replaced = local.some((job) => job.id === previousId);
      const updated = replaced
        ? local.map((job) => (job.id === previousId ? saved : job))
        : [...local, saved];
      setLocal(updated);
      emitPersistedJobs(updated);
    },
    [emitPersistedJobs, local],
  );

  const handleDeleted = useCallback(
    (id: number) => {
      const updated = local.filter((job) => job.id !== id);
      setLocal(updated);
      emitPersistedJobs(updated);
    },
    [emitPersistedJobs, local],
  );

  const renderRows = (rows: JobRecord[], section: JobSection) =>
    rows.map((job) => (
      <JobRow
        key={job.id}
        job={job}
        section={section}
        orgId={orgId}
        orgRoles={orgRoles}
        certifications={certifications}
        departments={departments}
        focusAreas={focusAreas}
        shiftCategories={activeShiftCategories}
        roleLabel={roleLabel}
        certificationLabel={certificationLabel}
        departmentLabel={departmentLabel}
        focusAreaLabel={focusAreaLabel}
        onSaved={handleSaved}
        onDeleted={handleDeleted}
        canManageScheduleDefinitions={canManageScheduleDefinitions}
        allJobs={visibleRows}
        shiftDisplayMode={organization?.shiftDisplayMode ?? "code"}
        onOpenRow={handleOpenRow}
        leaveOpenRow={leaveOpenRow}
      />
    ));

  const renderSection = (
    section: "scheduled" | "shiftless",
    { canAdd, onAdd, note }: { canAdd: boolean; onAdd: () => void; note?: string },
  ) => {
    const text = SECTION_TEXT[section];
    const rows = rowsInSection(section);
    return (
      <JobCard title={text.title} description={text.description}>
        {rows.length > 0 ? (
          renderRows(rows, section)
        ) : (
          <EmptyState size="compact" title={text.empty} style={{ margin: "12px 16px 0" }} />
        )}
        {canAdd ? <AddRowButton onClick={onAdd}>{text.add}</AddRowButton> : null}
        {note ? <p className="dg-job-card-note">{note}</p> : null}
      </JobCard>
    );
  };

  return (
    <div className="dg-job-cards">
      {scheduleRoles.length === 0 ? (
        <Banner tone="warning">
          {`Choose which ${pluralLabelNoun(roleLabel)} can limit jobs in Settings > ${roleLabel}.`}
        </Banner>
      ) : null}

      <DefaultShiftCard
        toggle={
          organization && onOrganizationSave ? (
            <DefaultShiftToggle
              organization={organization}
              onOrganizationSave={onOrganizationSave}
              disabled={!canManageScheduleDefinitions}
            />
          ) : null
        }
      >
        {defaultShiftEnabled ? renderRows(defaultShiftRows, "defaultShift") : null}
      </DefaultShiftCard>

      {renderSection("scheduled", {
        canAdd: canManageScheduleDefinitions && canCreateScheduledJob,
        onAdd: () => addJob(newScheduledJob),
        note: canCreateScheduledJob
          ? undefined
          : `Create at least one ${singularLabelNoun(departmentLabel)} with ${withArticle(singularLabelNoun(focusAreaLabel))} and shift before adding scheduled jobs.`,
      })}
      {renderSection("shiftless", {
        canAdd: canManageScheduleDefinitions,
        onAdd: () => addJob(newGeneralJob),
      })}
      {unsavedChangesDialog}
    </div>
  );
}
