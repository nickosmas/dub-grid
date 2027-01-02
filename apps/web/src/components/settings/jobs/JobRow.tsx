"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  orderFocusAreasByDepartment,
  sharedShiftFocusArea,
  singularLabelNoun,
} from "@dubgrid/domain";
import type {
  Department,
  FocusArea,
  JobDefinition,
  NamedItem,
  ShiftCategory,
  ShiftDisplayMode,
} from "@/types";
import {
  checkJobDependencies,
  deleteJobDefinition,
  upsertJobDefinition,
} from "@/features/settings/client";
import { useNavigationGuard } from "@/components/NavigationGuardProvider";
import { formatClientErrorMessage } from "@/lib/client-facing";
import {
  getCodeError,
  getLineTextError,
  normalizeCode,
  normalizeLineText,
} from "@/lib/form-validation";
import {
  getJobShiftColorOverride,
  normalizeShiftColorOverrides,
  normalizeShiftlessJobTiming,
  normalizeShiftTimeOverrides,
} from "@/lib/job-placement";
import * as Sentry from "@/lib/sentry";
import {
  DEFAULT_SHIFT_JOB_SYSTEM_KEY,
  isDefaultShiftSystemJob,
  isProtectedSystemJob,
  isRegularStaffSystemJob,
} from "@/lib/system-jobs";
import {
  describePlaces,
  describeWho,
  hasGeneralJobTiming,
  summarizeGeneralJobTiming,
} from "../job-placement-summary";
import { EditableRow, EditorField, RowEditor } from "../EditableList";
import { useArchiveRow } from "../useArchiveRow";
import { GeneralJobFields } from "./GeneralJobFields";
import { JobSummary, type JobPreview } from "./JobSummary";
import { ShiftsSection } from "./ShiftsSection";
import { WhereSection } from "./WhereSection";
import { WhoSection } from "./WhoSection";
import {
  DEFAULT_JOB_PRESET_COLOR,
  DEFAULT_SHIFT_JOB_ABBR,
  DEFAULT_SHIFT_JOB_LABEL,
  DEFAULT_SHIFT_JOB_NAME,
  EMPTY_SCHEDULED_JOB_STYLE,
  buildJobFormState,
  deriveJobAbbreviation,
  getJobPreviewLabel,
  getShiftPreviewPrimaryLabel,
  serializeJobFormState,
  sortByOrder,
  type JobFormState,
  type JobRecord,
  type JobSection,
} from "./job-form";

const NAME_RULES = {
  label: "Job name",
  maxLength: 50,
  required: true,
  disallowUrl: true,
} as const;
const ABBR_RULES = {
  label: "Job abbreviation",
  maxLength: 6,
  required: true,
  uppercase: true,
} as const;

/** What the list needs to know of the one job that is open. */
export interface OpenJobRow {
  id: number;
  isDirty: boolean;
  /** Absent while the edit can't be saved. */
  save?: () => Promise<boolean>;
  close: () => void;
}

export interface JobRowProps {
  job: JobRecord;
  section: JobSection;
  orgId: string;
  orgRoles: NamedItem[];
  certifications: NamedItem[];
  departments: Department[];
  focusAreas: FocusArea[];
  shiftCategories: ShiftCategory[];
  roleLabel: string;
  certificationLabel: string;
  departmentLabel: string;
  focusAreaLabel: string;
  onSaved: (saved: JobDefinition, previousId: number) => void;
  onDeleted: (id: number) => void;
  canManageScheduleDefinitions: boolean;
  allJobs: JobRecord[];
  shiftDisplayMode: ShiftDisplayMode;
  /** Told whenever this row opens, changes or closes, so only one is open at a time. */
  onOpenRow: (id: number, row: OpenJobRow | null) => void;
  /** Runs `then` once the job that is open, if any, has been left. */
  leaveOpenRow: (then: () => void) => void;
}

/** The placement choices there are, in the order they are offered. */
function usePlacementChoices({
  departments,
  focusAreas,
  shiftCategories,
}: Pick<JobRowProps, "departments" | "focusAreas" | "shiftCategories">) {
  return useMemo(() => {
    const activeAreas = orderFocusAreasByDepartment(
      focusAreas.filter((area) => !area.archivedAt),
      departments,
    );
    const activeShifts = sortByOrder(shiftCategories.filter((shift) => !shift.archivedAt));
    const areaName = new Map(activeAreas.map((area) => [area.id, area.name]));
    return {
      activeDepartments: sortByOrder(
        departments.filter(
          (department) => !department.archivedAt && department.type === "scheduled",
        ),
      ),
      activeAreas,
      activeShifts,
      sharedAreaByShiftId: new Map(
        activeShifts.map((shift) => [
          shift.id,
          sharedShiftFocusArea(shift, activeShifts, (id) => areaName.get(id)),
        ]),
      ),
    };
  }, [departments, focusAreas, shiftCategories]);
}

/** One job: a summary in words, which its own editor replaces while it is open. */
export function JobRow({
  job,
  section,
  orgId,
  orgRoles,
  certifications,
  departments,
  focusAreas,
  shiftCategories,
  roleLabel,
  certificationLabel,
  departmentLabel,
  focusAreaLabel,
  onSaved,
  onDeleted,
  canManageScheduleDefinitions,
  allJobs,
  shiftDisplayMode,
  onOpenRow,
  leaveOpenRow,
}: JobRowProps) {
  const isNameMode = shiftDisplayMode === "name";
  const isGeneral = section === "shiftless";
  const isDefaultShiftJob = section === "defaultShift" || isDefaultShiftSystemJob(job);
  const isLockedIdentityJob = isProtectedSystemJob(job) || isDefaultShiftJob;
  const placementDisabled = !canManageScheduleDefinitions || isRegularStaffSystemJob(job);

  const readJob = useCallback(
    () => buildJobFormState(job, shiftCategories, focusAreas),
    [focusAreas, job, shiftCategories],
  );
  const [form, setForm] = useState<JobFormState>(readJob);
  const [expanded, setExpanded] = useState(!!job.isNew && !isDefaultShiftJob);
  const [saving, setSaving] = useState(false);
  const rowRef = useRef<HTMLDivElement | null>(null);

  // A refresh of the lists around it must not drop an open job's edits.
  useEffect(() => {
    if (!job.isNew && !expanded) setForm(readJob());
  }, [expanded, job.isNew, readJob]);

  // The editor takes the place of the button that opened it, and back again.
  const wasExpanded = useRef(false);
  useEffect(() => {
    const opened = expanded && !wasExpanded.current;
    const closed = !expanded && wasExpanded.current;
    wasExpanded.current = expanded;
    if (opened)
      rowRef.current?.querySelector<HTMLElement>("input:enabled, button:enabled")?.focus();
    else if (closed && document.activeElement === document.body) {
      rowRef.current?.querySelector<HTMLElement>("button")?.focus();
    }
  }, [expanded]);

  const { activeDepartments, activeAreas, activeShifts, sharedAreaByShiftId } = usePlacementChoices(
    { departments, focusAreas, shiftCategories },
  );
  const scheduleRoles = useMemo(
    () => orgRoles.filter((role) => role.isScheduleRole !== false),
    [orgRoles],
  );
  const availableShifts = activeShifts.filter(
    (shift) => shift.focusAreaId != null && form.focusAreaIds.includes(shift.focusAreaId),
  );
  const selectedShifts = availableShifts.filter((shift) =>
    form.applicableShiftIds.includes(shift.id),
  );
  const timing = normalizeShiftlessJobTiming({
    assignmentMode: isGeneral ? "shiftless" : "with_shift",
    defaultStartTime: form.defaultStartTime,
    defaultEndTime: form.defaultEndTime,
    defaultDurationHours: form.defaultDurationHours,
    defaultDurationMinutes: form.defaultDurationMinutes,
  });
  const shiftTimeOverrides = normalizeShiftTimeOverrides(form.shiftTimeOverrides);

  const isDirty =
    serializeJobFormState(readJob(), section) !== serializeJobFormState(form, section);
  const nameKey = form.name.trim().toLowerCase();
  const abbrKey = form.abbr.trim().toUpperCase();
  const others = isLockedIdentityJob ? [] : allJobs.filter((candidate) => candidate.id !== job.id);
  const nameError = !nameKey
    ? null
    : (getLineTextError(form.name, NAME_RULES) ??
      (others.some((other) => other.name.trim().toLowerCase() === nameKey)
        ? "Another job already uses that name."
        : null));
  const abbrError =
    isNameMode || !abbrKey
      ? null
      : (getCodeError(form.abbr, ABBR_RULES) ??
        (others.some((other) => other.abbr.trim().toUpperCase() === abbrKey)
          ? "Another job already uses that abbreviation."
          : null));
  const problem = isGeneral
    ? (timing.defaultStartTime == null) !== (timing.defaultEndTime == null)
      ? "Choose both a start and an end time, or set a length instead."
      : hasGeneralJobTiming(timing)
        ? null
        : "Enter a length of at least 1 minute."
    : form.departmentIds.length === 0
      ? `Choose at least one ${singularLabelNoun(departmentLabel)}.`
      : form.focusAreaIds.length === 0
        ? `Choose at least one ${singularLabelNoun(focusAreaLabel)}.`
        : form.applicableShiftIds.length === 0
          ? "Choose at least one shift."
          : selectedShifts.some((shift) => {
                const own = shiftTimeOverrides[String(shift.id)];
                return own != null && (!own.startTime || !own.endTime);
              })
            ? "Choose both a start and an end time for each shift you changed."
            : null;
  const canSave =
    isDirty &&
    !!nameKey &&
    (isNameMode || !!abbrKey) &&
    !nameError &&
    !abbrError &&
    problem === null;

  const closeEditor = () => {
    // The Shift only row stays in the list while it is unsaved; any other draft goes.
    if (job.isNew && !isDefaultShiftJob) {
      onDeleted(job.id);
      return;
    }
    setForm(readJob());
    setExpanded(false);
  };

  const handleSave = async (): Promise<boolean> => {
    if (!canSave || !canManageScheduleDefinitions || saving) return false;
    setSaving(true);
    try {
      const saved = await upsertJobDefinition({
        id: job.isNew ? undefined : job.id,
        orgId,
        name: isDefaultShiftJob ? DEFAULT_SHIFT_JOB_NAME : normalizeLineText(form.name, NAME_RULES),
        abbr: isDefaultShiftJob
          ? DEFAULT_SHIFT_JOB_ABBR
          : isNameMode
            ? form.abbr.trim() || deriveJobAbbreviation(form.name)
            : normalizeCode(form.abbr, ABBR_RULES),
        showOnGrid: !isLockedIdentityJob,
        assignmentMode: isGeneral ? "shiftless" : "with_shift",
        eligibilityMode: form.eligibilityMode,
        focusAreaIds: isGeneral ? [] : [...form.focusAreaIds],
        departmentIds: isGeneral ? [] : [...form.departmentIds],
        applicableShiftIds: isGeneral ? [] : [...form.applicableShiftIds],
        eligibleRoleIds: [...form.eligibleRoleIds],
        requiredCertificationIds: [...form.requiredCertificationIds],
        color: isGeneral ? form.color : EMPTY_SCHEDULED_JOB_STYLE.color,
        border: isGeneral ? form.border : EMPTY_SCHEDULED_JOB_STYLE.border,
        text: isGeneral ? form.text : EMPTY_SCHEDULED_JOB_STYLE.text,
        shiftTimeOverrides: isGeneral ? {} : shiftTimeOverrides,
        shiftColorOverrides: isGeneral
          ? {}
          : normalizeShiftColorOverrides(form.shiftColorOverrides),
        defaultStartTime: isGeneral ? timing.defaultStartTime : null,
        defaultEndTime: isGeneral ? timing.defaultEndTime : null,
        defaultDurationHours: isGeneral ? timing.defaultDurationHours : null,
        defaultDurationMinutes: isGeneral ? timing.defaultDurationMinutes : null,
        sortOrder: job.sortOrder,
        systemKey: isDefaultShiftJob ? DEFAULT_SHIFT_JOB_SYSTEM_KEY : (job.systemKey ?? null),
      });
      onSaved(saved, job.id);
      setExpanded(false);
      toast.success("Job saved");
      return true;
    } catch (error) {
      Sentry.captureException(error);
      toast.error(formatClientErrorMessage(error, "Couldn't save that job."));
      return false;
    } finally {
      setSaving(false);
    }
  };

  // Covers a link, a section switch and a refresh, which would otherwise drop
  // the job's edits silently.
  useNavigationGuard(`jobs-row-${job.id}`, {
    isDirty: () => expanded && isDirty && !saving,
    save: canSave ? handleSave : undefined,
  });

  const actions = useRef({ save: handleSave, close: closeEditor });
  actions.current = { save: handleSave, close: closeEditor };
  useEffect(() => {
    if (!expanded) return;
    onOpenRow(job.id, {
      id: job.id,
      isDirty,
      save: canSave ? () => actions.current.save() : undefined,
      close: () => actions.current.close(),
    });
  }, [canSave, expanded, isDirty, job.id, onOpenRow]);
  useEffect(() => {
    if (!expanded) return;
    return () => onOpenRow(job.id, null);
  }, [expanded, job.id, onOpenRow]);

  const { archive, isChecking, archiveDialog } = useArchiveRow<JobDefinition>({
    onCheck: (row) => checkJobDependencies(row.id, orgId),
    consequence: "It stays on past schedules but can't be picked for anything new.",
    onRemove: async (row, isPermanent) => {
      try {
        await deleteJobDefinition(row.id, orgId, isPermanent);
        onDeleted(row.id);
        toast.success(isPermanent ? "Job deleted" : "Job archived");
      } catch (error) {
        Sentry.captureException(error);
        toast.error(
          isPermanent
            ? "Couldn't delete that job. Try again."
            : "Couldn't archive that job. Try again.",
        );
      }
    },
  });

  const who = describeWho(form, {
    roles: orgRoles,
    certifications,
    roleNoun: singularLabelNoun(roleLabel),
    certificationNoun: singularLabelNoun(certificationLabel),
  });
  const ownLabel = isDefaultShiftJob
    ? null
    : getJobPreviewLabel({ jobName: form.name, jobAbbr: form.abbr, shiftDisplayMode });

  const renderSummary = () => {
    const name = isDefaultShiftJob ? DEFAULT_SHIFT_JOB_LABEL : form.name || "Untitled job";
    const areas = activeAreas.filter((area) => form.focusAreaIds.includes(area.id));
    const previews: JobPreview[] = isGeneral
      ? [{ primary: ownLabel ?? "", secondary: null, bg: form.color }]
      : selectedShifts.map((shift) => ({
          primary: getShiftPreviewPrimaryLabel({
            shiftName: shift.name,
            shiftAbbr: shift.abbr,
            shiftDisplayMode,
          }),
          secondary: ownLabel,
          bg: getJobShiftColorOverride(form, shift.id) ?? shift.color ?? DEFAULT_JOB_PRESET_COLOR,
        }));
    const facts = isGeneral
      ? [{ label: "Hours", text: summarizeGeneralJobTiming(timing) }]
      : [
          { label: "Where", text: describePlaces(areas) || "Not set up yet" },
          ...(selectedShifts.length > 0
            ? [{ label: "Shifts", text: describePlaces(selectedShifts) }]
            : []),
        ];
    return (
      <EditableRow
        name={name}
        editLabel={canManageScheduleDefinitions ? "Edit" : "View"}
        onEdit={() => leaveOpenRow(() => setExpanded(true))}
      >
        <JobSummary
          name={name}
          facts={[...facts, { label: "Who", text: who }]}
          previews={[
            ...new Map(
              previews.map((preview) => [`${preview.primary} ${preview.bg}`, preview]),
            ).values(),
          ]}
          shiftDisplayMode={shiftDisplayMode}
        />
      </EditableRow>
    );
  };

  return (
    <div ref={rowRef}>
      {expanded ? (
        <RowEditor
          isNew={job.isNew}
          isDirty={isDirty}
          canSave={canSave && canManageScheduleDefinitions}
          saving={saving}
          onSave={handleSave}
          onDiscard={() => setForm(readJob())}
          onClose={closeEditor}
          onArchive={
            canManageScheduleDefinitions && !job.isNew && !isLockedIdentityJob
              ? () => archive(job)
              : undefined
          }
          archiving={isChecking}
        >
          {isDefaultShiftJob ? null : (
            <>
              <EditorField label="Job name" error={nameError} style={{ flex: "3 1 240px" }}>
                <input
                  value={form.name}
                  onChange={(event) => setForm((prev) => ({ ...prev, name: event.target.value }))}
                  placeholder={isGeneral ? "e.g. Office" : "e.g. Supervisor"}
                  className="dg-input"
                  maxLength={50}
                  disabled={!canManageScheduleDefinitions || isLockedIdentityJob}
                  aria-invalid={nameError ? true : undefined}
                />
              </EditorField>
              {isNameMode ? null : (
                <EditorField
                  label="Grid abbreviation"
                  error={abbrError}
                  style={{ flex: "1 1 120px" }}
                >
                  <input
                    value={form.abbr}
                    onChange={(event) => setForm((prev) => ({ ...prev, abbr: event.target.value }))}
                    placeholder={isGeneral ? "e.g. OFC" : "e.g. SUP"}
                    className="dg-input"
                    maxLength={6}
                    disabled={!canManageScheduleDefinitions || isLockedIdentityJob}
                    aria-invalid={abbrError ? true : undefined}
                  />
                </EditorField>
              )}
            </>
          )}
          {isGeneral ? (
            <GeneralJobFields
              form={form}
              onChange={setForm}
              shiftDisplayMode={shiftDisplayMode}
              disabled={!canManageScheduleDefinitions}
            />
          ) : (
            <>
              <WhereSection
                form={form}
                onChange={setForm}
                departments={activeDepartments}
                focusAreas={activeAreas}
                shifts={activeShifts}
                departmentLabel={departmentLabel}
                focusAreaLabel={focusAreaLabel}
                disabled={placementDisabled}
              />
              <ShiftsSection
                form={form}
                onChange={setForm}
                shifts={availableShifts}
                sharedAreaByShiftId={sharedAreaByShiftId}
                previewJob={ownLabel}
                shiftDisplayMode={shiftDisplayMode}
                focusAreaLabel={focusAreaLabel}
                disabled={placementDisabled}
              />
            </>
          )}
          <WhoSection
            form={form}
            onChange={setForm}
            roles={scheduleRoles}
            certifications={certifications}
            roleLabel={roleLabel}
            certificationLabel={certificationLabel}
            summary={who}
            disabled={!canManageScheduleDefinitions}
          />
          {isDirty && problem ? (
            <p role="alert" className="dg-editor-field-error dg-job-problem">
              {problem}
            </p>
          ) : null}
        </RowEditor>
      ) : (
        renderSummary()
      )}
      {archiveDialog}
    </div>
  );
}
