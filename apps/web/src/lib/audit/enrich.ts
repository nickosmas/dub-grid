import { fetchAccountNames } from "@/lib/db/deleted-accounts";
import type { SupabaseClient } from "@supabase/supabase-js";
import { DUBGRID_ACTOR_ID, dubGridTeamLabel } from "./support-access";
import type { AuditOrigin, FullAuditLogEntry } from "@/types";

export type AuditRow = Record<string, unknown>;

export type EnrichedAuditEntry<TId = number> = Omit<FullAuditLogEntry, "id"> & { id: TId };

type AuditEntityLabel = {
  name: string | null;
  email: string | null;
  userId?: string | null;
};

/** The person a schedule cell or schedule note belongs to: `emp:date` or `emp_date`. */
function cellEmployeeId(resourceId: string): string {
  return resourceId.replace(/[:_]\d{4}-\d{2}-\d{2}$/, "");
}

/**
 * Resolves actor names and target labels for raw `audit_log` rows so a view can
 * name a person without the row carrying anything but ids. Shared by the org
 * activity log and the per-person activity timeline.
 */
export async function enrichAuditRows<TId = number>(
  serviceClient: SupabaseClient,
  rows: AuditRow[],
  /** Gridmaster's logs also say where each action came from. */
  { includeOrigin = false }: { includeOrigin?: boolean } = {},
): Promise<EnrichedAuditEntry<TId>[]> {
  const actorIds = new Set<string>();
  const profileTargetIds = new Set<string>();
  const employeeTargetIds = new Set<string>();
  const invitationTargetIds = new Set<string>();
  const organizationTargetIds = new Set<string>();

  for (const row of rows) {
    const actorId = stringOrNull(row.actor_id);
    if (actorId) actorIds.add(actorId);
    const orgId = stringOrNull(row.org_id);
    if (orgId) organizationTargetIds.add(orgId);

    const resourceType = String(row.resource_type ?? "");
    const resourceId = stringOrNull(row.resource_id);
    const details = recordOrEmpty(row.details);
    const targetUserId = stringOrNull(details.targetUserId ?? details.target_user_id);
    if (targetUserId) profileTargetIds.add(targetUserId);

    if (!resourceId) continue;
    if (resourceType === "employee") {
      employeeTargetIds.add(resourceId);
    } else if (resourceType === "shift" || resourceType === "schedule_note") {
      employeeTargetIds.add(cellEmployeeId(resourceId));
    } else if (resourceType === "shift_request") {
      const requester = stringOrNull(details.requester_emp_id);
      if (requester) employeeTargetIds.add(requester);
    } else if (resourceType === "user" || resourceType === "organization_membership") {
      profileTargetIds.add(resourceId);
    } else if (resourceType === "invitation") {
      invitationTargetIds.add(resourceId);
    } else if (resourceType === "organization") {
      organizationTargetIds.add(resourceId);
    }
  }

  const impersonations = includeOrigin
    ? await fetchImpersonations(serviceClient, rows)
    : new Map<string, AuditRow>();
  for (const session of impersonations.values()) {
    const targetId = stringOrNull(session.target_user_id);
    if (targetId) profileTargetIds.add(targetId);
  }

  const profileLabels = await fetchProfileLabels(serviceClient, [
    ...new Set([...actorIds, ...profileTargetIds]),
  ]);
  const actorColors = await fetchActorColors(serviceClient, [...actorIds]);
  const employeeLabels = await fetchEmployeeLabels(serviceClient, [...employeeTargetIds]);
  const invitationLabels = await fetchInvitationLabels(serviceClient, [...invitationTargetIds]);
  const organizationLabels = await fetchOrganizationLabels(serviceClient, [
    ...organizationTargetIds,
  ]);

  return rows.map((row) => {
    const actorId = stringOrNull(row.actor_id);
    const resourceType = String(row.resource_type ?? "");
    const resourceId = stringOrNull(row.resource_id);
    const details = recordOrEmpty(row.details);
    // Who on the team it was is hidden from organizations, and gone for everyone
    // after seven years. Without a name it would read as an automatic update.
    const unnamedTeam = row.by_dubgrid === true && !actorId;

    return {
      id: row.id as TId,
      orgId: stringOrNull(row.org_id),
      orgName: stringOrNull(row.org_id)
        ? (organizationLabels.get(String(row.org_id))?.name ?? null)
        : null,
      actorId: unnamedTeam ? DUBGRID_ACTOR_ID : actorId,
      actorEmail: stringOrNull(row.actor_email),
      actorName: unnamedTeam
        ? dubGridTeamLabel(String(row.action ?? ""))
        : actorId
          ? (profileLabels.get(actorId)?.name ?? null)
          : null,
      actorAvatarColor: actorId
        ? (actorColors.get(`${stringOrNull(row.org_id)}:${actorId}`) ?? null)
        : null,
      action: row.action as string,
      resourceType,
      resourceId,
      ...resolveTargetIdentity({
        details,
        resourceType,
        resourceId,
        profileLabels,
        employeeLabels,
        invitationLabels,
        organizationLabels,
      }),
      details,
      createdAt: row.created_at as string,
      ...(row.by_dubgrid === true ? { byDubGrid: true } : {}),
      ...(includeOrigin ? { origin: originOf(row, impersonations, profileLabels) } : {}),
    };
  });
}

async function fetchImpersonations(serviceClient: SupabaseClient, rows: AuditRow[]) {
  const ids = [
    ...new Set(rows.map((row) => stringOrNull(row.impersonation_session_id)).filter(Boolean)),
  ] as string[];
  const sessions = await selectByIds(
    serviceClient,
    "impersonation_sessions",
    "session_id, gridmaster_id, target_user_id, justification, created_at",
    ids,
    "session_id",
  );
  return new Map(sessions.map((session) => [String(session.session_id), session] as const));
}

function originOf(
  row: AuditRow,
  impersonations: Map<string, AuditRow>,
  profileLabels: Map<string, AuditEntityLabel>,
): AuditOrigin {
  const sessionId = stringOrNull(row.impersonation_session_id);
  const session = sessionId ? impersonations.get(sessionId) : undefined;
  // The id came from a browser cookie, so it counts only for the account that
  // really opened that session.
  const isTheirs = Boolean(session && session.gridmaster_id === row.actor_id);
  return {
    ipAddress: stringOrNull(row.ip_address),
    userAgent: stringOrNull(row.user_agent),
    impersonation:
      sessionId && session && isTheirs
        ? {
            sessionId,
            reason: stringOrNull(session.justification),
            startedAt: stringOrNull(session.created_at),
            targetName: profileLabels.get(String(session.target_user_id))?.name ?? null,
          }
        : null,
  };
}

// One request per 100 ids keeps the PostgREST URL under its length limit.
const ID_CHUNK = 100;

async function selectByIds(
  serviceClient: SupabaseClient,
  table: string,
  columns: string,
  ids: string[],
  idColumn = "id",
): Promise<AuditRow[]> {
  const rows: AuditRow[] = [];
  for (let index = 0; index < ids.length; index += ID_CHUNK) {
    // eslint-disable-next-line design/no-raw-tenant-query -- names the rows of an activity log already read, whichever organization
    const { data, error } = await serviceClient
      .from(table)
      .select(columns)
      .in(idColumn, ids.slice(index, index + ID_CHUNK));
    if (error) throw error;
    rows.push(...((data ?? []) as unknown as AuditRow[]));
  }
  return rows;
}

async function fetchProfileLabels(serviceClient: SupabaseClient, ids: string[]) {
  if (ids.length === 0) return new Map<string, AuditEntityLabel>();
  const data = await fetchAccountNames(serviceClient, ids);
  return new Map(
    data.map(
      (row) =>
        [
          String(row.id),
          { name: fullName(row.first_name, row.last_name), email: null, userId: String(row.id) },
        ] as const,
    ),
  );
}

/** Keyed by organization and account, since a person's color is stored per organization. */
async function fetchActorColors(serviceClient: SupabaseClient, userIds: string[]) {
  const data = await selectByIds(
    serviceClient,
    "employees",
    "org_id, user_id, avatar_color",
    userIds,
    "user_id",
  );
  return new Map(
    data.map((row) => [`${row.org_id}:${row.user_id}`, row.avatar_color as number | null] as const),
  );
}

async function fetchEmployeeLabels(serviceClient: SupabaseClient, ids: string[]) {
  if (ids.length === 0) return new Map<string, AuditEntityLabel>();
  const data = await selectByIds(
    serviceClient,
    "employees",
    "id, first_name, last_name, email, user_id",
    ids,
  );
  return new Map(
    data.map(
      (row) =>
        [
          String(row.id),
          {
            name: fullName(row.first_name, row.last_name),
            email: stringOrNull(row.email),
            userId: stringOrNull(row.user_id),
          },
        ] as const,
    ),
  );
}

async function fetchInvitationLabels(serviceClient: SupabaseClient, ids: string[]) {
  if (ids.length === 0) return new Map<string, AuditEntityLabel>();
  const data = await selectByIds(
    serviceClient,
    "invitations",
    "id, first_name, last_name, email",
    ids,
  );
  return new Map(
    data.map(
      (row) =>
        [
          String(row.id),
          {
            name: fullName(row.first_name, row.last_name),
            email: stringOrNull(row.email),
          },
        ] as const,
    ),
  );
}

async function fetchOrganizationLabels(serviceClient: SupabaseClient, ids: string[]) {
  if (ids.length === 0) return new Map<string, AuditEntityLabel>();
  const data = await selectByIds(serviceClient, "organizations", "id, name", ids);
  return new Map(
    data.map((row) => [String(row.id), { name: stringOrNull(row.name), email: null }] as const),
  );
}

function resolveTargetIdentity(input: {
  details: Record<string, unknown>;
  resourceType: string;
  resourceId: string | null;
  profileLabels: Map<string, AuditEntityLabel>;
  employeeLabels: Map<string, AuditEntityLabel>;
  invitationLabels: Map<string, AuditEntityLabel>;
  organizationLabels: Map<string, AuditEntityLabel>;
}) {
  const detailIdentity = detailTargetIdentity(input.details);
  if (!input.resourceId) {
    return {
      targetLabel: detailIdentity.name,
      targetEmail: detailIdentity.email,
      targetUserId: null,
    };
  }

  let entity: AuditEntityLabel | undefined;
  if (input.resourceType === "employee") {
    entity = input.employeeLabels.get(input.resourceId);
  } else if (input.resourceType === "shift" || input.resourceType === "schedule_note") {
    // A schedule cell or note is keyed by person and date; name the person.
    entity = input.employeeLabels.get(cellEmployeeId(input.resourceId));
  } else if (input.resourceType === "shift_request") {
    // A request is named by the one who asked.
    const requester = stringOrNull(input.details.requester_emp_id);
    entity = requester ? input.employeeLabels.get(requester) : undefined;
  } else if (input.resourceType === "user" || input.resourceType === "organization_membership") {
    entity = input.profileLabels.get(input.resourceId);
  } else if (
    input.resourceType === "impersonation_session" ||
    input.resourceType === "organization_view_session"
  ) {
    const followed = stringOrNull(input.details.targetUserId);
    entity = followed ? input.profileLabels.get(followed) : undefined;
  } else if (input.resourceType === "invitation") {
    entity = input.invitationLabels.get(input.resourceId);
  } else if (input.resourceType === "organization") {
    entity = input.organizationLabels.get(input.resourceId);
  }

  return {
    targetLabel: entity?.name ?? detailIdentity.name ?? entity?.email ?? detailIdentity.email,
    targetEmail: entity?.email ?? detailIdentity.email,
    targetUserId: entity?.userId ?? null,
  };
}

function detailTargetIdentity(details: Record<string, unknown>): AuditEntityLabel {
  const email =
    stringOrNull(details.targetEmail ?? details.target_email) ?? stringOrNull(details.email);
  const name =
    stringOrNull(details.targetName) ??
    fullName(
      details.targetFirstName ?? details.target_first_name,
      details.targetLastName ?? details.target_last_name,
    ) ??
    fullName(details.firstName ?? details.first_name, details.lastName ?? details.last_name) ??
    stringOrNull(details.name);
  return { name, email };
}

function fullName(first: unknown, last: unknown) {
  const value = [stringOrNull(first), stringOrNull(last)].filter(Boolean).join(" ").trim();
  return value || null;
}

export function recordOrEmpty(value: unknown) {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function stringOrNull(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}
