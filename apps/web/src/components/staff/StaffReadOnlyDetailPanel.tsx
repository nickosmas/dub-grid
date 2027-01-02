"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { useSlideoverClose } from "@/hooks/useSlideoverClose";
import { createPortal } from "react-dom";
import type { Employee, FocusArea, NamedItem, OrganizationRole } from "@/types";
import { ScrollOverflowCue } from "@/components/ui/ScrollOverflowCue";
import { getEmployeeDisplayName } from "@/lib/utils";
import { AccessInsignia } from "./AccessInsignia";
import { StaffPanelHeader, StaffPanelRow, StaffPanelRows } from "./StaffPanelParts";
import { resolveAvatarSeed } from "@dubgrid/design-tokens";

interface StaffReadOnlyDetailPanelProps {
  employee: Employee;
  /** Drives the avatar insignia. This panel shows no Access row of its own. */
  orgRole?: OrganizationRole | null;
  focusAreas: FocusArea[];
  certifications: NamedItem[];
  roles: NamedItem[];
  roleLabel: string;
  focusAreaLabel: string;
  certificationLabel: string;
  departments?: NamedItem[];
  departmentLabel?: string;
  /**
   * Whether the viewer holds employee details. Employment is an HR fact the
   * roster hides from regular users behind the same permission, so the panel
   * hides it too instead of printing in the panel what the row withheld.
   */
  canViewEmployeeDetails?: boolean;
  onClose: () => void;
}

function formatList(ids: number[], map: Map<number, string>): string {
  // The map is built from the list in Settings order, so names follow it.
  const names = [...map].filter(([id]) => ids.includes(id)).map(([, name]) => name);
  return names.length > 0 ? names.join(", ") : "None";
}

function deriveScheduledDepartmentIds(focusAreaIds: number[], focusAreas: FocusArea[]): number[] {
  const selected = new Set(focusAreaIds);
  const seen = new Set<number>();
  const out: number[] = [];
  for (const fa of focusAreas) {
    if (!selected.has(fa.id) || fa.departmentId == null) continue;
    if (seen.has(fa.departmentId)) continue;
    seen.add(fa.departmentId);
    out.push(fa.departmentId);
  }
  return out;
}

export function StaffReadOnlyDetailPanel({
  employee,
  orgRole,
  focusAreas,
  certifications,
  roles,
  roleLabel,
  focusAreaLabel,
  certificationLabel,
  departments,
  departmentLabel,
  canViewEmployeeDetails = false,
  onClose,
}: StaffReadOnlyDetailPanelProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const { closing, close: closePanel, panelProps } = useSlideoverClose(onClose);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = 0;
  }, [employee.id]);

  const focusAreaMap = new Map(focusAreas.map((fa) => [fa.id, fa.name]));
  const roleMap = new Map(roles.map((role) => [role.id, role.name]));
  const certMap = new Map(
    certifications.map((certification) => [certification.id, certification.name]),
  );
  const deptMap = new Map((departments ?? []).map((d) => [d.id, d.name]));

  const focusAreaNames = formatList(employee.focusAreaIds, focusAreaMap);
  const roleNames = formatList(employee.roleIds, roleMap);
  const departmentIds = deriveScheduledDepartmentIds(employee.focusAreaIds, focusAreas);
  const departmentNames = formatList(departmentIds, deptMap);
  const certificationName =
    employee.certificationId != null
      ? (certMap.get(employee.certificationId) ?? "Unknown")
      : "None";
  const employmentLabel = employee.employmentType === "part_time" ? "Part-time" : "Full-time";
  const isOnSchedule = employee.focusAreaIds.length > 0;
  // A colleague's record for someone who doesn't manage staff carries none.
  const showEmployment = isOnSchedule && canViewEmployeeDetails && employee.employmentType != null;
  // The employees API blanks a coworker's email and phone for viewers without
  // employee details, so for them this section was two dashes under a heading.
  const showContact = Boolean(employee.email || employee.phone);

  return createPortal(
    <>
      <div className={`dg-panel-overlay${closing ? " closing" : ""}`} onClick={closePanel} />
      <div
        {...panelProps}
        className={`dg-panel${closing ? " closing" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label="Staff detail"
      >
        <StaffPanelHeader
          name={getEmployeeDisplayName(employee)}
          avatarSeed={resolveAvatarSeed(employee)}
          avatarColor={employee.avatarColor}
          marks={<AccessInsignia orgRole={orgRole} size="md" />}
          onClose={closePanel}
          closeLabel="Close detail panel"
        />

        <div
          ref={scrollRef}
          className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-5 pb-8"
        >
          {isOnSchedule && (
            <ReadOnlySection title="Work">
              <StaffPanelRow label={focusAreaLabel}>{focusAreaNames}</StaffPanelRow>
              <StaffPanelRow label={roleLabel}>{roleNames}</StaffPanelRow>
              <StaffPanelRow label={certificationLabel}>{certificationName}</StaffPanelRow>
              {showEmployment && (
                <StaffPanelRow label="Employment">{employmentLabel}</StaffPanelRow>
              )}
              {departments && departments.length > 0 && departmentIds.length > 0 && (
                <StaffPanelRow label={departmentLabel ?? "Departments"}>
                  {departmentNames}
                </StaffPanelRow>
              )}
            </ReadOnlySection>
          )}

          {showContact && (
            <ReadOnlySection title="Contact">
              <StaffPanelRow label="Email">
                {employee.email ? (
                  <a href={`mailto:${employee.email}`} className={CONTACT_LINK}>
                    {employee.email}
                  </a>
                ) : (
                  <span className="text-[var(--dg-color-text-muted)]">None</span>
                )}
              </StaffPanelRow>
              <StaffPanelRow label="Phone">
                {employee.phone ? (
                  <a href={`tel:${employee.phone}`} className={CONTACT_LINK}>
                    {employee.phone}
                  </a>
                ) : (
                  <span className="text-[var(--dg-color-text-muted)]">None</span>
                )}
              </StaffPanelRow>
            </ReadOnlySection>
          )}
        </div>
        <ScrollOverflowCue />
      </div>
    </>,
    document.body,
  );
}

const CONTACT_LINK = "text-[var(--dg-color-link)] no-underline hover:underline";

function ReadOnlySection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="dg-type-content-group-heading m-0">{title}</h3>
      <StaffPanelRows>{children}</StaffPanelRows>
    </section>
  );
}
