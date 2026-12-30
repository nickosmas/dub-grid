"use client";

import type { ReactNode } from "react";
import { describeStatusCard } from "@dubgrid/domain";
import type { AbsenceType, Employee } from "@/types";
import { formatDateKey } from "@/lib/utils";
import { StatusCard } from "@/components/ui/StatusCard";
import { STATUS_KIND_ICONS } from "./StatusMarkIcon";

interface EmployeeStatusCardProps {
  employee: Employee;
  absenceTypes?: readonly AbsenceType[];
  /** Change status, when the viewer may change it. */
  action?: ReactNode;
  /** Edit plan on the planned card, when the viewer may change it. */
  planAction?: ReactNode;
  /**
   * A card sharing the status card's row as an equal column from 768px, such
   * as the staff page's invite card; the planned cards then sit below.
   */
  companion?: ReactNode;
  /** On your own profile, being Active with nothing planned needs no card. */
  hideWhenActive?: boolean;
}

const LATER_GRID = "grid grid-cols-[repeat(auto-fit,minmax(min(260px,100%),1fr))] gap-3";
const ROW_GRID = "grid grid-cols-[repeat(auto-fit,minmax(min(320px,100%),1fr))] gap-3";

/**
 * Where someone stands, at the top of their profile, in the dialog's words:
 * a plain card whose icon carries the status, with a dashed card for a first
 * day still ahead (51g4) and one for a change planned for later.
 */
export function EmployeeStatusCard({
  employee,
  absenceTypes = [],
  action,
  planAction,
  companion,
  hideWhenActive = false,
}: EmployeeStatusCardProps) {
  const absenceId =
    employee.status === "inactive" ? employee.awayAbsenceTypeId : employee.plannedAbsenceTypeId;
  const absenceName = absenceTypes.find((absenceType) => absenceType.id === absenceId)?.name;
  const { current, planned, starts } = describeStatusCard(employee, {
    absenceName,
    today: formatDateKey(new Date()),
  });
  if (hideWhenActive && current.kind === "active" && !planned && !starts) return null;

  const statusSection = (
    <StatusCard
      aria-label="Staff status"
      data-tour="person-status"
      data-status={current.kind}
      icon={STATUS_KIND_ICONS[current.kind]}
      title={current.title}
      detail={current.detail}
      action={action}
    />
  );

  const laterCards = (
    <>
      {starts ? (
        <StatusCard
          dashed
          aria-label="First day"
          data-status="starts"
          icon="planned"
          eyebrow="First day"
          title={starts.title}
          detail={starts.detail}
        />
      ) : null}
      {planned ? (
        <StatusCard
          dashed
          aria-label="Planned"
          data-status="planned"
          icon="planned"
          eyebrow="Planned"
          title={planned.title}
          detail={planned.detail}
          action={planAction}
        />
      ) : null}
    </>
  );

  // The status, anything planned and the companion share one row when they fit,
  // and wrap to the next row when they don't.
  if (companion) {
    return (
      <div data-slot="employee-status-card" className={ROW_GRID}>
        {statusSection}
        {laterCards}
        {companion}
      </div>
    );
  }

  return (
    <div data-slot="employee-status-card" className={LATER_GRID}>
      {statusSection}
      {laterCards}
    </div>
  );
}
