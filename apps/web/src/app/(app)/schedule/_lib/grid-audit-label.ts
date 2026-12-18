import type { ShiftMap } from "@/types";

function formatCompactGridAuditName(fullName: string): string | null {
  const parts = fullName.split(" ").filter(Boolean);
  const compact =
    parts.length <= 1 ? (parts[0] ?? null) : `${parts[0][0]}. ${parts[parts.length - 1]}`;

  if (!compact) return null;
  return compact.length > 14 ? `${compact.slice(0, 13)}\u2026` : compact;
}

/**
 * The name a draft cell carries: who last edited it, unless that is the viewer,
 * whose own drafts carry none (the dashed outline already says draft).
 */
export function resolveGridAuditLabel(args: {
  cellKey: string;
  shifts: ShiftMap;
  auditNames: Map<string, string>;
  currentUserId?: string | null;
}): string | null {
  const { cellKey, shifts, auditNames, currentUserId } = args;
  const entry = shifts[cellKey];
  const userId = entry?.updatedBy || entry?.createdBy || null;
  if (!userId || userId === currentUserId) return null;

  const fullName = auditNames.get(userId);
  if (!fullName) return null;

  return formatCompactGridAuditName(fullName);
}
