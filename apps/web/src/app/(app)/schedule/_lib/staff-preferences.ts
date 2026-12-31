import type { CoverageJobPreference, CoverageShiftPreference } from "@dubgrid/schedule-core";
import type {
  EmployeeJobPreference,
  EmployeeShiftPreference,
} from "@/features/schedule/client/api";

export interface StaffPreferences {
  shift: ReadonlyMap<string, CoverageShiftPreference>;
  job: ReadonlyMap<string, CoverageJobPreference>;
}

export function shiftPreferencesByPerson(
  rows: ReadonlyArray<EmployeeShiftPreference>,
): StaffPreferences["shift"] {
  return new Map(rows.map(({ employeeId, mode, shiftIds }) => [employeeId, { mode, shiftIds }]));
}

export function jobPreferencesByPerson(
  rows: ReadonlyArray<EmployeeJobPreference>,
): StaffPreferences["job"] {
  return new Map(rows.map(({ employeeId, mode, jobIds }) => [employeeId, { mode, jobIds }]));
}

/** Changes whenever anyone's preference does, whatever order the rows or choices come in. */
export function preferencesKeyOf({ shift, job }: StaffPreferences): string {
  const inOrder = (ids: number[]) => [...ids].sort((left, right) => left - right).join();
  return [
    ...[...shift].map(([id, { mode, shiftIds }]) => `${id} shift ${mode} ${inOrder(shiftIds)}`),
    ...[...job].map(([id, { mode, jobIds }]) => `${id} job ${mode} ${inOrder(jobIds)}`),
  ]
    .sort()
    .join("|");
}
