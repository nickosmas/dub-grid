import { isSchedulableOn } from "@dubgrid/domain";
import { getIsoDateInTimeZone } from "@dubgrid/schedule-core";
import type { Employee } from "@/types";

/** Whether someone is on the schedule at all: active, or Away with the day they're back set. */
export function isCountedInCoverage(
  employee: Pick<Employee, "status" | "awayUntil" | "archivedAt">,
): boolean {
  if (employee.archivedAt) return false;
  return employee.status === "active" || (employee.status === "inactive" && !!employee.awayUntil);
}

/**
 * Whether a shift that day counts, as on the web's Schedule and Home: nobody
 * counts while they're away, and days before they went away still do.
 */
export function countsTowardCoverageOn(
  employee: Employee,
  dateKey: string,
  timeZone?: string | null,
): boolean {
  if (isSchedulableOn(employee, dateKey)) return true;
  if (employee.status !== "inactive" || !employee.statusChangedAt) return false;
  if (employee.firstDay && dateKey < employee.firstDay) return false;
  return dateKey < getIsoDateInTimeZone(new Date(employee.statusChangedAt), timeZone);
}
