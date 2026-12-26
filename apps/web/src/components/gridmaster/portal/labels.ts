import type { PlatformOrganizationSummary } from "@/features/gridmaster/organization-summary";
import type { FactTone } from "./PortalCard";

export const ORGANIZATION_STATE_LABELS: Record<PlatformOrganizationSummary["state"], string> = {
  active: "Active",
  locked: "Locked",
  suspended: "Suspended",
  archived: "Archived",
};

export const ORGANIZATION_STATE_TONES: Record<PlatformOrganizationSummary["state"], FactTone> = {
  active: "neutral",
  locked: "warning",
  suspended: "warning",
  archived: "neutral",
};

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count.toLocaleString("en-US")} ${count === 1 ? one : many}`;
}

/** A stored key as the start of a sentence: `open_requests` reads "Open requests". */
export function sentence(key: string): string {
  const words = key.replace(/_/g, " ").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}
