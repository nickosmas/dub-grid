"use client";

import type { ReactNode } from "react";
import {
  ADMINISTRATIVE_TEAM_LABELS,
  describePlannedChangeInFull,
  formatFirstDay,
  plannedReturn,
} from "@dubgrid/domain";
import { buildInitialPermissions, countPermissionLevels } from "@dubgrid/authz";
import { Button } from "@/components/Button";
import { MaybeHint } from "@/components/ui/hint";
import { formatDateTimeLabel } from "@/lib/client-facing";
import { describeInvitationCard, type PersonAccountState } from "@/lib/person-account-state";
import { formatRelativeTime } from "@/lib/utils";
import type { AdminPermissions, Employee, FocusArea, NamedItem, OrganizationRole } from "@/types";

const ROLE_NAMES: Record<OrganizationRole, string> = {
  user: "User",
  admin: "Admin",
  super_admin: "Super Admin",
};

const ACCOUNT_LABELS: Record<PersonAccountState["kind"], string> = {
  linked: "Linked account",
  pending: "Invitation pending",
  expired: "Invitation expired",
  "not-invited": "Not invited",
  "no-email": "No email",
};

const DAY = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" });

export function InfoField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="dg-type-field-title mb-1">{label}</dt>
      <dd className="m-0 text-[14px] leading-[1.45] text-[var(--dg-color-text-primary)] [overflow-wrap:anywhere]">
        {children}
      </dd>
    </div>
  );
}

function Missing({ children }: { children: ReactNode }) {
  return <span className="text-[var(--dg-color-text-faint)]">{children}</span>;
}

function AboutCard({
  title,
  action,
  tourTarget,
  children,
}: {
  title: string;
  /** Names the card for a guide to point at. */
  tourTarget?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="dg-card" data-tour={tourTarget}>
      <div className="dg-card-header">
        <div className="dg-card-title">{title}</div>
        {action}
      </div>
      <div className="dg-card-body">{children}</div>
    </section>
  );
}

const namesOf = (ids: number[], items: ReadonlyArray<{ id: number; name: string }>) =>
  items.filter((item) => ids.includes(item.id)).map((item) => item.name);

interface WorkFieldsProps {
  employee: Employee;
  focusAreas: FocusArea[];
  certifications: NamedItem[];
  roles: NamedItem[];
  focusAreaLabel?: string;
  certificationLabel?: string;
  roleLabel?: string;
}

function WorkFields({
  employee,
  focusAreas,
  certifications,
  roles,
  focusAreaLabel = "Schedule areas",
  certificationLabel = "Certification",
  roleLabel = "Roles",
}: WorkFieldsProps) {
  const certification = certifications.find((item) => item.id === employee.certificationId);
  const list = (names: string[]) => (names.length > 0 ? names.join(", ") : <Missing>None</Missing>);

  return (
    <>
      <InfoField label={focusAreaLabel}>
        {list(namesOf(employee.focusAreaIds, focusAreas))}
      </InfoField>
      <InfoField label={certificationLabel}>
        {certification ? certification.name : <Missing>None</Missing>}
      </InfoField>
      <InfoField label={roleLabel}>{list(namesOf(employee.roleIds, roles))}</InfoField>
    </>
  );
}

interface WorkCardProps extends WorkFieldsProps {
  /** Management-only people have no schedule fields to show. */
  showScheduleDetails: boolean;
  /** Internal notes are written about someone, for the people who manage them. */
  hideInternalNotes?: boolean;
}

export function WorkCard({
  showScheduleDetails,
  hideInternalNotes = false,
  ...fields
}: WorkCardProps) {
  return (
    <AboutCard title="Work">
      {showScheduleDetails ? (
        <dl className="m-0 grid gap-x-6 gap-y-4 sm:grid-cols-2">
          <WorkFields {...fields} />
        </dl>
      ) : null}
      {hideInternalNotes ? null : (
        <dl
          className={`m-0 rounded-[var(--dg-radius-md)] bg-[var(--dg-color-bg-secondary)] px-3.5 py-3 ${showScheduleDetails ? "mt-4" : ""}`}
        >
          <InfoField label="Internal notes">
            {fields.employee.contactNotes ? (
              <span className="whitespace-pre-wrap">{fields.employee.contactNotes}</span>
            ) : (
              <Missing>None</Missing>
            )}
          </InfoField>
        </dl>
      )}
    </AboutCard>
  );
}

interface AccessCardProps {
  orgRole: OrganizationRole | null;
  /** True while an invitation is out and not yet accepted. */
  invited: boolean;
  adminPermissions?: AdminPermissions | null;
  /** The departments they manage, or null when management doesn't apply. */
  managedDepartments: string[] | null;
  accountState: PersonAccountState | null;
  lastSignInAt?: string | null;
  onEditAccess?: () => void;
  onEditManagement?: () => void;
}

export function AccessCard({
  orgRole,
  invited,
  adminPermissions,
  managedDepartments,
  accountState,
  lastSignInAt,
  onEditAccess,
  onEditManagement,
}: AccessCardProps) {
  // Without a role, where their invitation stands says why, in the invite card's words.
  const access = orgRole ? (
    invited ? (
      `${ROLE_NAMES[orgRole]}, once they accept`
    ) : (
      ROLE_NAMES[orgRole]
    )
  ) : accountState && accountState.kind !== "linked" ? (
    describeInvitationCard(accountState).title
  ) : (
    <Missing>None</Missing>
  );
  // Counted as the editor shows them, not by the stored keys behind them (F-246).
  const permissionCount = adminPermissions
    ? countPermissionLevels(buildInitialPermissions(adminPermissions))
    : null;
  // Inviting lives on the invite card beside the status, not here.
  const action = onEditAccess ? (
    <Button type="button" className="dg-btn dg-btn-secondary dg-btn-sm" onClick={onEditAccess}>
      Change access
    </Button>
  ) : null;

  return (
    <AboutCard title="Access" action={action} tourTarget="person-access">
      <dl className="m-0 grid gap-x-6 gap-y-4 sm:grid-cols-2">
        <InfoField label="Access role">{access}</InfoField>
        {orgRole === "admin" && permissionCount ? (
          <InfoField label="Permissions">
            <span className="dg-tabular-nums">
              {permissionCount.enabled} of {permissionCount.total}
            </span>
          </InfoField>
        ) : null}
        {managedDepartments ? (
          <InfoField label={ADMINISTRATIVE_TEAM_LABELS.plural}>
            <span className="inline-flex flex-wrap items-baseline gap-x-2">
              {managedDepartments.length > 0 ? (
                managedDepartments.join(", ")
              ) : (
                <Missing>Nobody</Missing>
              )}
              {onEditManagement ? (
                <button
                  type="button"
                  onClick={onEditManagement}
                  className="cursor-pointer border-0 bg-transparent p-0 text-[13px] font-semibold text-[var(--dg-color-link)] hover:underline"
                  aria-label="Edit administrative teams"
                >
                  Edit
                </button>
              ) : null}
            </span>
          </InfoField>
        ) : null}
        {accountState ? (
          <InfoField label="Account">{ACCOUNT_LABELS[accountState.kind]}</InfoField>
        ) : null}
        {lastSignInAt ? (
          <InfoField label="Last active">
            <MaybeHint content={formatDateTimeLabel(lastSignInAt)}>
              <span className="dg-tabular-nums">{formatRelativeTime(lastSignInAt)}</span>
            </MaybeHint>
          </InfoField>
        ) : null}
      </dl>
    </AboutCard>
  );
}

function RecordFields({ employee }: { employee: Employee }) {
  const planned =
    (employee.status === "active" || plannedReturn(employee)) &&
    describePlannedChangeInFull(employee);
  const day = (value: string | null | undefined) =>
    value ? DAY.format(new Date(value)) : <Missing>Not recorded</Missing>;

  return (
    <>
      <InfoField label="Employee ID">
        {employee.employeeNumber != null ? (
          <span className="dg-tabular-nums">#{employee.employeeNumber}</span>
        ) : (
          <Missing>None</Missing>
        )}
      </InfoField>
      <InfoField label="Added">
        <span className="dg-tabular-nums">{day(employee.createdAt)}</span>
      </InfoField>
      {employee.joinedAt !== undefined ? (
        <InfoField label="Joined">
          <span className="dg-tabular-nums">
            {employee.joinedAt ? day(employee.joinedAt) : <Missing>Not joined</Missing>}
          </span>
        </InfoField>
      ) : null}
      {employee.firstDay ? (
        <InfoField label="First day">
          <span className="dg-tabular-nums">{formatFirstDay(employee.firstDay)}</span>
        </InfoField>
      ) : null}
      <InfoField label="Status changed">
        <span className="dg-tabular-nums">{day(employee.statusChangedAt)}</span>
      </InfoField>
      {planned ? <InfoField label="Planned">{planned}</InfoField> : null}
    </>
  );
}

function StatusNote({ employee }: { employee: Employee }) {
  if (!employee.statusNote) return null;
  return (
    <dl className="m-0 mt-4 rounded-[var(--dg-radius-md)] bg-[var(--dg-color-bg-secondary)] px-3.5 py-3">
      <InfoField label="Status note">
        <span className="whitespace-pre-wrap">{employee.statusNote}</span>
      </InfoField>
    </dl>
  );
}

/** The facts of their record: who they are on file and when things happened. */
export function RecordCard({ employee }: { employee: Employee }) {
  return (
    <AboutCard title="Record">
      <dl data-testid="person-record" className="m-0 grid gap-x-6 gap-y-4 sm:grid-cols-2">
        <RecordFields employee={employee} />
      </dl>
      <StatusNote employee={employee} />
    </AboutCard>
  );
}

interface WorkAndRecordCardProps {
  employee: Employee;
  /** Shown here when nothing above lets you change it. */
  orgRole: OrganizationRole | null;
  /** Work details to read here, or null when they're edited above or don't apply. */
  work: Omit<WorkFieldsProps, "employee"> | null;
}

/** Your own page's read-only facts in one card: access role, work details and record. */
export function WorkAndRecordCard({ employee, orgRole, work }: WorkAndRecordCardProps) {
  return (
    <AboutCard title={work ? "Work and record" : "Record"}>
      <dl data-testid="person-record" className="m-0 grid gap-x-6 gap-y-4 sm:grid-cols-2">
        {orgRole ? <InfoField label="Access role">{ROLE_NAMES[orgRole]}</InfoField> : null}
        {work ? <WorkFields employee={employee} {...work} /> : null}
        <RecordFields employee={employee} />
      </dl>
      <StatusNote employee={employee} />
    </AboutCard>
  );
}
