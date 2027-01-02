"use client";

import { useState, useEffect, useId, useRef, useCallback, useMemo } from "react";
import { useSlideoverClose, useSlideoverEscape } from "@/hooks/useSlideoverClose";
import { useInvitationActionConfirm } from "./useInvitationActionConfirm";
import { singularLabelNoun } from "@dubgrid/domain";
import { withArticle } from "@/lib/organization-words";
import { Button } from "@/components/Button";
import { createPortal } from "react-dom";
import { AdminPermissions, DirectoryPerson, NamedItem, OrganizationRole } from "@/types";
import { formatRelativeTime, getDirectoryPersonAvatarSeed } from "@/lib/utils";
import { ButtonLoading } from "@/components/ButtonSpinner";
import { validatePhone, validateRequired } from "@/components/FormField";
import {
  getOptionalStaffEmailError,
  normalizeOptionalStaffEmail,
  normalizeOptionalUsPhone,
  normalizeStaffName,
} from "@dubgrid/contracts";
import { StatusCard } from "@/components/ui/StatusCard";
import { ScrollOverflowCue } from "@/components/ui/ScrollOverflowCue";
import { EDITOR_ACTION_LABELS, getEditorDismissLabel } from "@/components/ui/editor-action-labels";
import { EditorActionRow } from "@/components/ui/editor-action-row";
import { MaybeHint } from "@/components/ui/hint";
import { SelectableTag } from "@/components/ui/selectable-tag";
import { useUnsavedChangesPrompt } from "@/components/ui/use-unsaved-changes-prompt";
import { MemberAccessControls } from "./MemberAccessControls";
import { InlineRoleSelect } from "./InlineRoleSelect";
import { AccessInsignia } from "./AccessInsignia";
import { StaffPanelFooter } from "./StaffPanelFooter";
import {
  PermissionCount,
  StaffPanelHeader,
  StaffPanelLinkButton,
  StaffPanelRow,
  StaffPanelRows,
} from "./StaffPanelParts";
import { hasSavedScheduleAssignment } from "./capability-state";
import { formatDateTimeLabel } from "@/lib/client-facing";
import { OUTAGE_REASONS } from "@/lib/feature-outage";
import { useClientFeatureFlags } from "@/hooks/useClientFeatureFlags";

interface ManagementStaffDraft {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  managementDepartmentIds: number[];
}

function normalizeManagementStaffDraft(draft: ManagementStaffDraft): ManagementStaffDraft {
  return {
    firstName: draft.firstName.trim(),
    lastName: draft.lastName.trim(),
    email: draft.email.trim(),
    phone: draft.phone.trim(),
    managementDepartmentIds: [...draft.managementDepartmentIds],
  };
}

function getManagementStaffDraft(person: DirectoryPerson): ManagementStaffDraft {
  return normalizeManagementStaffDraft({
    firstName: person.firstName,
    lastName: person.lastName,
    email: person.email,
    phone: person.phone,
    managementDepartmentIds: person.managementDepartmentIds,
  });
}

interface ManagementStaffPanelProps {
  person: DirectoryPerson;
  /** The real employees.email column value (not person.email, which falls
   *  back to a linked auth user's or a pending invitation's email when the
   *  contact email is blank). Null when there's no employees row yet (a
   *  pure pending invitation). employees.email is the single source of
   *  truth for this person's email once set, so the field is read-only
   *  whenever this is non-blank. */
  contactEmail: string | null;
  departments: NamedItem[];
  /** Label for management departments on the access roster. */
  departmentLabel: string;
  canManageScheduleEmployees: boolean;
  canManageManagementAccess: boolean;
  onClose: () => void;
  onSave: (data: {
    firstName: string;
    lastName: string;
    email: string;
    phone: string;
    managementDepartmentIds: number[];
  }) => Promise<boolean>;
  /** Called once the panel has confirmed; resolves false when the revoke failed. */
  onRevokeInvitation?: (invitationId: string) => Promise<boolean | void>;
  onResendInvitation?: (invitationId: string) => Promise<void>;
  /** Change the linked member's org role. Provided only when the viewer may
   *  manage access and the person has an editable membership. */
  onRoleChange?: (newRole: OrganizationRole, accessToken?: string) => Promise<void>;
  /** Save the admin member's permission matrix. Provided only when the viewer
   *  may manage access and the person has an editable membership. */
  onPermissionsChange?: (perms: AdminPermissions, accessToken?: string) => Promise<void>;
  onAddToSchedule?: (person: DirectoryPerson) => void;
  /** True when this panel's subject is the current user — destructive
   *  self-actions (role change, status, remove from management) are hidden. */
  isSelf?: boolean;
}

export function ManagementStaffPanel({
  person,
  contactEmail,
  departments,
  departmentLabel,
  canManageScheduleEmployees,
  canManageManagementAccess,
  onClose,
  onSave,
  onRevokeInvitation,
  onResendInvitation,
  onRoleChange,
  onPermissionsChange,
  onAddToSchedule,
  isSelf = false,
}: ManagementStaffPanelProps) {
  const { closing, close: closePanel, panelProps } = useSlideoverClose(onClose, { escape: false });
  const fieldId = useId();
  // The panel asks before revoking or reissuing, so its buttons show a spinner
  // only once the action is confirmed and actually running.
  const { askToConfirm, confirmDialog } = useInvitationActionConfirm();

  // employees.email (when present) is the single source of truth — it
  // overrides person.email, which falls back to a linked auth user's or a
  // pending invitation's email when the contact email is blank and would
  // otherwise show a value here that isn't actually this person's contact
  // email on file.
  const effectiveEmail = contactEmail ?? person.email;
  const emailReadOnly = !!contactEmail;

  const [firstName, setFirstName] = useState(person.firstName);
  const [lastName, setLastName] = useState(person.lastName);
  const [email, setEmail] = useState(effectiveEmail);
  const [phone, setPhone] = useState(person.phone);
  const [deptIds, setDeptIds] = useState<number[]>(person.managementDepartmentIds);
  const [savedDraft, setSavedDraft] = useState<ManagementStaffDraft>(() => ({
    ...getManagementStaffDraft(person),
    email: effectiveEmail.trim(),
  }));
  const [saving, setSaving] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const [resending, setResending] = useState(false);
  const { email: canSendEmail } = useClientFeatureFlags();
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const personDraft = useMemo(
    () =>
      normalizeManagementStaffDraft({
        firstName: person.firstName,
        lastName: person.lastName,
        email: effectiveEmail,
        phone: person.phone,
        managementDepartmentIds: person.managementDepartmentIds,
      }),
    [
      person.firstName,
      person.lastName,
      effectiveEmail,
      person.phone,
      person.managementDepartmentIds,
    ],
  );

  // Reseeds for another person, or when this person's saved details really
  // change while nothing is being edited. A directory refetch hands over a new
  // object with the same values, which must not wipe what was typed.
  const seededRef = useRef<{ personId: string; key: string } | null>(null);
  const hasChangesRef = useRef(false);
  useEffect(() => {
    const key = JSON.stringify(personDraft);
    const seeded = seededRef.current;
    if (
      seeded &&
      seeded.personId === person.personId &&
      (seeded.key === key || hasChangesRef.current)
    ) {
      return;
    }
    seededRef.current = { personId: person.personId, key };
    setFirstName(personDraft.firstName);
    setLastName(personDraft.lastName);
    setEmail(personDraft.email);
    setPhone(personDraft.phone);
    setDeptIds([...personDraft.managementDepartmentIds]);
    setSavedDraft(personDraft);
    setTouched({});
  }, [person.personId, personDraft]);

  const markTouched = useCallback((field: string) => {
    setTouched((prev) => (prev[field] ? prev : { ...prev, [field]: true }));
  }, []);

  const currentDraft = normalizeManagementStaffDraft({
    firstName,
    lastName,
    email,
    phone,
    managementDepartmentIds: deptIds,
  });
  const hasChanges =
    currentDraft.firstName !== savedDraft.firstName ||
    currentDraft.lastName !== savedDraft.lastName ||
    currentDraft.email !== savedDraft.email ||
    currentDraft.phone !== savedDraft.phone ||
    JSON.stringify(currentDraft.managementDepartmentIds) !==
      JSON.stringify(savedDraft.managementDepartmentIds);
  hasChangesRef.current = hasChanges;
  const { requestClose, unsavedChangesDialog } = useUnsavedChangesPrompt({
    hasUnsavedChanges: hasChanges,
    onDiscard: closePanel,
  });
  const handleRequestClose = useCallback(() => {
    if (requestClose()) {
      closePanel();
    }
  }, [closePanel, requestClose]);

  const discardChanges = useCallback(() => {
    setFirstName(savedDraft.firstName);
    setLastName(savedDraft.lastName);
    setEmail(savedDraft.email);
    setPhone(savedDraft.phone);
    setDeptIds([...savedDraft.managementDepartmentIds]);
    setTouched({});
  }, [savedDraft]);

  const handleDismissClick = useCallback(() => {
    if (hasChanges) {
      discardChanges();
    } else {
      closePanel();
    }
  }, [closePanel, discardChanges, hasChanges]);

  const dismissLabel = getEditorDismissLabel({ hasUnsavedChanges: hasChanges });

  useSlideoverEscape(handleRequestClose);
  const isPending = person.invitationStatus !== null && !person.hasAppAccess;
  // Sign-in activity is admin telemetry: staff managers and access managers
  // see it, view-only members don't (the directory API redacts it for them
  // anyway; hiding the block avoids a misleading "Never signed in").
  const showLastActive = canManageManagementAccess || canManageScheduleEmployees;
  // `isEmployee` here means "this person already shows up on the schedule
  // grid and edits their identity from the on-schedule profile." It's NOT
  // "has an employees row" — every org member has one of those now (Flow B
  // + seed backfill), so we'd lock management-only users out of their own
  // first/last/dept editing if we keyed off `source === "employee"`. The
  // schedule grid + the People page roster both gate on focusAreaIds, so
  // use that as the source of truth here too.
  const isEmployee = hasSavedScheduleAssignment(person);
  const isOnSchedule = isEmployee;
  const isExpired = person.invitationStatus === "expired";
  // Every org member gets an `employees` row now (Flow B + seed backfill), so
  // this is null only for the rare pending invite that hasn't backfilled yet.
  // Only staff managers can open the full /people/[id] page (mirrors the
  // People table's name-link gate); the self link just goes to /profile.
  const profileHref = person.employeeId
    ? isSelf
      ? "/profile"
      : canManageScheduleEmployees
        ? `/people/${person.employeeId}`
        : null
    : null;
  const showAddToScheduleAction = Boolean(
    canManageScheduleEmployees &&
    !isOnSchedule &&
    person.isManagementUser &&
    person.userId &&
    onAddToSchedule,
  );
  const showResendInvitationAction = Boolean(
    canManageManagementAccess && isPending && !isExpired && onResendInvitation,
  );
  const showRevokeInvitationAction = Boolean(
    canManageManagementAccess && isPending && onRevokeInvitation,
  );
  const fieldErrors = useMemo(
    () => ({
      firstName:
        !isEmployee && touched.firstName ? validateRequired(firstName, "First name") : null,
      lastName: !isEmployee && touched.lastName ? validateRequired(lastName, "Last name") : null,
      // Email is optional everywhere now (so admins can schedule before
      // onboarding). Only complain about formatting when a value is present
      // and the field is actually editable (a locked contact email is
      // already valid by construction).
      email:
        !emailReadOnly && touched.email && email.trim() ? getOptionalStaffEmailError(email) : null,
      phone: touched.phone ? validatePhone(phone) : null,
      managementDepartmentIds:
        !isEmployee && touched.managementDepartmentIds && deptIds.length === 0
          ? "People who are not on the schedule must stay on at least one administrative team."
          : null,
    }),
    [deptIds.length, email, emailReadOnly, firstName, isEmployee, lastName, phone, touched],
  );

  const toggleDepartment = useCallback(
    (departmentId: number) => {
      markTouched("managementDepartmentIds");
      setDeptIds((prev) =>
        prev.includes(departmentId)
          ? prev.filter((id) => id !== departmentId)
          : [...prev, departmentId],
      );
    },
    [markTouched],
  );

  const handleSave = async () => {
    if (
      !isEmployee &&
      (validateRequired(firstName, "First name") || validateRequired(lastName, "Last name"))
    ) {
      setTouched((prev) => ({
        ...prev,
        firstName: true,
        lastName: true,
      }));
      return;
    }
    if (validatePhone(phone)) {
      setTouched((prev) => ({
        ...prev,
        phone: true,
      }));
      return;
    }
    if (!emailReadOnly && email.trim() && getOptionalStaffEmailError(email)) {
      setTouched((prev) => ({
        ...prev,
        email: true,
      }));
      return;
    }
    const nextDraft = {
      firstName: normalizeStaffName(firstName),
      lastName: normalizeStaffName(lastName),
      email: normalizeOptionalStaffEmail(email),
      phone: normalizeOptionalUsPhone(phone),
      managementDepartmentIds: deptIds,
    };
    if (!isEmployee && (!nextDraft.firstName || !nextDraft.lastName)) {
      setTouched((prev) => ({
        ...prev,
        firstName: true,
        lastName: true,
      }));
      return;
    }
    if (!isEmployee && nextDraft.managementDepartmentIds.length === 0) {
      setTouched((prev) => ({
        ...prev,
        managementDepartmentIds: true,
      }));
      return;
    }
    setSaving(true);
    try {
      const saved = await onSave(nextDraft);
      if (!saved) return;
      setFirstName(nextDraft.firstName);
      setLastName(nextDraft.lastName);
      setEmail(nextDraft.email);
      setPhone(nextDraft.phone);
      setDeptIds([...nextDraft.managementDepartmentIds]);
      setSavedDraft(nextDraft);
      closePanel();
    } finally {
      setSaving(false);
    }
  };

  const handleRevoke = async () => {
    if (!isPending || !onRevokeInvitation) return;
    if (!(await askToConfirm("revoke", person.email || null))) return;
    setRevoking(true);
    try {
      // person.personId is "inv:<uuid>" — extract the uuid
      const revoked = await onRevokeInvitation(person.personId.replace("inv:", ""));
      if (revoked !== false) closePanel();
    } finally {
      setRevoking(false);
    }
  };

  const handleResend = async () => {
    if (!onResendInvitation) return;
    if (!(await askToConfirm("resend", person.email || null))) return;
    setResending(true);
    try {
      await onResendInvitation(person.personId.replace("inv:", ""));
    } finally {
      setResending(false);
    }
  };

  const personDepts = departments.filter((d) => person.managementDepartmentIds.includes(d.id));
  const displayName =
    person.firstName || person.lastName
      ? `${person.firstName} ${person.lastName}`.trim()
      : person.email;
  const showPermissions = Boolean(onPermissionsChange && person.orgRole === "admin");

  const labelStyle: React.CSSProperties = {
    display: "block",
    fontSize: "var(--dg-type-field-title-size)",
    fontWeight: "var(--dg-type-field-title-weight)",
    color: "var(--dg-type-field-title-color)",
    letterSpacing: "var(--dg-type-field-title-letter-spacing)",
    lineHeight: "var(--dg-type-field-title-line-height)",
    marginBottom: 6,
  };

  const errorText = (message: string | null) =>
    message ? (
      <div
        className="mt-1 text-[length:var(--dg-fs-footnote)] text-[var(--dg-color-danger-text)]"
        role="alert"
      >
        {message}
      </div>
    ) : null;
  const inputClass = (error: string | null) =>
    `dg-input w-full${error ? " !border-[var(--dg-color-danger)]" : ""}`;

  const lastActive =
    showLastActive && !isPending ? (
      <StaffPanelRow label="Last active">
        <MaybeHint
          content={person.lastSignInAt ? formatDateTimeLabel(person.lastSignInAt) : undefined}
          side="bottom"
        >
          <span>
            {person.lastSignInAt ? formatRelativeTime(person.lastSignInAt) : "Never signed in"}
          </span>
        </MaybeHint>
      </StaffPanelRow>
    ) : null;

  return createPortal(
    <>
      <div
        className={`dg-panel-overlay${closing ? " closing" : ""}`}
        onClick={handleRequestClose}
      />
      <div
        {...panelProps}
        className={`dg-panel${closing ? " closing" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label="Administrative team member detail"
      >
        <StaffPanelHeader
          name={displayName}
          avatarSeed={getDirectoryPersonAvatarSeed(person)}
          avatarColor={person.avatarColor}
          plainAvatar={isPending}
          marks={<AccessInsignia orgRole={person.orgRole} size="lg" />}
          profileHref={profileHref}
          onProfileClick={(event) => {
            // Closes with this click, behind the same unsaved-changes guard as
            // the X, rather than leaving it for the route swap to yank away.
            if (hasChanges) {
              event.preventDefault();
              handleRequestClose();
              return;
            }
            closePanel();
          }}
          onClose={handleRequestClose}
          closeLabel="Close"
        />

        <div
          style={{ flex: 1, minHeight: 0, overflowY: "auto" }}
          className="flex flex-col gap-4 px-5 pb-5"
        >
          <div>
            {isPending ? (
              <StatusCard
                aria-label="Invitation"
                icon={isExpired ? "mailExpired" : "mail"}
                title={isExpired ? "Invite expired" : "Invited, hasn't joined"}
                detail={person.email || null}
                action={
                  showResendInvitationAction || showRevokeInvitationAction ? (
                    <div className="flex shrink-0 items-center gap-1">
                      {showResendInvitationAction ? (
                        <MaybeHint content={canSendEmail ? null : OUTAGE_REASONS.sendInvitation}>
                          <Button
                            onClick={handleResend}
                            aria-label="Resend invitation"
                            disabled={resending || !canSendEmail}
                            className="dg-btn dg-btn-sm dg-btn-secondary"
                          >
                            <ButtonLoading loading={resending} spinnerSize={14}>
                              Resend
                            </ButtonLoading>
                          </Button>
                        </MaybeHint>
                      ) : null}
                      {showRevokeInvitationAction ? (
                        <Button
                          onClick={handleRevoke}
                          aria-label="Revoke invitation"
                          disabled={revoking}
                          className="dg-btn dg-btn-sm dg-btn-danger"
                        >
                          <ButtonLoading loading={revoking} spinnerSize={14}>
                            Revoke
                          </ButtonLoading>
                        </Button>
                      ) : null}
                    </div>
                  ) : null
                }
              />
            ) : null}
            <StaffPanelRows>
              {person.orgRole && (onRoleChange || !canManageManagementAccess) ? (
                <StaffPanelRow label="Access role" slot="management-access-role">
                  <InlineRoleSelect
                    orgRole={person.orgRole}
                    onChange={onRoleChange}
                    isSelf={isSelf && Boolean(onRoleChange)}
                    pendingInvitationEmail={isPending ? effectiveEmail : undefined}
                  />
                </StaffPanelRow>
              ) : null}
              {showPermissions ? (
                <StaffPanelRow label="Permissions" slot="management-permissions">
                  <PermissionCount permissions={person.adminPermissions} />
                  <MemberAccessControls
                    orgRole={person.orgRole}
                    adminPermissions={person.adminPermissions}
                    onPermissionsChange={onPermissionsChange}
                    isSelf={isSelf}
                    showRole={false}
                    permissionsAsLink
                  />
                </StaffPanelRow>
              ) : null}
              {!canManageManagementAccess && personDepts.length > 0 ? (
                <StaffPanelRow label={departmentLabel}>
                  {personDepts.map((department) => department.name).join(", ")}
                </StaffPanelRow>
              ) : null}
              {showAddToScheduleAction && onAddToSchedule ? (
                <StaffPanelRow label="Schedule" slot="management-schedule">
                  <span className="text-[var(--dg-color-text-muted)]">Not on the schedule</span>
                  <StaffPanelLinkButton onClick={() => onAddToSchedule(person)}>
                    Add to schedule
                  </StaffPanelLinkButton>
                </StaffPanelRow>
              ) : null}
              {!canManageManagementAccess ? (
                <>
                  {lastActive}
                  {person.email ? (
                    <StaffPanelRow label="Email">
                      <a
                        href={`mailto:${person.email}`}
                        className="text-[var(--dg-color-link)] no-underline hover:underline"
                      >
                        {person.email}
                      </a>
                    </StaffPanelRow>
                  ) : null}
                  {person.phone ? (
                    <StaffPanelRow label="Phone">
                      <a
                        href={`tel:${person.phone}`}
                        className="text-[var(--dg-color-link)] no-underline hover:underline"
                      >
                        {person.phone}
                      </a>
                    </StaffPanelRow>
                  ) : null}
                </>
              ) : null}
            </StaffPanelRows>
          </div>

          {/* On-schedule people never reach this panel: MembersSection routes
              them to StaffDetailPanel/StaffReadOnlyDetailPanel instead, so
              every field is editable from whichever list they're opened
              from. This panel only ever handles management-only members and
              pending invites. */}
          {canManageManagementAccess && (
            <section className="flex flex-col gap-3" aria-labelledby={`${fieldId}-details`}>
              <h3 id={`${fieldId}-details`} className="dg-type-content-group-heading m-0">
                Details
              </h3>
              <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2">
                <div>
                  <label htmlFor={`${fieldId}-first`} style={labelStyle}>
                    First name <span className="text-[var(--dg-color-danger-text)]">*</span>
                  </label>
                  <input
                    id={`${fieldId}-first`}
                    className={inputClass(fieldErrors.firstName)}
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    onBlur={() => markTouched("firstName")}
                  />
                  {errorText(fieldErrors.firstName)}
                </div>
                <div>
                  <label htmlFor={`${fieldId}-last`} style={labelStyle}>
                    Last name <span className="text-[var(--dg-color-danger-text)]">*</span>
                  </label>
                  <input
                    id={`${fieldId}-last`}
                    className={inputClass(fieldErrors.lastName)}
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    onBlur={() => markTouched("lastName")}
                  />
                  {errorText(fieldErrors.lastName)}
                </div>
                <div>
                  <label htmlFor={`${fieldId}-phone`} style={labelStyle}>
                    Phone
                  </label>
                  <input
                    id={`${fieldId}-phone`}
                    className={inputClass(fieldErrors.phone)}
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    onBlur={() => {
                      markTouched("phone");
                      if (!validatePhone(phone)) {
                        setPhone(normalizeOptionalUsPhone(phone));
                      }
                    }}
                    placeholder="Optional"
                  />
                  {errorText(fieldErrors.phone)}
                </div>
                <div>
                  <label htmlFor={`${fieldId}-email`} style={labelStyle}>
                    Email
                  </label>
                  <input
                    id={`${fieldId}-email`}
                    className={inputClass(fieldErrors.email)}
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    onBlur={() => markTouched("email")}
                    placeholder="Optional"
                    disabled={emailReadOnly}
                  />
                  {emailReadOnly && (
                    <div className="mt-1 text-[length:var(--dg-fs-footnote)] text-[var(--dg-color-text-muted)]">
                      Edit in Staff details.
                    </div>
                  )}
                  {errorText(fieldErrors.email)}
                </div>
              </div>

              {departments.length > 0 && (
                <div>
                  <span style={labelStyle}>{departmentLabel}</span>
                  <div role="group" aria-label={departmentLabel} className="flex flex-wrap gap-2">
                    {departments.map((department) => (
                      <SelectableTag
                        key={department.id}
                        selected={deptIds.includes(department.id)}
                        onClick={() => toggleDepartment(department.id)}
                      >
                        {department.name}
                      </SelectableTag>
                    ))}
                  </div>
                  {errorText(fieldErrors.managementDepartmentIds)}
                </div>
              )}
            </section>
          )}
        </div>

        {canManageManagementAccess ? (
          <StaffPanelFooter>
            <EditorActionRow
              secondaryAction={
                <Button
                  onClick={handleDismissClick}
                  disabled={saving}
                  className="dg-btn dg-btn-secondary"
                >
                  {dismissLabel}
                </Button>
              }
              primaryAction={
                <MaybeHint
                  content={
                    saving
                      ? null
                      : !currentDraft.firstName || !currentDraft.lastName
                        ? "Enter a first and last name"
                        : currentDraft.managementDepartmentIds.length === 0
                          ? `Pick ${withArticle(singularLabelNoun(departmentLabel))}`
                          : null
                  }
                >
                  <Button
                    onClick={handleSave}
                    disabled={
                      saving ||
                      !hasChanges ||
                      !currentDraft.firstName ||
                      !currentDraft.lastName ||
                      currentDraft.managementDepartmentIds.length === 0
                    }
                    className="dg-btn dg-btn-primary"
                  >
                    <ButtonLoading loading={saving} spinnerSize={16}>
                      {EDITOR_ACTION_LABELS.save}
                    </ButtonLoading>
                  </Button>
                </MaybeHint>
              }
            />
          </StaffPanelFooter>
        ) : null}

        {unsavedChangesDialog}
        {confirmDialog}
        <ScrollOverflowCue />
      </div>
    </>,
    document.body,
  );
}
