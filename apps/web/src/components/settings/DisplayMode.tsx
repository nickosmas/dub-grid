"use client";

import { changeFailedMessage } from "@/lib/organization-view-cookie";
import { PersonAvatar } from "@/components/ui/person-avatar";
import { SamplePill } from "@/components/schedule-grid/SamplePill";
import React, { useEffect, useState, useCallback } from "react";
import { JobDefinition, Organization, ShiftCategory, ShiftDisplayMode } from "@/types";
import { Button } from "@/components/Button";
import { singularLabelNoun } from "@dubgrid/domain";
import { saveOrganizationSettingsWithRecovery } from "@/features/organization/client";
import { toast } from "sonner";
import * as Sentry from "@/lib/sentry";
import { UnsavedChangesBar, UnsavedChangesScope } from "@/components/ui/UnsavedChangesBar";
import { buildShiftDisplayParts } from "@/lib/assignable-shifts";
import { resolveJobColorsForShift, shouldShowJobOnGrid } from "@/lib/job-placement";
import { useTheme } from "next-themes";
import { resolveShiftPillColors } from "@/lib/colors";
import { Switch } from "@/components/ui/switch";
import { changedElsewhereMessage } from "@dubgrid/domain";

const PREVIEW_DAYS = [
  { shortLabel: "Mon", dateNumber: "21" },
  { shortLabel: "Tue", dateNumber: "22" },
  { shortLabel: "Wed", dateNumber: "23" },
];

/** Each day is an index into the three sample shifts; null is a day with nothing. */
const PREVIEW_STAFF: { id: string; name: string; avatarColor: number; days: (number | null)[] }[] =
  [
    { id: "sample-1", name: "J. Smith", avatarColor: 0, days: [0, 1, 2] },
    { id: "sample-2", name: "S. Lee", avatarColor: 9, days: [1, null, 0] },
  ];

/** The line under the schedule's own day headings. */
const HEADER_DIVIDER = {
  backgroundImage:
    "linear-gradient(var(--dg-color-grid-divider-strong), var(--dg-color-grid-divider-strong))",
  backgroundPosition: "0 100%",
  backgroundRepeat: "no-repeat",
  backgroundSize: "100% 1px",
} as const;

const SAMPLE_SHIFT_CATEGORIES: ShiftCategory[] = [
  {
    id: -1,
    orgId: "sample",
    name: "Day Shift",
    abbr: "D",
    color: "#B9DAFF",
    sortOrder: 0,
  },
  {
    id: -2,
    orgId: "sample",
    name: "Evening",
    abbr: "EVE",
    color: "#F9EE82",
    sortOrder: 1,
  },
  {
    id: -3,
    orgId: "sample",
    name: "Night Shift",
    abbr: "N",
    color: "#DCDBFE",
    sortOrder: 2,
  },
];

const SAMPLE_JOBS: JobDefinition[] = [
  {
    id: -101,
    orgId: "sample",
    name: "Staff",
    abbr: "STA",
    showOnGrid: true,
    eligibleRoleIds: [],
    requiredCertificationIds: [],
    color: "#DBEAFE",
    border: "#93C5FD",
    text: "#1E3A8A",
    sortOrder: 0,
  },
];

type PreviewShift = {
  id: string;
  color: string;
  border: string;
  text: string;
  primaryLabel: string;
  secondaryLabel: string | null;
};

function getPreviewShifts(args: {
  mode: ShiftDisplayMode;
  shiftCategories: ShiftCategory[];
  jobs: JobDefinition[];
}): PreviewShift[] {
  const { mode, shiftCategories, jobs } = args;
  const activeShifts = shiftCategories
    .filter((shiftCategory) => !shiftCategory.archivedAt)
    .sort((left, right) => left.sortOrder - right.sortOrder);
  const scheduledJobs = jobs.filter(
    (job) =>
      !job.archivedAt && job.systemKey !== "regular_staff" && job.assignmentMode !== "shiftless",
  );
  // A job the grid names, so the sample shows how a job reads beside its shift.
  const previewJob =
    scheduledJobs.find((job) => shouldShowJobOnGrid(job)) ?? scheduledJobs[0] ?? SAMPLE_JOBS[0]!;
  const jobShiftIds = previewJob.applicableShiftIds ?? [];
  const jobShifts = activeShifts.filter((shift) => jobShiftIds.includes(shift.id));
  // Areas often share a shift's name, and three of one shift would show nothing.
  const seen = new Set<string>();
  const previewShifts = [...jobShifts, ...activeShifts, ...SAMPLE_SHIFT_CATEGORIES]
    .filter((shift) => !seen.has(shift.name) && seen.add(shift.name))
    .slice(0, 3);

  return previewShifts.map((shift) => {
    const displayParts = buildShiftDisplayParts({
      shift,
      job: previewJob,
      shiftDisplayMode: mode,
    });
    const colors = resolveJobColorsForShift(previewJob, shift);

    return {
      id: `${shift.id}:${previewJob.id}`,
      color: colors.color,
      border: colors.border,
      text: colors.text,
      primaryLabel: displayParts.primaryLabel,
      secondaryLabel: displayParts.secondaryLabel,
    };
  });
}

function DisplayModePreviewPill({
  mode,
  sample,
}: {
  mode: ShiftDisplayMode;
  sample: PreviewShift;
}) {
  const { resolvedTheme } = useTheme();
  const resolved = resolveShiftPillColors(
    { color: sample.color, text: sample.text, border: sample.border },
    resolvedTheme === "dark",
  );

  return (
    <SamplePill
      primary={sample.primaryLabel}
      secondary={sample.secondaryLabel}
      background={resolved.color}
      color={resolved.text}
      mode={mode}
      style={{ flex: 1 }}
    />
  );
}

export function DisplayModeSample({
  mode,
  shiftCategories = [],
  jobs = [],
}: {
  mode: ShiftDisplayMode;
  shiftCategories?: ShiftCategory[];
  jobs?: JobDefinition[];
}) {
  const samples = getPreviewShifts({
    mode,
    shiftCategories,
    jobs,
  });

  return (
    <div
      data-display-mode-sample={mode}
      className="dg-display-sample"
      aria-hidden="true"
      style={{
        width: "100%",
        borderRadius: "var(--dg-radius-lg)",
        border: "1px solid var(--dg-color-border)",
        background: "var(--dg-color-surface)",
        overflow: "hidden",
      }}
    >
      <div className="dg-display-sample__grid">
        <div
          data-display-mode-sample-staff-header="true"
          style={{
            position: "relative",
            zIndex: 2,
            backgroundColor: "var(--dg-color-bg)",
            padding: "10px var(--dg-space-md)",
            fontSize: "var(--dg-fs-footnote)",
            fontWeight: 600,
            color: "var(--dg-color-text-subtle)",
            letterSpacing: "0.04em",
            ...HEADER_DIVIDER,
            boxShadow: "1px 0 0 0 var(--dg-color-border-light), 2px 0 4px rgba(0,0,0,0.02)",
          }}
        >
          Staff
        </div>
        {PREVIEW_DAYS.map((day, index) => (
          <div
            key={day.shortLabel}
            data-sample-day={index}
            className="dg-grid-slot dg-grid-slot--header"
            data-leading-divider={index === 0 ? "none" : "light"}
            style={{
              position: "relative",
              textAlign: "center",
              padding: "8px 0",
              ...HEADER_DIVIDER,
            }}
          >
            <div className="dg-grid-slot__chrome" aria-hidden="true" />
            <div
              style={{
                fontSize: "var(--dg-fs-caption)",
                fontWeight: 600,
                color: "var(--dg-color-text-subtle)",
                letterSpacing: "0.04em",
              }}
            >
              {day.shortLabel}
            </div>
            <div
              style={{
                fontSize: "var(--dg-fs-title)",
                fontWeight: 700,
                color: "var(--dg-color-text-secondary)",
                lineHeight: "var(--dg-lh-tight)",
                marginTop: 1,
              }}
            >
              {day.dateNumber}
            </div>
          </div>
        ))}

        {PREVIEW_STAFF.map((person, row) => (
          <React.Fragment key={person.id}>
            <div
              style={{
                background: "var(--dg-color-surface)",
                padding: "7px var(--dg-space-md)",
                display: "flex",
                alignItems: "center",
                gap: 8,
                minWidth: 0,
                borderTop: row > 0 ? "1px solid var(--dg-color-border-light)" : undefined,
                boxShadow: "1px 0 0 0 var(--dg-color-border-light), 2px 0 4px rgba(0,0,0,0.02)",
              }}
            >
              <PersonAvatar person={person} name={person.name} size={24} />
              <span
                style={{
                  fontSize: "var(--dg-fs-body-sm)",
                  fontWeight: 600,
                  color: "var(--dg-color-text-secondary)",
                  lineHeight: "var(--dg-lh-tight)",
                  whiteSpace: "nowrap",
                  minWidth: 0,
                  overflowX: "clip",
                  textOverflow: "ellipsis",
                }}
              >
                {person.name}
              </span>
            </div>
            {person.days.map((shiftIndex, index) => {
              const sample = shiftIndex == null ? null : samples[shiftIndex];
              return (
                <div
                  key={PREVIEW_DAYS[index]!.shortLabel}
                  data-sample-day={index}
                  className="dg-grid-cell"
                  data-leading-divider={index === 0 ? "none" : "light"}
                  data-top-divider={row > 0 ? "light" : undefined}
                  data-interactive="false"
                  style={{
                    height: "var(--dg-grid-cell-height)",
                    background: "var(--dg-color-surface)",
                  }}
                >
                  <div className="dg-grid-cell__chrome" aria-hidden="true" />
                  <div
                    className="dg-grid-cell__content"
                    style={{ padding: index === 0 ? 4 : "4px 4px 4px 5px" }}
                  >
                    {sample ? <DisplayModePreviewPill mode={mode} sample={sample} /> : null}
                  </div>
                </div>
              );
            })}
          </React.Fragment>
        ))}
      </div>
    </div>
  );
}

export const DISPLAY_MODES: {
  id: ShiftDisplayMode;
  title: string;
  description: string;
}[] = [
  {
    id: "code",
    title: "Short Codes",
    description: "Abbreviations like D, EVE, N.",
  },
  {
    id: "name",
    title: "Full Names",
    description: "Names like Day Shift, Evening, Night.",
  },
];

export default function DisplayMode({
  organization,
  shiftCategories = [],
  jobs = [],
  onSave,
}: {
  organization: Organization;
  shiftCategories?: ShiftCategory[];
  jobs?: JobDefinition[];
  onSave: (org: Organization) => void;
}) {
  const [selected, setSelected] = useState<ShiftDisplayMode>(organization.shiftDisplayMode);
  const roleTerm = singularLabelNoun(organization.roleLabel || "Roles");
  const certificationTerm = singularLabelNoun(organization.certificationLabel || "Certifications");
  const [showShiftDetailHoverCards, setShowShiftDetailHoverCards] = useState(
    organization.showShiftDetailHoverCards ?? true,
  );
  const [useCompactLabels, setUseCompactLabels] = useState(
    organization.useCompactRoleCertificationLabels ?? false,
  );
  const [staffSeeShiftChanges, setStaffSeeShiftChanges] = useState(
    organization.staffSeeShiftChanges ?? true,
  );
  const [staffSeePublisher, setStaffSeePublisher] = useState(
    organization.staffSeePublisher ?? true,
  );
  const [staffSeeAbsenceNames, setStaffSeeAbsenceNames] = useState(
    organization.staffSeeAbsenceNames ?? true,
  );
  const [saving, setSaving] = useState(false);
  const isModified =
    selected !== organization.shiftDisplayMode ||
    showShiftDetailHoverCards !== (organization.showShiftDetailHoverCards ?? true) ||
    useCompactLabels !== (organization.useCompactRoleCertificationLabels ?? false) ||
    staffSeeShiftChanges !== (organization.staffSeeShiftChanges ?? true) ||
    staffSeePublisher !== (organization.staffSeePublisher ?? true) ||
    staffSeeAbsenceNames !== (organization.staffSeeAbsenceNames ?? true);

  const handleSave = useCallback(async (): Promise<boolean> => {
    if (!organization.updatedAt) {
      toast.error(changedElsewhereMessage("these settings"));
      return false;
    }
    setSaving(true);
    try {
      const result = await saveOrganizationSettingsWithRecovery({
        baseline: organization,
        input: {
          orgId: organization.id,
          expectedUpdatedAt: organization.updatedAt,
          shiftDisplayMode: selected,
          showShiftDetailHoverCards,
          useCompactRoleCertificationLabels: useCompactLabels,
          staffSeeShiftChanges,
          staffSeePublisher,
          staffSeeAbsenceNames,
        },
      });
      onSave(result.organization);
      if (result.status === "saved") {
        toast.success("Schedule display saved");
        return true;
      } else {
        setSelected(result.organization.shiftDisplayMode);
        setShowShiftDetailHoverCards(result.organization.showShiftDetailHoverCards ?? true);
        setUseCompactLabels(result.organization.useCompactRoleCertificationLabels ?? false);
        setStaffSeeShiftChanges(result.organization.staffSeeShiftChanges ?? true);
        setStaffSeePublisher(result.organization.staffSeePublisher ?? true);
        setStaffSeeAbsenceNames(result.organization.staffSeeAbsenceNames ?? true);
        toast.info("Display settings were refreshed to the latest saved value.");
        return false;
      }
    } catch (err) {
      Sentry.captureException(err);
      toast.error(changeFailedMessage("Couldn't save that display setting. Try again."));
      return false;
    } finally {
      setSaving(false);
    }
  }, [
    organization,
    selected,
    showShiftDetailHoverCards,
    useCompactLabels,
    staffSeeShiftChanges,
    staffSeePublisher,
    staffSeeAbsenceNames,
    onSave,
  ]);

  const handleCancel = useCallback(() => {
    setSelected(organization.shiftDisplayMode);
    setShowShiftDetailHoverCards(organization.showShiftDetailHoverCards ?? true);
    setUseCompactLabels(organization.useCompactRoleCertificationLabels ?? false);
    setStaffSeeShiftChanges(organization.staffSeeShiftChanges ?? true);
    setStaffSeePublisher(organization.staffSeePublisher ?? true);
    setStaffSeeAbsenceNames(organization.staffSeeAbsenceNames ?? true);
  }, [
    organization.shiftDisplayMode,
    organization.showShiftDetailHoverCards,
    organization.useCompactRoleCertificationLabels,
    organization.staffSeeShiftChanges,
    organization.staffSeePublisher,
    organization.staffSeeAbsenceNames,
  ]);

  // Only a changed setting resets the form, as someone else saving here does;
  // left alone, the next Save would quietly put the old values back.
  useEffect(() => {
    handleCancel();
  }, [handleCancel]);

  const modes = DISPLAY_MODES;

  return (
    <UnsavedChangesScope>
      <div
        data-unsaved-bar-host=""
        style={{
          borderRadius: "var(--dg-radius-lg)",
          border: "1px solid var(--dg-color-border)",
          background: "var(--dg-color-surface)",
          overflow: "hidden",
        }}
      >
        <div
          style={{
            padding: "16px 18px",
            borderBottom: "1px solid var(--dg-color-border-light)",
          }}
        >
          <div className="dg-card-title">Choose a display mode</div>
        </div>

        <div style={{ padding: 18 }}>
          <div
            data-display-mode-options
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 420px), 1fr))",
              gap: 16,
              minWidth: 0,
            }}
          >
            {modes.map((mode) => {
              const isActive = selected === mode.id;
              return (
                <Button
                  key={mode.id}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => setSelected(mode.id)}
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    width: "100%",
                    minWidth: 0,
                    maxWidth: "100%",
                    gap: 12,
                    padding: 16,
                    borderRadius: "var(--dg-radius-md)",
                    border: isActive
                      ? "2px solid var(--dg-color-brand-border)"
                      : "1px solid var(--dg-color-border)",
                    background: isActive ? "var(--dg-color-brand-bg)" : "var(--dg-color-surface)",
                    cursor: "pointer",
                    textAlign: "left",
                    whiteSpace: "normal",
                    overflow: "hidden",
                    transition:
                      "border-color var(--dg-duration-fast) ease, background var(--dg-duration-fast) ease",
                  }}
                >
                  {/* Radio indicator + title */}
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <div
                      style={{
                        width: 18,
                        height: 18,
                        borderRadius: "50%",
                        border: isActive
                          ? "2px solid var(--dg-color-brand)"
                          : "2px solid var(--dg-color-border-strong)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                      }}
                    >
                      {isActive && (
                        <div
                          style={{
                            width: 10,
                            height: 10,
                            borderRadius: "50%",
                            background: "var(--dg-color-brand)",
                          }}
                        />
                      )}
                    </div>
                    <span
                      style={{
                        fontWeight: 700,
                        fontSize: 15,
                        color: "var(--dg-color-text-primary)",
                      }}
                    >
                      {mode.title}
                    </span>
                  </div>

                  {/* Description */}
                  <p
                    style={{
                      fontSize: 13,
                      color: "var(--dg-color-text-muted)",
                      lineHeight: 1.5,
                      margin: 0,
                    }}
                  >
                    {mode.description}
                  </p>

                  {/* Sample grid */}
                  <DisplayModeSample mode={mode.id} shiftCategories={shiftCategories} jobs={jobs} />
                </Button>
              );
            })}
          </div>
        </div>

        <div
          style={{
            padding: "16px 18px",
            borderTop: "1px solid var(--dg-color-border-light)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 18,
          }}
        >
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                fontSize: "var(--dg-fs-label)",
                fontWeight: 700,
                color: "var(--dg-color-text-primary)",
              }}
            >
              Show shift details on hover
            </div>
          </div>
          <Switch
            checked={showShiftDetailHoverCards}
            onChange={setShowShiftDetailHoverCards}
            disabled={saving}
            ariaLabel="Show shift details on hover"
          />
        </div>

        <div
          style={{
            padding: "16px 18px",
            borderTop: "1px solid var(--dg-color-border-light)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 18,
          }}
        >
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                fontSize: "var(--dg-fs-label)",
                fontWeight: 700,
                color: "var(--dg-color-text-primary)",
              }}
            >
              Short {roleTerm} and {certificationTerm} names
            </div>
            <div
              style={{
                marginTop: 4,
                fontSize: "var(--dg-fs-caption)",
                color: "var(--dg-color-text-muted)",
                lineHeight: 1.5,
              }}
            >
              Uses abbreviations across the app.
            </div>
          </div>
          <Switch
            checked={useCompactLabels}
            onChange={setUseCompactLabels}
            disabled={saving}
            ariaLabel={`Short ${roleTerm} and ${certificationTerm} names`}
          />
        </div>

        <div>
          <div
            className="dg-card-title"
            style={{
              padding: "16px 18px 0",
              borderTop: "1px solid var(--dg-color-border-light)",
            }}
          >
            What staff see after a publish
          </div>
          <StaffVisibilityRow
            title="What changed"
            description={
              staffSeeShiftChanges
                ? "Staff see each changed shift before and after."
                : "Staff see that a shift changed, not what it was before."
            }
            checked={staffSeeShiftChanges}
            onChange={setStaffSeeShiftChanges}
            disabled={saving}
            ariaLabel="Show staff what changed"
          />
          <StaffVisibilityRow
            title="Who published"
            description={
              staffSeePublisher
                ? "Staff see the publisher's name."
                : "Staff see only when it was published."
            }
            checked={staffSeePublisher}
            onChange={setStaffSeePublisher}
            disabled={saving}
            ariaLabel="Show staff who published"
          />

          <div
            className="dg-card-title"
            style={{
              padding: "16px 18px 0",
              borderTop: "1px solid var(--dg-color-border-light)",
            }}
          >
            What staff see about time off
          </div>
          <StaffVisibilityRow
            title="Absence names"
            description={
              staffSeeAbsenceNames
                ? "Staff see why a colleague is off, like Vacation or Sick."
                : "Colleagues' absences show as Time off."
            }
            checked={staffSeeAbsenceNames}
            onChange={setStaffSeeAbsenceNames}
            disabled={saving}
            ariaLabel="Show staff absence names"
          />
        </div>
      </div>
      <UnsavedChangesBar
        dirty={isModified}
        saving={saving}
        onDiscard={handleCancel}
        onSave={() => void handleSave()}
        leaveSave={handleSave}
      />
    </UnsavedChangesScope>
  );
}

/** One "What staff see" switch. People who edit or publish the schedule always see everything. */
function StaffVisibilityRow({
  title,
  description,
  checked,
  onChange,
  disabled,
  ariaLabel,
}: {
  title: string;
  description: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled: boolean;
  ariaLabel: string;
}) {
  return (
    <div
      style={{
        padding: "12px 18px 16px",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 18,
      }}
    >
      <div style={{ minWidth: 0 }}>
        <div
          style={{
            fontSize: "var(--dg-fs-label)",
            fontWeight: 600,
            color: "var(--dg-color-text-primary)",
          }}
        >
          {title}
        </div>
        <div
          style={{
            marginTop: 4,
            fontSize: "var(--dg-fs-caption)",
            color: "var(--dg-color-text-muted)",
            lineHeight: 1.5,
          }}
        >
          {description}
        </div>
      </div>
      <Switch checked={checked} onChange={onChange} disabled={disabled} ariaLabel={ariaLabel} />
    </div>
  );
}
