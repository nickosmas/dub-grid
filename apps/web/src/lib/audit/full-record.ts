import type { FullAuditLogEntry } from "@/types";
import { describeUserAgent } from "@/features/gridmaster/user-agent-label";
import { friendlyLabel } from "./details";

export interface RecordRow {
  label: string;
  value: string;
}

type Entry = Omit<FullAuditLogEntry, "id"> & { id?: string | number };

export function isHashKey(key: string): boolean {
  return key.toLowerCase().replace(/[_-]/g, "").endsWith("hash");
}

/** To the second, in the organization's zone and in UTC. */
function exactTime(createdAt: string, timeZone: string | null): string {
  const date = new Date(createdAt);
  if (Number.isNaN(date.getTime())) return createdAt;
  const inZone = (zone: string) =>
    new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
      second: "2-digit",
      timeZoneName: "short",
      timeZone: zone,
    }).format(date);
  return timeZone && timeZone !== "UTC" ? `${inZone(timeZone)} (${inZone("UTC")})` : inZone("UTC");
}

function join(...parts: Array<string | null | undefined>): string {
  return [...new Set(parts.filter(Boolean))].join(" · ");
}

/** Who, what, when and from where: everything the log's own columns hold. */
export function recordFacts(entry: Entry, timeZone: string | null): RecordRow[] {
  const { origin } = entry;
  const rows: Array<[string, string | null]> = [
    ["Time", exactTime(entry.createdAt, timeZone)],
    ["Action", entry.action],
    ["Done by", join(entry.actorName, entry.actorEmail, entry.actorId) || "Automatic"],
    ["Organization", join(entry.orgName, entry.orgId) || "None"],
    ["About", join(entry.targetLabel, entry.targetEmail) || null],
    ["Record", join(entry.resourceType, entry.resourceId)],
    ["Account", entry.targetUserId ?? null],
    ["IP address", origin?.ipAddress ?? "Not recorded"],
    ["Device", origin?.userAgent ? describeUserAgent(origin.userAgent) : "Not recorded"],
    ["Browser details", origin?.userAgent ?? null],
    ["Signed in as", origin?.impersonation ? (origin.impersonation.targetName ?? "Unknown") : null],
    ["Impersonation reason", origin?.impersonation?.reason ?? null],
    [
      "Impersonation started",
      origin?.impersonation?.startedAt ? exactTime(origin.impersonation.startedAt, timeZone) : null,
    ],
    ["Impersonation session", origin?.impersonation?.sessionId ?? null],
    ["Entry", entry.id === undefined ? null : String(entry.id)],
  ];
  return rows.flatMap(([label, value]) => (value ? [{ label, value }] : []));
}

function scalar(value: unknown): string {
  if (value === null || value === undefined || value === "") return "None";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return String(value);
}

/** Every recorded detail, ids and nested values included, exactly as it was saved. */
export function recordedDetails(details: Record<string, unknown>): RecordRow[] {
  const rows: RecordRow[] = [];
  const walk = (value: unknown, path: string[]) => {
    const label = path.join(" › ");
    if (Array.isArray(value)) {
      if (value.every((item) => item === null || typeof item !== "object")) {
        rows.push({ label, value: value.length ? value.map(scalar).join(", ") : "None" });
      } else {
        value.forEach((item, index) => walk(item, [...path, String(index + 1)]));
      }
      return;
    }
    if (value && typeof value === "object") {
      const entries = Object.entries(value).filter(([key]) => !isHashKey(key));
      if (entries.length === 0 && path.length > 0) rows.push({ label, value: "None" });
      for (const [key, item] of entries) walk(item, [...path, friendlyLabel(key)]);
      return;
    }
    rows.push({ label, value: scalar(value) });
  };
  walk(details, []);
  return rows;
}
