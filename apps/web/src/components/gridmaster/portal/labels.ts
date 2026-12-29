import type { PlatformOrganizationSummary } from "@/features/gridmaster/organization-summary";
import { SETUP_STEP_LABELS, type SetupProgress } from "@/features/gridmaster/setup-progress";
import type { GridmasterOrgHealthSummary } from "@/types";

export const ORGANIZATION_STATE_LABELS: Record<PlatformOrganizationSummary["state"], string> = {
  active: "Active",
  locked: "Locked",
  suspended: "Suspended",
  archived: "Archived",
};

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count.toLocaleString("en-US")} ${count === 1 ? one : many}`;
}

/** A stored key as the start of a sentence: `open_requests` reads "Open requests". */
export function sentence(key: string): string {
  const words = key.replace(/_/g, " ").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

const SETUP_LABELS: Record<GridmasterOrgHealthSummary["setup"]["missing"][number], string> = {
  focusAreas: "schedule areas",
  scheduleDefinitions: "shifts and jobs",
  certifications: "certifications",
  orgRoles: "roles",
};

/** What an organization still has to set up: "Missing schedule areas, roles". */
export function missingSetup(setup: GridmasterOrgHealthSummary["setup"]): string {
  return `Missing ${setup.missing.map((item) => SETUP_LABELS[item]).join(", ")}`;
}

/** "No staff added. Last progress 12 days ago." */
export function describeSetup(progress: SetupProgress, now?: Date): string {
  return `${SETUP_STEP_LABELS[progress.step]}. Last progress ${daysAgo(progress.since, now).toLowerCase()}.`;
}

const DAY_MS = 86_400_000;

/** How long ago in whole days, for a table column that is read down. */
export function daysAgo(value: string | null, now: Date = new Date()): string {
  if (!value) return "Never";
  const midnight = (date: Date) =>
    new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const days = Math.round((midnight(now) - midnight(new Date(value))) / DAY_MS);
  if (days <= 0) return "Today";
  return days === 1 ? "Yesterday" : `${days.toLocaleString("en-US")} days ago`;
}

/** For a column of dates: later is larger, and never is nothing. */
export function timeOf(value: string | null | undefined): number | null {
  return value ? Date.parse(value) : null;
}

/** Today where the viewer is, as YYYY-MM-DD. */
export function todayIso(): string {
  return new Date().toLocaleDateString("en-CA");
}
