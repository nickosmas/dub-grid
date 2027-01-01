"use client";
import { YouLabel } from "@/components/ui/you-label";
import {
  EMPLOYMENT_STATUS_LABELS,
  describeEmploymentStatus,
  describeUpcomingStatus,
} from "@dubgrid/domain";
import { type CSSProperties, type ReactNode } from "react";
import type { ReorderHandleProps } from "@/hooks/useSmoothReorder";
import { useTheme } from "next-themes";
import Link from "next/link";
import { Employee, FocusArea, NamedItem, Invitation, OrganizationRole } from "@/types";
import { getEmployeeProfileHref } from "@/lib/profile-links";
import { formatDateKey } from "@/lib/utils";
import {
  getInitials,
  getCertAbbr,
  getCertName,
  getRoleAbbrs,
  getEmployeeDisplayName,
} from "@/lib/utils";
import { useAuth } from "@/components/AuthProvider";
import { TableRow, TableCell } from "@/components/ui/table";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { StatusMarkIcon } from "@/components/staff-detail/StatusMarkIcon";
import { MaybeHint } from "@/components/ui/hint";
import { Skeleton } from "@/components/ui/skeleton";
import { AccessRoleCell } from "./AccessRoleCell";
import { AccessInsignia } from "./AccessInsignia";
import { getAvatarTypography, getAvatarTone, resolveAvatarSeed } from "@dubgrid/design-tokens";
import { getStaffAccountState } from "./staff-account-state";
import { TruncationHint } from "@/components/ui/truncation-hint";

interface StaffRowSharedProps {
  emp: Employee;
  globalIndex: number;
  isExpanded: boolean;
  isReordering: boolean;
  isDragging: boolean;
  canManageEmployees: boolean;
  /** Whether the viewer can see HR/admin detail columns (ID, employment,
   *  status, access role and account state). Regular users
   *  (canViewStaff only) get a coworker-style roster: NAME / focus areas /
   *  certifications / roles only. */
  canViewEmployeeDetails: boolean;
  /** Names anyone who isn't Active, for a list that mixes statuses. */
  showStatus: boolean;
  /** Whether the name links to the full /people/[id] details page. Regular
   *  users get the inline read-only panel instead, so the link is suppressed. */
  canNavigateToDetailsPage: boolean;
  isSelected: boolean;
  focusAreas: FocusArea[];
  certifications: NamedItem[];
  roles: NamedItem[];
  useCompactRoleCertificationLabels?: boolean;
  /** Access role (org_role) of the linked user, if any. Null for staff with no login. */
  orgRole?: OrganizationRole | null;
  /** Inline role-change handler. Omitted when the viewer can't manage access. */
  onRoleChange?: (newRole: OrganizationRole, accessToken?: string) => Promise<void>;
  /** Whether the pending-invitation lookup has settled for this organization. */
  invitationStateReady?: boolean;
  /** The Access role column waits on the directory; a placeholder holds its place. */
  directoryLoading?: boolean;
  pendingInviteByEmployeeId: Map<string, Invitation>;
  onToggleSelect: (empId: string) => void;
  onRowClick: (empId: string) => void;
}

interface StaffTableRowProps extends StaffRowSharedProps {}

interface StaffReorderListRowProps extends StaffRowSharedProps {
  onRowRef?: (node: HTMLDivElement | null) => void;
  dragOffsetY?: number;
  dragPhase?: "dragging" | "snap" | "settling";
  /** Another row is stepping aside for the one being dragged. */
  isMoving?: boolean;
  /** The whole row is the drag handle while reordering. */
  reorderHandleProps?: ReorderHandleProps;
}

interface StaffRowCellsProps extends StaffRowSharedProps {
  variant: "table" | "grid";
}

const CELL_TEXT =
  "min-w-0 text-[length:var(--dg-fs-label)] leading-normal text-[var(--dg-color-text-primary)] [overflow-wrap:anywhere]";

/** A longer name can't hold one line in its column, and would break inside a word. */
const UNBROKEN_NAME_LENGTH = 18;

/** Names in a row that wraps between them, and inside one only when it is long. */
export function joinUnbrokenNames(names: readonly string[]): string {
  return names
    .map((name) => (name.length > UNBROKEN_NAME_LENGTH ? name : name.replaceAll(" ", "\u00a0")))
    .join(", ");
}

function StaffCell({
  variant,
  tableClassName,
  gridClassName,
  children,
}: {
  variant: "table" | "grid";
  tableClassName: string;
  gridClassName: string;
  children: ReactNode;
}) {
  if (variant === "table") {
    return <TableCell className={tableClassName}>{children}</TableCell>;
  }

  return <div className={gridClassName}>{children}</div>;
}

function StaffRowCells({
  emp,
  globalIndex,
  isExpanded,
  isReordering,
  canManageEmployees,
  canViewEmployeeDetails,
  showStatus,
  canNavigateToDetailsPage,
  isSelected,
  focusAreas,
  certifications,
  roles,
  useCompactRoleCertificationLabels = false,
  orgRole,
  onRoleChange,
  invitationStateReady = true,
  directoryLoading = false,
  pendingInviteByEmployeeId,
  onToggleSelect,
  onRowClick,
  variant,
}: StaffRowCellsProps) {
  const { user: currentUser } = useAuth();
  const { resolvedTheme } = useTheme();
  const avatarTone = getAvatarTone(
    resolveAvatarSeed(emp),
    resolvedTheme === "dark",
    emp.avatarColor,
  );
  const displayName = getEmployeeDisplayName(emp);
  const initials = getInitials(displayName);
  const isYou = !!(emp.userId && currentUser && emp.userId === currentUser.id);
  const profileHref = getEmployeeProfileHref(emp.id, emp.userId, currentUser?.id ?? null);
  const rankNumber = isReordering ? globalIndex + 1 : emp.employeeNumber;
  const employmentLabel = !emp.employmentType
    ? "-"
    : emp.employmentType === "part_time"
      ? "Part-time"
      : "Full-time";
  const statusLabel = describeEmploymentStatus(
    emp.status,
    emp.awayUntil,
    emp.suspendedAt,
    emp.suspendedUntil,
  );
  // The tab already says Away or Offboarded, so there only a date adds anything.
  const isStatusWorthSaying =
    statusLabel !== EMPLOYMENT_STATUS_LABELS.active &&
    (showStatus || Boolean(emp.awayUntil && emp.status === "inactive") || Boolean(emp.suspendedAt));
  const statusNotes = [
    isStatusWorthSaying ? statusLabel : null,
    describeUpcomingStatus(emp, formatDateKey(new Date())),
  ].filter((note) => note !== null);
  const statusNote = statusNotes.join(", ");
  const areaNames = focusAreas
    .filter((area) => emp.focusAreaIds.includes(area.id))
    .map((area) => area.name);
  const roleNames = getRoleAbbrs(emp.roleIds, roles, false).join(", ");

  return (
    <>
      {canViewEmployeeDetails && canManageEmployees && !isReordering && (
        <StaffCell
          variant={variant}
          tableClassName="w-[44px] py-2.5 pl-4"
          gridClassName="dg-staff-directory-cell flex py-2.5"
        >
          <input
            type="checkbox"
            aria-label={`Select ${emp.firstName} ${emp.lastName}`}
            data-tour="people-select"
            checked={isSelected}
            onChange={() => onToggleSelect(emp.id)}
            onClick={(e) => e.stopPropagation()}
            className="dg-checkbox"
          />
        </StaffCell>
      )}

      {/* Drag handle and employee ID */}
      {canViewEmployeeDetails && (
        <StaffCell
          variant={variant}
          tableClassName="py-2.5"
          gridClassName="dg-staff-directory-cell dg-staff-directory-cell--rank flex py-2.5"
        >
          <div className="flex items-center gap-2 text-[var(--dg-color-text-primary)]">
            {isReordering && (
              <svg
                aria-hidden="true"
                width="12"
                height="12"
                viewBox="0 0 14 14"
                fill="currentColor"
                className="shrink-0"
              >
                <rect x="3" y="2" width="2" height="2" rx="1" />
                <rect x="9" y="2" width="2" height="2" rx="1" />
                <rect x="3" y="6" width="2" height="2" rx="1" />
                <rect x="9" y="6" width="2" height="2" rx="1" />
                <rect x="3" y="10" width="2" height="2" rx="1" />
                <rect x="9" y="10" width="2" height="2" rx="1" />
              </svg>
            )}
            <span className="dg-tabular-nums text-[length:var(--dg-fs-label)]">
              {isReordering ? rankNumber : rankNumber != null ? `#${rankNumber}` : "-"}
            </span>
          </div>
        </StaffCell>
      )}

      {/* Name */}
      <StaffCell
        variant={variant}
        tableClassName="py-2.5"
        gridClassName="dg-staff-directory-cell dg-staff-directory-cell--name flex py-2.5"
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <Avatar>
            <AvatarFallback
              style={{
                ...getAvatarTypography(32),
                background: avatarTone.background,
                color: avatarTone.textColor,
              }}
            >
              {initials}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[length:var(--dg-fs-body-sm)] font-semibold text-[var(--dg-color-text-primary)] truncate">
              {canNavigateToDetailsPage ? (
                <TruncationHint content={displayName}>
                  <Link
                    href={profileHref}
                    draggable={false}
                    onClick={(e) => e.stopPropagation()}
                    className="hover:underline truncate"
                    style={{
                      color: isExpanded ? "var(--dg-color-control-active-text)" : "inherit",
                    }}
                  >
                    {displayName}
                  </Link>
                </TruncationHint>
              ) : (
                <TruncationHint content={displayName}>
                  <span
                    className="truncate"
                    style={{
                      color: isExpanded ? "var(--dg-color-control-active-text)" : "inherit",
                    }}
                  >
                    {displayName}
                  </span>
                </TruncationHint>
              )}
              {isYou ? <YouLabel /> : null}
              {canViewEmployeeDetails ? <StatusMarkIcon person={emp} /> : null}
              <AccessInsignia orgRole={orgRole} />
            </div>
            {canViewEmployeeDetails && (emp.email || emp.phone) && (
              <TruncationHint content={emp.email || emp.phone}>
                <div className="mt-0.5 truncate text-[length:var(--dg-fs-caption)] text-[var(--dg-color-text-muted)]">
                  {emp.email || emp.phone}
                </div>
              </TruncationHint>
            )}
            {canViewEmployeeDetails && statusNote ? (
              <TruncationHint content={statusNote}>
                <div className="dg-tabular-nums mt-0.5 truncate text-[length:var(--dg-fs-caption)] text-[var(--dg-color-text-muted)]">
                  {statusNote}
                </div>
              </TruncationHint>
            ) : null}
          </div>
        </div>
      </StaffCell>

      {canViewEmployeeDetails && (
        <StaffCell
          variant={variant}
          tableClassName="py-2.5"
          gridClassName="dg-staff-directory-cell flex py-2.5"
        >
          <span className={`${CELL_TEXT} whitespace-nowrap`}>{employmentLabel}</span>
        </StaffCell>
      )}

      {/* Every area by name, wrapping between names and never inside one. */}
      <StaffCell
        variant={variant}
        tableClassName="py-2.5 whitespace-normal"
        gridClassName="dg-staff-directory-cell flex py-2.5"
      >
        <span className={CELL_TEXT}>
          {areaNames.length > 0 ? joinUnbrokenNames(areaNames) : "-"}
        </span>
      </StaffCell>

      <StaffCell
        variant={variant}
        tableClassName="py-2.5 whitespace-normal"
        gridClassName="dg-staff-directory-cell flex py-2.5"
      >
        <MaybeHint content={getCertName(emp.certificationId, certifications)}>
          <span className={CELL_TEXT}>
            {getCertAbbr(emp.certificationId, certifications, useCompactRoleCertificationLabels) ||
              "-"}
          </span>
        </MaybeHint>
      </StaffCell>

      <StaffCell
        variant={variant}
        tableClassName="py-2.5 whitespace-normal"
        gridClassName="dg-staff-directory-cell flex py-2.5"
      >
        <MaybeHint content={roleNames || null}>
          <span className={CELL_TEXT}>
            {emp.roleIds.length > 0
              ? joinUnbrokenNames(
                  getRoleAbbrs(emp.roleIds, roles, useCompactRoleCertificationLabels),
                )
              : "-"}
          </span>
        </MaybeHint>
      </StaffCell>

      {canViewEmployeeDetails && (
        <StaffCell
          variant={variant}
          tableClassName="py-2.5 pr-4"
          gridClassName="dg-staff-directory-cell dg-staff-directory-cell--access flex py-2.5 pr-4"
        >
          {directoryLoading || (!invitationStateReady && !emp.userId) ? (
            <Skeleton className="h-8 w-[132px]" />
          ) : (
            <AccessRoleCell
              orgRole={orgRole}
              onChange={onRoleChange}
              isSelf={isYou}
              pendingInvitationEmail={pendingInviteByEmployeeId.get(emp.id)?.email}
              accountState={getStaffAccountState(emp, pendingInviteByEmployeeId.has(emp.id))}
              joinedAt={emp.joinedAt}
            />
          )}
        </StaffCell>
      )}
    </>
  );
}

export function StaffTableRow(props: StaffTableRowProps) {
  const { emp, isExpanded, isReordering, isDragging, onRowClick } = props;

  return (
    <TableRow
      data-tour="staff-row"
      className={`${isExpanded ? "border-b-0 bg-[var(--dg-color-bg)]" : "hover:bg-[var(--dg-color-bg)]"} ${!isReordering ? "cursor-pointer" : ""}`}
      data-dragging={isDragging ? "true" : undefined}
      draggable={false}
      onClick={!isReordering ? () => onRowClick(emp.id) : undefined}
      style={{
        borderLeft: isExpanded
          ? "3px solid var(--dg-color-control-primary)"
          : "3px solid transparent",
        boxShadow: isExpanded
          ? "inset 0 1px 0 var(--dg-color-control-active-border), inset 0 -1px 0 var(--dg-color-control-active-border)"
          : undefined,
      }}
    >
      <StaffRowCells {...props} variant="table" />
    </TableRow>
  );
}

export function StaffReorderListRow({
  emp,
  globalIndex,
  isDragging,
  isMoving,
  isExpanded,
  isReordering,
  canManageEmployees,
  onRowRef,
  dragOffsetY = 0,
  dragPhase,
  reorderHandleProps,
  ...props
}: StaffReorderListRowProps) {
  const rowStyle = {
    "--dg-staff-reorder-offset": `${dragOffsetY}px`,
  } as CSSProperties;

  return (
    <div
      ref={onRowRef}
      className="dg-staff-directory-row"
      data-dragging={isDragging ? "true" : undefined}
      data-drag-phase={dragPhase}
      data-moving={isMoving ? "true" : undefined}
      draggable={false}
      {...reorderHandleProps}
      style={rowStyle}
    >
      <StaffRowCells
        {...props}
        emp={emp}
        globalIndex={globalIndex}
        isExpanded={isExpanded}
        isReordering={isReordering}
        isDragging={isDragging}
        canManageEmployees={canManageEmployees}
        variant="grid"
      />
    </div>
  );
}
