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
import type { AdminPermissions, Employee, NamedItem, OrganizationRole } from "@/types";

const ROLE_NAMES: Record<OrganizationRole, string> = {
  user: "User",
  admin: "Admin",
  super_admin: "Super Admin",
};

const ACCOUNT_LABELS: Record<PersonAccountState["kind"], string> = {
  linked: "Joined",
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

/** One fact to a line, its name in a column of its own. */
function InfoRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-11 items-center gap-4 border-b border-[var(--dg-color-border-light)] px-4 py-2 last:border-b-0">
      <dt className="dg-type-field-title w-[150px] shrink-0">{label}</dt>
      <dd className="m-0 min-w-0 flex-1 text-[14px] leading-[1.45] text-[var(--dg-color-text-primary)] [overflow-wrap:anywhere]">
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
  rows = false,
  children,
}: {
  title: string;
  /** Holds full-width rows that bring their own padding, and shares its line with another card. */
  rows?: boolean;
  /** Names the card for a guide to point at. */
  tourTarget?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className={`dg-card${rows ? " min-w-0 flex-[1_1_340px]" : ""}`} data-tour={tourTarget}>
      <div className="dg-card-header">
        <div className="dg-card-title">{title}</div>
        {action}
      </div>
      <div className={rows ? "py-1" : "dg-card-body"}>{children}</div>
    </section>
  );
}

interface WorkFieldsProps {
  employee: Employee;
  certifications: NamedItem[];
  certificationLabel?: string;
}

/** The page's header shows roles and focus areas, so only certification is left to say. */
function WorkFields({
  employee,
  certifications,
  certificationLabel = "Certification",
}: WorkFieldsProps) {
  const certification = certifications.find((item) => item.id === employee.certificationId);

  return (
    <InfoField label={certificationLabel}>
      {certification ? certification.name : <Missing>None</Missing>}
    </InfoField>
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
  /** The teams they are on, or null when they aren't on any. */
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
  // Then the Access role field already says how their invitation stands.
  const roleSaysAccount = accountState?.kind !== "linked" && (invited || !orgRole);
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
    <AboutCard title="Access" action={action} tourTarget="person-access" rows>
      <dl className="m-0">
        <InfoRow label="Access role">{access}</InfoRow>
        {orgRole === "admin" && permissionCount ? (
          <InfoRow label="Permissions">
            <span className="dg-tabular-nums">
              {permissionCount.enabled} of {permissionCount.total}
            </span>
          </InfoRow>
        ) : null}
        {managedDepartments || onEditManagement ? (
          <InfoRow label={ADMINISTRATIVE_TEAM_LABELS.plural}>
            <span className="inline-flex flex-wrap items-baseline gap-x-2">
              {managedDepartments?.length ? managedDepartments.join(", ") : <Missing>None</Missing>}
              {onEditManagement ? (
                <button
                  type="button"
                  onClick={onEditManagement}
                  className="cursor-pointer border-0 bg-transparent p-0 text-[13px] font-medium text-[var(--dg-color-link)] hover:underline"
                  aria-label={
                    managedDepartments
                      ? "Edit administrative teams"
                      : "Add to an administrative team"
                  }
                >
                  {managedDepartments ? "Edit" : "Add to a team"}
                </button>
              ) : null}
            </span>
          </InfoRow>
        ) : null}
        {accountState && !roleSaysAccount ? (
          <InfoRow label="Account">{ACCOUNT_LABELS[accountState.kind]}</InfoRow>
        ) : null}
        {lastSignInAt ? (
          <InfoRow label="Last active">
            <MaybeHint content={formatDateTimeLabel(lastSignInAt)}>
              <span className="dg-tabular-nums">{formatRelativeTime(lastSignInAt)}</span>
            </MaybeHint>
          </InfoRow>
        ) : null}
      </dl>
    </AboutCard>
  );
}

function RecordFields({
  employee,
  Field = InfoField,
}: {
  employee: Employee;
  Field?: typeof InfoField;
}) {
  const planned =
    (employee.status === "active" || plannedReturn(employee)) &&
    describePlannedChangeInFull(employee);
  const day = (value: string | null | undefined) =>
    value ? DAY.format(new Date(value)) : <Missing>Not recorded</Missing>;

  return (
    <>
      <Field label="Employee ID">
        {employee.employeeNumber != null ? (
          <span className="dg-tabular-nums">#{employee.employeeNumber}</span>
        ) : (
          <Missing>None</Missing>
        )}
      </Field>
      <Field label="Added">
        <span className="dg-tabular-nums">{day(employee.createdAt)}</span>
      </Field>
      {employee.joinedAt !== undefined ? (
        <Field label="Joined">
          <span className="dg-tabular-nums">
            {employee.joinedAt ? day(employee.joinedAt) : <Missing>Not joined</Missing>}
          </span>
        </Field>
      ) : null}
      {employee.firstDay ? (
        <Field label="First day">
          <span className="dg-tabular-nums">{formatFirstDay(employee.firstDay)}</span>
        </Field>
      ) : null}
      <Field label="Status changed">
        <span className="dg-tabular-nums">{day(employee.statusChangedAt)}</span>
      </Field>
      {planned ? <Field label="Planned">{planned}</Field> : null}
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
    <AboutCard title="Record" rows>
      <dl data-testid="person-record" className="m-0">
        <RecordFields employee={employee} Field={InfoRow} />
        {employee.statusNote ? (
          <InfoRow label="Status note">
            <span className="whitespace-pre-wrap">{employee.statusNote}</span>
          </InfoRow>
        ) : null}
      </dl>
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
