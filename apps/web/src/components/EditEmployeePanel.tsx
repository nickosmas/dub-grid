"use client";

import {
  useState,
  useCallback,
  useMemo,
  useEffect,
  useId,
  forwardRef,
  useImperativeHandle,
  useRef,
  type ReactNode,
} from "react";
import {
  Employee,
  FocusArea,
  NamedItem,
  Invitation,
  type AdminPermissions,
  type AssignableOrganizationRole,
} from "@/types";
import { Lock } from "lucide-react";
import { InviteOptionBox } from "@/components/staff/InviteOptionBox";
import {
  INVITE_ON_SAVE_LABELS,
  describeInviteOnSave,
  describeInviteOnSaveNote,
  INVITE_ON_SAVE_BUTTON_LABEL,
  type InviteOnSaveChoice,
} from "@/features/employees/client/invite-on-save";
import { Button } from "@/components/Button";
import CustomSelect from "@/components/CustomSelect";
import { useMediaQuery, MOBILE, useIsInSandbox } from "@/hooks";
import { useClientFeatureFlags } from "@/hooks/useClientFeatureFlags";
import { useStepUpAction, type StepUpRun } from "@/hooks/useStepUpAction";
import { useLatestRef } from "@/hooks/useLatestRef";
import {
  validateEmail,
  validateNotes,
  validatePhone,
  validateRequired,
} from "@/components/FormField";
import {
  normalizeOptionalStaffEmail,
  normalizeOptionalUsPhone,
  normalizeStaffName,
  normalizeStaffNotes,
} from "@dubgrid/contracts";
import { EDITOR_ACTION_LABELS, getEditorDismissLabel } from "@/components/ui/editor-action-labels";
import { EditorActionRow } from "@/components/ui/editor-action-row";
import { UnsavedChangesBar, UnsavedChangesScope } from "@/components/ui/UnsavedChangesBar";
import { satisfiesCertificationRequirement } from "@/lib/credential-requirements";
import { SelectableTag } from "@/components/ui/selectable-tag";
import { SectionNotice } from "@/components/ui/SectionNotice";
import { FirstDayField } from "@/components/staff/FirstDayField";
import { upcomingFirstDay, DEFAULT_ORGANIZATION_LABELS, singularLabelNoun } from "@dubgrid/domain";
import { formatDateKey } from "@/lib/utils";
import { PendingInvitationBanner } from "@/components/staff/PendingInvitationBanner";
import { hasSavedScheduleAssignment } from "@/components/staff/capability-state";
import {
  checkEmployeeEmailConflict,
  checkEmployeePhoneConflict,
  fetchEmployeeHasStarted,
} from "@/features/employees/client";
import {
  EMAIL_BELONGS_TO_SOMEONE_ELSE,
  PHONE_BELONGS_TO_SOMEONE_ELSE,
} from "@/lib/employee-contact-conflicts";
import { toast } from "sonner";
import { EMAIL_UNAVAILABLE_MESSAGE } from "@dubgrid/client-errors";
import { requireCredentialAssurance, updateBrowserUserEmail } from "@/features/account/client";
import { extractErrorMessage } from "@/lib/error-handling";
import { OUTAGE_REASONS } from "@/lib/feature-outage";

export interface EditEmployeePanelProps {
  employee: Employee;
  /** Needed only for the real-time duplicate-email check against other
   *  active employees' contact emails. Omit to skip that check (e.g. the
   *  self-profile embedding, which hides the email field entirely). */
  orgId?: string;
  focusAreas: FocusArea[];
  certifications: NamedItem[];
  certificationLabel?: string;
  roles: NamedItem[];
  roleLabel?: string;
  focusAreaLabel?: string;
  departments?: NamedItem[];
  departmentLabel?: string;
  /** True when the employee also holds management access (a non-empty
   *  org-membership department assignment). Lets them drop to zero focus
   *  areas — coming off the schedule — without being orphaned, since they
   *  still have management access to fall back on. */
  isManagementUser?: boolean;
  /** Hides first/last name, phone, and email — for embedding this panel
   *  somewhere those are already editable elsewhere (the self-profile page's
   *  own Account details section), so they aren't shown twice. */
  hideIdentityFields?: boolean;
  onSave: (updatedEmployee: Employee) => boolean | void | Promise<boolean | void>;
  /** Called after the primary employee save succeeds. Slideover hosts use
   *  this to dismiss after either the ordinary save or Save & send path. */
  onSaveCompleted?: () => void;
  onCancel: () => void;
  onDirtyChange?: (hasUnsavedChanges: boolean) => void;
  /** Reports whether any current form value blocks saving. Hosts using
   *  `hideActions` use this alongside dirty state to disable their own Save. */
  onSaveBlockedChange?: (isBlocked: boolean) => void;
  /** Fires whenever the real-time duplicate-email check's result changes.
   *  In `hideActions` mode the host renders its own Save button driven off
   *  `onDirtyChange` alone, which doesn't know about this or any other
   *  field-level validation state — without this, that button stays
   *  enabled while a conflict is showing, and clicking it silently no-ops
   *  (handleSave still blocks internally) instead of visibly disabling. */
  onEmailConflictChange?: (hasConflict: boolean) => void;
  onInvite?: (emp: Employee) => void;
  pendingInvitation?: Invitation;
  /** A joined person's email is theirs to change; pressing it opens why. */
  onLockedEmailPress?: () => void;
  /** The viewer is editing their own record, so the locked email points them to their profile. */
  isOwnRecord?: boolean;
  onRevoke?: (invitationId: string) => Promise<boolean> | boolean | void;
  onResend?: (invitationId: string) => Promise<boolean> | boolean | void;
  /** Offers an invite beside the email (the staff page and the People
   *  slideover). Saving with the box ticked calls `onSaveAndInvite` instead
   *  of `onSave`. */
  inviteOnSave?: {
    canInvite: boolean;
    roleOptions: { value: AssignableOrganizationRole; label: string }[];
    /** A Super Admin picks an Admin's permissions before the invite goes out. */
    canSetAdminPermissions: boolean;
    onSaveAndInvite: (
      updatedEmployee: Employee,
      invite: InviteOnSaveChoice,
      runStepUp: StepUpRun,
    ) => boolean | void | Promise<boolean | void>;
  };
  /** Reports the save button's label for a host that draws its own, such as "Save & invite". */
  onSaveLabelChange?: (label: string | undefined) => void;
  /** When true, render no Close/Save row — the host renders its own footer and
   *  drives save/dismiss through the ref handle. */
  hideActions?: boolean;
  /** Persistent page editors have no meaningful pristine Close action. */
  persistent?: boolean;
  /** Draws Personal details and Work as the page's own cards, saved together by one bar. */
  sectioned?: boolean;
  /** Drops the editor's own side padding so an embedding card owns the inner
   *  padding and the fields line up with that card's heading. */
  flushHorizontal?: boolean;
}

export interface EditEmployeePanelHandle {
  save: () => Promise<boolean>;
  requestDismiss: () => void;
  focusEmail: () => void;
}

type EditForm = {
  firstName: string;
  lastName: string;
  employmentType: NonNullable<Employee["employmentType"]>;
  certificationId: number | null;
  focusAreaIds: number[];
  roleIds: number[];
  departmentIds: number[];
  phone: string;
  email: string;
  contactNotes: string;
  /** Their first day (YYYY-MM-DD, 51g4), or empty for none. */
  firstDay: string;
};

type EditField = keyof EditForm;

const ALL_FIELDS: readonly EditField[] = [
  "firstName",
  "lastName",
  "phone",
  "email",
  "employmentType",
  "certificationId",
  "focusAreaIds",
  "roleIds",
  "departmentIds",
  "contactNotes",
  "firstDay",
];

function sameFieldValue(a: EditForm[EditField], b: EditForm[EditField]): boolean {
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((id) => b.includes(id));
  }
  return a === b;
}

function pickFields(source: EditForm, fields: readonly EditField[]): Partial<EditForm> {
  return Object.fromEntries(fields.map((field) => [field, source[field]]));
}

function buildEditForm(employee: Employee): EditForm {
  return {
    firstName: employee.firstName || "",
    lastName: employee.lastName || "",
    employmentType: employee.employmentType ?? "full_time",
    certificationId: employee.certificationId ?? null,
    focusAreaIds: employee.focusAreaIds || [],
    roleIds: employee.roleIds || [],
    departmentIds: employee.departmentIds || [],
    phone: employee.phone || "",
    email: employee.email || "",
    contactNotes: employee.contactNotes || "",
    firstDay: employee.firstDay ?? "",
  };
}

/** Sectioned, both cards share one scope, so one bar floats over them and closes off the last. */
function EditorSections({ bar, children }: { bar: ReactNode; children: ReactNode }) {
  if (!bar) return <div>{children}</div>;
  return (
    <UnsavedChangesScope>
      {children}
      {bar}
    </UnsavedChangesScope>
  );
}

const EditEmployeePanel = forwardRef<EditEmployeePanelHandle, EditEmployeePanelProps>(
  function EditEmployeePanel(
    {
      employee,
      orgId,
      focusAreas,
      certifications,
      certificationLabel = "Certification",
      roles,
      roleLabel = "Roles",
      focusAreaLabel = DEFAULT_ORGANIZATION_LABELS.focusArea,
      isManagementUser = false,
      hideIdentityFields = false,
      onSave,
      onSaveCompleted,
      onCancel,
      onDirtyChange,
      onSaveBlockedChange,
      onEmailConflictChange,
      onInvite,
      pendingInvitation,
      onLockedEmailPress,
      isOwnRecord = false,
      onRevoke,
      onResend,
      inviteOnSave,
      onSaveLabelChange,
      hideActions,
      persistent = false,
      sectioned = false,
      flushHorizontal = false,
    }: EditEmployeePanelProps,
    ref,
  ) {
    const isMobile = useMediaQuery(MOBILE);
    const isInSandbox = useIsInSandbox();
    const { email: canSendEmail } = useClientFeatureFlags();
    // Your own sign-in email is yours to change here; anyone else's is locked.
    const emailLocked = Boolean(employee.userId) && !isOwnRecord;
    // Their own email is their real sign-in, even in a test sandbox.
    const emailHeldInSandbox = isInSandbox && isOwnRecord;
    const stepUp = useStepUpAction();
    const stepUpRef = useLatestRef(stepUp);
    const identityFieldIdPrefix = useId();
    const emailInputRef = useRef<HTMLInputElement>(null);
    // Set while the "changing this email will revoke the pending invitation"
    // confirm dialog is open — holds the already-validated employee payload
    // handleSave built, so onConfirm/onCancel don't need to redo validation.
    const [form, setForm] = useState<EditForm>(() => buildEditForm(employee));
    const [hasStarted, setHasStarted] = useState<boolean | null>(null);
    const [saving, setSaving] = useState(false);

    const [touched, setTouched] = useState<Record<string, boolean>>({});
    const [emailConflict, setEmailConflict] = useState(false);
    const [phoneConflict, setPhoneConflict] = useState(false);
    // Null until the box is clicked, so it follows its default as the email changes.
    const [inviteTicked, setInviteTicked] = useState<boolean | null>(null);
    const [inviteRole, setInviteRole] = useState<AssignableOrganizationRole>("user");
    const [invitePermissions, setInvitePermissions] = useState<AdminPermissions | null>(null);
    const resetInviteChoice = useCallback(() => {
      setInviteTicked(null);
      setInviteRole("user");
      setInvitePermissions(null);
    }, []);

    // Pre-flight: flag a duplicate contact email before Save is pressed,
    // instead of only surfacing it via the unique_active_employee_email_per_org
    // constraint (or check_employee_email_belongs_to_user) after submit.
    // Debounced, and only meaningful when the email actually changed to a
    // valid, different value. Passes employee.userId so the check can tell
    // "this employee's own login email" apart from "someone else's".
    useEffect(() => {
      const trimmed = form.email.trim();
      if (
        !orgId ||
        !trimmed ||
        trimmed === (employee.email || "").trim() ||
        validateEmail(trimmed)
      ) {
        setEmailConflict(false);
        return;
      }
      let cancelled = false;
      const timer = setTimeout(() => {
        checkEmployeeEmailConflict(trimmed, orgId, employee.id)
          .then((result) => {
            if (!cancelled) {
              setEmailConflict(result.conflict);
            }
          })
          .catch((err) => {
            // Soft fail by design (advisory check, the DB constraint still
            // enforces correctness on submit) — but log it, since a silent
            // failure here (e.g. a permission or network error) looks
            // identical to "the check just doesn't work" with zero signal.
            if (!cancelled) {
              console.error("checkEmployeeEmailConflict failed", err);
              setEmailConflict(false);
            }
          });
      }, 400);
      return () => {
        cancelled = true;
        clearTimeout(timer);
      };
    }, [form.email, employee.email, employee.id, employee.userId, orgId]);

    useEffect(() => {
      onEmailConflictChange?.(emailConflict);
    }, [emailConflict, onEmailConflictChange]);

    useEffect(() => {
      const trimmed = form.phone.trim();
      const digits = trimmed.replace(/\D/g, "");
      if (
        !orgId ||
        !digits ||
        digits === (employee.phone || "").replace(/\D/g, "") ||
        validatePhone(trimmed)
      ) {
        setPhoneConflict(false);
        return;
      }
      let cancelled = false;
      const timer = setTimeout(() => {
        checkEmployeePhoneConflict(trimmed, orgId, employee.id)
          .then((result) => {
            if (!cancelled) setPhoneConflict(result.conflict);
          })
          .catch((err) => {
            if (!cancelled) {
              console.error("checkEmployeePhoneConflict failed", err);
              setPhoneConflict(false);
            }
          });
      }, 400);
      return () => {
        cancelled = true;
        clearTimeout(timer);
      };
    }, [form.phone, employee.phone, employee.id, orgId]);

    // The email is the login email, so a linked account cannot be left without one.
    const validateStaffEmail = useCallback(
      (value: string) =>
        employee.userId && !value.trim()
          ? "An account needs an email to sign in with."
          : validateEmail(value),
      [employee.userId],
    );

    const fieldErrors = useMemo(
      () => ({
        firstName: touched.firstName ? validateRequired(form.firstName, "First name") : null,
        lastName: touched.lastName ? validateRequired(form.lastName, "Last name") : null,
        focusAreaIds:
          touched.focusAreaIds && form.focusAreaIds.length === 0 && !isManagementUser
            ? `At least one ${singularLabelNoun(focusAreaLabel)} is required`
            : null,
        email: touched.email ? validateStaffEmail(form.email) : null,
        phone: touched.phone ? validatePhone(form.phone) : null,
        contactNotes: touched.contactNotes ? validateNotes(form.contactNotes) : null,
      }),
      [form, touched, focusAreaLabel, isManagementUser, validateStaffEmail],
    );

    const markTouched = useCallback((field: string) => {
      setTouched((prev) => (prev[field] ? prev : { ...prev, [field]: true }));
    }, []);

    // Editing in place outlives a background refetch, which hands back the same
    // record as a new object: only a real change replaces what's being typed.
    // A new version of the same record keeps every field still being edited, so
    // a change made elsewhere on the page leaves the draft alone.
    const loadedEmployeeRef = useRef(employee);
    // Set while a save from this editor is on its way: every field takes the saved values.
    const savedHereRef = useRef(false);
    useEffect(() => {
      const previous = loadedEmployeeRef.current;
      loadedEmployeeRef.current = employee;
      const sameRecord = previous.id === employee.id;
      if (persistent && sameRecord && previous.version === employee.version) return;
      const savedHere = savedHereRef.current;
      savedHereRef.current = false;
      if (persistent && sameRecord && !savedHere) {
        const before = buildEditForm(previous);
        const after = buildEditForm(employee);
        setForm((current) => ({
          ...after,
          ...pickFields(
            current,
            ALL_FIELDS.filter((field) => !sameFieldValue(current[field], before[field])),
          ),
        }));
        return;
      }
      setForm(buildEditForm(employee));
      setTouched({});
      resetInviteChoice();
    }, [employee, persistent, resetInviteChoice]);

    // A first day can still be given to someone Active who hasn't worked a shift yet.
    const mayStillStart = Boolean(orgId) && employee.status === "active" && !employee.firstDay;
    useEffect(() => {
      if (!mayStillStart || !orgId) {
        setHasStarted(null);
        return;
      }
      let cancelled = false;
      fetchEmployeeHasStarted(orgId, employee.id)
        .then((started) => {
          if (!cancelled) setHasStarted(started);
        })
        .catch(() => {
          if (!cancelled) setHasStarted(true);
        });
      return () => {
        cancelled = true;
      };
    }, [mayStillStart, orgId, employee.id]);

    const isModified = useMemo(() => {
      return (
        (form.firstName || "") !== (employee.firstName || "") ||
        (form.lastName || "") !== (employee.lastName || "") ||
        form.employmentType !== (employee.employmentType ?? "full_time") ||
        form.certificationId !== employee.certificationId ||
        (form.phone || "") !== (employee.phone || "") ||
        (form.email || "") !== (employee.email || "") ||
        (form.contactNotes || "") !== (employee.contactNotes || "") ||
        form.firstDay !== (employee.firstDay ?? "") ||
        form.focusAreaIds.length !== employee.focusAreaIds.length ||
        form.focusAreaIds.some((id) => !employee.focusAreaIds.includes(id)) ||
        form.roleIds.length !== employee.roleIds.length ||
        form.roleIds.some((id) => !employee.roleIds.includes(id)) ||
        form.departmentIds.length !== employee.departmentIds.length ||
        form.departmentIds.some((id) => !employee.departmentIds.includes(id))
      );
    }, [form, employee]);

    const isSaveBlocked = useMemo(
      () =>
        Boolean(
          !form.firstName.trim() ||
          !form.lastName.trim() ||
          (form.focusAreaIds.length === 0 && !isManagementUser) ||
          validateRequired(form.firstName, "First name") ||
          validateRequired(form.lastName, "Last name") ||
          validateStaffEmail(form.email) ||
          validatePhone(form.phone) ||
          validateNotes(form.contactNotes) ||
          emailConflict ||
          phoneConflict,
        ),
      [form, isManagementUser, emailConflict, phoneConflict, validateStaffEmail],
    );

    useEffect(() => {
      onSaveBlockedChange?.(isSaveBlocked);
    }, [isSaveBlocked, onSaveBlockedChange]);

    const inviteOption =
      inviteOnSave && !hideIdentityFields && !emailConflict
        ? describeInviteOnSave({
            hasAccount: Boolean(employee.userId),
            savedEmail: employee.email || "",
            typedEmail: form.email,
            pendingInvitationEmail: pendingInvitation?.email ?? null,
            canInvite: inviteOnSave.canInvite,
            inSandbox: isInSandbox,
          })
        : null;
    const sendingInvite = Boolean(
      canSendEmail && inviteOption && (inviteTicked ?? inviteOption.defaultChecked),
    );
    // Only an invite renames the host's save button; otherwise each host keeps its own wording.
    const saveLabel = sendingInvite ? INVITE_ON_SAVE_BUTTON_LABEL : undefined;

    // Ticking the invite on an unchanged record is still something to save.
    const hasSomethingToSave = isModified || sendingInvite;

    useEffect(() => {
      onDirtyChange?.(hasSomethingToSave);
    }, [hasSomethingToSave, onDirtyChange]);

    useEffect(() => {
      onSaveLabelChange?.(saveLabel);
    }, [saveLabel, onSaveLabelChange]);

    const buildInvite = useCallback(
      (): InviteOnSaveChoice | null =>
        inviteOnSave && inviteOption && sendingInvite
          ? inviteOption.kind === "reinvite" && pendingInvitation
            ? { kind: "reinvite", replacing: pendingInvitation }
            : {
                kind: "invite",
                role: inviteRole,
                ...(inviteOnSave.canSetAdminPermissions &&
                inviteRole === "admin" &&
                invitePermissions
                  ? { adminPermissions: invitePermissions }
                  : {}),
              }
          : null,
      [inviteOnSave, inviteOption, sendingInvite, pendingInvitation, inviteRole, invitePermissions],
    );

    const submitEmployee = useCallback(
      async (nextEmployee: Employee, invite: InviteOnSaveChoice | null): Promise<boolean> => {
        savedHereRef.current = true;
        try {
          const saved =
            (await (invite && inviteOnSave
              ? inviteOnSave.onSaveAndInvite(nextEmployee, invite, stepUpRef.current.run)
              : onSave(nextEmployee))) !== false;
          if (!saved) savedHereRef.current = false;
          return saved;
        } catch (err) {
          savedHereRef.current = false;
          throw err;
        }
      },
      [inviteOnSave, onSave, stepUpRef],
    );

    // Your own sign-in email changes the way your profile changes it: after you
    // confirm it's you, both addresses get a link, and it changes once both
    // confirm. The staff record keeps the current email until then.
    const saveOwnLoginEmailChange = useCallback(
      async (nextEmployee: Employee, nextEmail: string): Promise<boolean> => {
        const current = buildEditForm(employee);
        const otherFieldsChanged = ALL_FIELDS.some(
          (field) => field !== "email" && !sameFieldValue(form[field], current[field]),
        );
        let otherFieldsSaved = false;
        let finished = false;
        const completed = await stepUpRef.current.run(async (accessToken) => {
          await requireCredentialAssurance(accessToken);
          if (otherFieldsChanged) {
            const saved = await submitEmployee({ ...nextEmployee, email: employee.email }, null);
            if (!saved) return;
            otherFieldsSaved = true;
          }
          try {
            await updateBrowserUserEmail(nextEmail);
          } catch (err) {
            toast.error(
              otherFieldsSaved
                ? extractErrorMessage(err, "") === EMAIL_UNAVAILABLE_MESSAGE
                  ? "Your other changes were saved, but we can't use that email. Try a different one."
                  : "Your other changes were saved, but we couldn't change your email. Try again."
                : extractErrorMessage(err, "Couldn't change your email. Try again."),
            );
            return;
          }
          finished = true;
        });
        if (!completed || !finished) return false;
        toast.success(
          "We emailed a link to your current address and your new one. Your email changes once you confirm both.",
        );
        onSaveCompleted?.();
        return true;
      },
      [employee, form, stepUpRef, submitEmployee, onSaveCompleted],
    );

    const handleSave = useCallback(async (): Promise<boolean> => {
      if (
        !form.firstName.trim() ||
        !form.lastName.trim() ||
        (form.focusAreaIds.length === 0 && !isManagementUser)
      ) {
        setTouched({
          firstName: true,
          lastName: true,
          focusAreaIds: true,
          email: true,
          phone: true,
        });
        return false;
      }
      if (
        validateRequired(form.firstName, "First name") ||
        validateRequired(form.lastName, "Last name") ||
        validateStaffEmail(form.email) ||
        validatePhone(form.phone) ||
        validateNotes(form.contactNotes) ||
        emailConflict ||
        phoneConflict
      ) {
        setTouched({
          firstName: true,
          lastName: true,
          focusAreaIds: true,
          email: true,
          phone: true,
          contactNotes: true,
        });
        return false;
      }
      const nextEmployee: Employee = {
        ...employee,
        firstName: normalizeStaffName(form.firstName),
        lastName: normalizeStaffName(form.lastName),
        employmentType: form.employmentType,
        certificationId: form.certificationId,
        focusAreaIds: form.focusAreaIds,
        roleIds: form.roleIds,
        departmentIds: form.departmentIds,
        phone: normalizeOptionalUsPhone(form.phone),
        email: normalizeOptionalStaffEmail(form.email),
        contactNotes: normalizeStaffNotes(form.contactNotes),
        firstDay: form.firstDay || null,
      };

      const nextLoginEmail = nextEmployee.email ?? "";
      if (
        isOwnRecord &&
        employee.userId &&
        nextLoginEmail.toLowerCase() !== (employee.email ?? "").trim().toLowerCase()
      ) {
        return saveOwnLoginEmailChange(nextEmployee, nextLoginEmail);
      }

      const invite = buildInvite();

      const saved = await submitEmployee(nextEmployee, invite);
      if (!saved) return false;
      onSaveCompleted?.();
      return true;
    }, [
      form,
      employee,
      isOwnRecord,
      saveOwnLoginEmailChange,
      onSaveCompleted,
      validateStaffEmail,
      isManagementUser,
      emailConflict,
      phoneConflict,
      buildInvite,
      submitEmployee,
    ]);

    const discardDraft = useCallback(() => {
      setForm(buildEditForm(employee));
      setTouched({});
      resetInviteChoice();
    }, [employee, resetInviteChoice]);

    const handleDismiss = useCallback(() => {
      if (isModified) {
        discardDraft();
        return;
      }

      onCancel();
    }, [discardDraft, isModified, onCancel]);

    useImperativeHandle(
      ref,
      () => ({
        save: handleSave,
        requestDismiss: handleDismiss,
        focusEmail: () => emailInputRef.current?.focus(),
      }),
      [handleSave, handleDismiss],
    );

    const toggleRole = useCallback(
      (roleId: number) =>
        setForm((p) => ({
          ...p,
          roleIds: p.roleIds.includes(roleId)
            ? p.roleIds.filter((id) => id !== roleId)
            : [...p.roleIds, roleId],
        })),
      [],
    );

    // Recomputed from props and form state on every render, so it answers to a
    // change of either the selected certification or the org's role config.
    const isRoleBlocked = useCallback(
      (roleId: number) => {
        const role = roles.find((r) => r.id === roleId);
        if (!role) return false;
        return !satisfiesCertificationRequirement({
          heldIds: [form.certificationId ?? null],
          requiredIds: role.requiredCertificationIds ?? [],
        });
      },
      [roles, form.certificationId],
    );

    const toggleFocusArea = useCallback(
      (focusAreaId: number) =>
        setForm((p) => ({
          ...p,
          focusAreaIds: p.focusAreaIds.includes(focusAreaId)
            ? p.focusAreaIds.filter((id) => id !== focusAreaId)
            : [...p.focusAreaIds, focusAreaId],
        })),
      [],
    );

    // Only someone with management access can come off the schedule. For anyone
    // else the focus areas are the whole staff record, so an empty set is the
    // required-field error on the field itself rather than a consequence.
    const assignmentNotices = useMemo(() => {
      const notices: string[] = [];
      if (isManagementUser && form.focusAreaIds.length === 0) {
        notices.push(
          isOwnRecord
            ? "Saving now removes you from the schedule. You'll stay on your administrative teams."
            : "Saving now removes them from the schedule. They'll stay on their administrative teams.",
        );
      }
      return notices;
    }, [isManagementUser, form.focusAreaIds.length]);
    // A management user can draft removal from the schedule and still reverse it
    // before saving. Once the saved record no longer has a focus-area assignment,
    // the entire schedule-only section must disappear on every editor surface.
    const showScheduleAssignments = !isManagementUser || hasSavedScheduleAssignment(employee);

    const fieldLabel: React.CSSProperties = {
      fontSize: "var(--dg-type-field-title-size)",
      fontWeight: "var(--dg-type-field-title-weight)",
      color: "var(--dg-type-field-title-color)",
      letterSpacing: "var(--dg-type-field-title-letter-spacing)",
      lineHeight: "var(--dg-type-field-title-line-height)",
      display: "block",
      marginBottom: 6,
    };

    const canEdit = employee.status === "active" || employee.status === "inactive";
    const readOnly = !canEdit;
    const sidePadding = flushHorizontal ? "0" : isMobile ? "16px" : "24px";
    // Flush inside a card's side padding, the footer reaches out to the card's edges.
    const footerSidePadding = flushHorizontal ? "var(--dg-card-padding-x)" : sidePadding;

    // Employment and notes are work facts and sit under Work. With no Work section,
    // or embedded in a Work card of its own (your profile), they stay up top.
    const workHoldsProfileFields = showScheduleAssignments && !hideIdentityFields;

    const saveSections = async () => {
      setSaving(true);
      try {
        await handleSave();
      } finally {
        setSaving(false);
      }
    };

    const pairGrid: React.CSSProperties = {
      display: "grid",
      gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr",
      gap: sectioned ? 16 : 12,
      alignItems: "start",
    };
    const pillGroup: React.CSSProperties = { display: "flex", flexWrap: "wrap", gap: 8 };

    const employmentField = (
      <div style={{ minWidth: 0 }}>
        <label htmlFor={`${identityFieldIdPrefix}-employment`} style={fieldLabel}>
          Employment
        </label>
        <CustomSelect
          id={`${identityFieldIdPrefix}-employment`}
          ariaLabel={`Employment, ${form.employmentType === "part_time" ? "Part-time" : "Full-time"}`}
          value={form.employmentType}
          options={[
            { value: "full_time", label: "Full-time" },
            { value: "part_time", label: "Part-time" },
          ]}
          onChange={(v) =>
            setForm((p) => ({
              ...p,
              employmentType: v === "part_time" ? "part_time" : "full_time",
            }))
          }
          disabled={readOnly}
          style={{ width: "100%" }}
        />
      </div>
    );
    // Here only while it's ahead, or for someone who hasn't worked a shift yet.
    const firstDayField =
      upcomingFirstDay(employee, formatDateKey(new Date())) ||
      (mayStillStart && hasStarted === false && !readOnly) ? (
        <FirstDayField
          value={form.firstDay}
          onChange={(firstDay) => setForm((p) => ({ ...p, firstDay }))}
          labelStyle={fieldLabel}
          disabled={readOnly}
          placeholder="Set first day"
        />
      ) : null;
    const notesField = (
      <div>
        <label htmlFor={`${identityFieldIdPrefix}-notes`} style={fieldLabel}>
          Internal notes
        </label>
        <textarea
          id={`${identityFieldIdPrefix}-notes`}
          className="dg-input"
          value={form.contactNotes}
          onChange={(e) => setForm((p) => ({ ...p, contactNotes: e.target.value }))}
          onBlur={() => markTouched("contactNotes")}
          placeholder="Preferences, availability, etc."
          rows={2}
          style={{
            resize: "vertical",
            minHeight: 64,
          }}
          readOnly={readOnly}
        />
        {fieldErrors.contactNotes && (
          <div
            style={{
              fontSize: "var(--dg-fs-footnote)",
              color: "var(--dg-color-danger-text)",
              marginTop: 4,
            }}
            role="alert"
          >
            {fieldErrors.contactNotes}
          </div>
        )}
      </div>
    );
    const profileFields = (
      <>
        {showScheduleAssignments ? (
          <div style={pairGrid}>
            {employmentField}
            {firstDayField}
          </div>
        ) : null}
        {notesField}
      </>
    );

    const certificationName =
      certifications.find((item) => item.id === form.certificationId)?.name ?? "None";
    const certificationField = (
      <div style={{ minWidth: 0 }}>
        <label htmlFor={`${identityFieldIdPrefix}-certification`} style={fieldLabel}>
          {certificationLabel}
        </label>
        <CustomSelect
          id={`${identityFieldIdPrefix}-certification`}
          ariaLabel={`${certificationLabel}, ${certificationName}`}
          value={form.certificationId != null ? String(form.certificationId) : ""}
          options={[
            { value: "", label: "None" },
            ...certifications.map((d) => ({
              value: String(d.id),
              label: d.name,
            })),
          ]}
          onChange={(v) =>
            setForm((p) => ({
              ...p,
              certificationId: v ? Number(v) : null,
            }))
          }
          disabled={readOnly}
          style={{ width: "100%" }}
        />
      </div>
    );
    const focusAreasField = (
      <div>
        <span style={fieldLabel}>
          {focusAreaLabel}
          {!isManagementUser && <span style={{ color: "var(--dg-color-danger-text)" }}> *</span>}
        </span>
        <div role="group" aria-label={focusAreaLabel} style={pillGroup}>
          {focusAreas.map((focusArea) => (
            <SelectableTag
              key={focusArea.id}
              selected={form.focusAreaIds.includes(focusArea.id)}
              onClick={() => {
                toggleFocusArea(focusArea.id);
                markTouched("focusAreaIds");
              }}
              disabled={readOnly}
            >
              {focusArea.name}
            </SelectableTag>
          ))}
        </div>
        {fieldErrors.focusAreaIds && (
          <div
            style={{
              fontSize: "var(--dg-fs-footnote)",
              color: "var(--dg-color-danger-text)",
              marginTop: 4,
            }}
            role="alert"
          >
            {fieldErrors.focusAreaIds}
          </div>
        )}
      </div>
    );
    const rolesField = (
      <div>
        <span style={fieldLabel}>{roleLabel}</span>
        <div role="group" aria-label={roleLabel} style={pillGroup}>
          {roles
            .filter((role) => form.roleIds.includes(role.id) || !isRoleBlocked(role.id))
            .map((role) => (
              <SelectableTag
                key={role.id}
                selected={form.roleIds.includes(role.id)}
                onClick={() => toggleRole(role.id)}
                disabled={readOnly}
              >
                {role.name}
              </SelectableTag>
            ))}
        </div>
      </div>
    );

    const workFields = (
      <>
        <SectionNotice messages={assignmentNotices} />
        {focusAreasField}
        {sectioned ? (
          <>
            {rolesField}
            <div style={pairGrid}>
              {certificationField}
              {employmentField}
              {firstDayField}
            </div>
            {notesField}
          </>
        ) : (
          <>
            {certificationField}
            {rolesField}
            {workHoldsProfileFields ? profileFields : null}
          </>
        )}
      </>
    );

    return (
      <>
        <div
          style={{
            padding: isMobile ? `16px ${sidePadding} 0` : `0 ${sidePadding}`,
          }}
        >
          {/* A removed employee's record is read-only, not disabled: every field
              below already carries its own `readOnly`/`disabled`, so dimming the
              whole card only made the record look broken and blocked selecting
              text out of it. */}
          <EditorSections
            bar={
              sectioned ? (
                <UnsavedChangesBar
                  dirty={hasSomethingToSave}
                  saveDisabled={isSaveBlocked}
                  saving={saving}
                  saveLabel={saveLabel}
                  onDiscard={discardDraft}
                  onSave={() => void saveSections()}
                />
              ) : null
            }
          >
            <div
              className={sectioned ? "dg-card" : undefined}
              style={
                sectioned
                  ? undefined
                  : {
                      paddingTop: hideIdentityFields ? 0 : 20,
                      paddingBottom: workHoldsProfileFields ? 24 : 20,
                    }
              }
            >
              {sectioned ? (
                <div className="dg-card-header">
                  <div className="dg-card-title">Personal details</div>
                </div>
              ) : hideIdentityFields ? null : (
                <div className="dg-type-content-group-heading" style={{ marginBottom: 8 }}>
                  Details
                </div>
              )}
              <div
                className={sectioned ? "dg-card-body" : undefined}
                style={{ display: "flex", flexDirection: "column", gap: 16 }}
              >
                {!hideIdentityFields && (
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr",
                      gap: sectioned ? 16 : 12,
                    }}
                  >
                    <div>
                      <label htmlFor={`${identityFieldIdPrefix}-first-name`} style={fieldLabel}>
                        First name <span style={{ color: "var(--dg-color-danger-text)" }}>*</span>
                      </label>
                      <input
                        id={`${identityFieldIdPrefix}-first-name`}
                        name="staff-first-name"
                        autoComplete="section-staff-editor given-name"
                        className="dg-input"
                        value={form.firstName}
                        onChange={(e) => setForm((p) => ({ ...p, firstName: e.target.value }))}
                        onBlur={() => markTouched("firstName")}
                        placeholder="e.g. Maria"
                        readOnly={readOnly}
                        style={
                          fieldErrors.firstName
                            ? { borderColor: "var(--dg-color-danger)" }
                            : undefined
                        }
                      />
                      {fieldErrors.firstName && (
                        <div
                          style={{
                            fontSize: "var(--dg-fs-footnote)",
                            color: "var(--dg-color-danger-text)",
                            marginTop: 4,
                          }}
                          role="alert"
                        >
                          {fieldErrors.firstName}
                        </div>
                      )}
                    </div>
                    <div>
                      <label htmlFor={`${identityFieldIdPrefix}-last-name`} style={fieldLabel}>
                        Last name <span style={{ color: "var(--dg-color-danger-text)" }}>*</span>
                      </label>
                      <input
                        id={`${identityFieldIdPrefix}-last-name`}
                        name="staff-last-name"
                        autoComplete="section-staff-editor family-name"
                        className="dg-input"
                        value={form.lastName}
                        onChange={(e) => setForm((p) => ({ ...p, lastName: e.target.value }))}
                        onBlur={() => markTouched("lastName")}
                        placeholder="e.g. Garcia"
                        readOnly={readOnly}
                        style={
                          fieldErrors.lastName
                            ? { borderColor: "var(--dg-color-danger)" }
                            : undefined
                        }
                      />
                      {fieldErrors.lastName && (
                        <div
                          style={{
                            fontSize: "var(--dg-fs-footnote)",
                            color: "var(--dg-color-danger-text)",
                            marginTop: 4,
                          }}
                          role="alert"
                        >
                          {fieldErrors.lastName}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {!hideIdentityFields && (
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr",
                      gap: sectioned ? 16 : 12,
                    }}
                  >
                    <div>
                      <label htmlFor={`${identityFieldIdPrefix}-phone`} style={fieldLabel}>
                        Phone
                      </label>
                      <input
                        id={`${identityFieldIdPrefix}-phone`}
                        name="staff-phone"
                        autoComplete="section-staff-editor tel"
                        className="dg-input"
                        type="tel"
                        value={form.phone}
                        onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                        onBlur={() => markTouched("phone")}
                        onBlurCapture={() => {
                          if (!validatePhone(form.phone)) {
                            setForm((p) => ({
                              ...p,
                              phone: normalizeOptionalUsPhone(p.phone),
                            }));
                          }
                        }}
                        placeholder="(415) 555-0100"
                        readOnly={readOnly}
                        style={
                          fieldErrors.phone ? { borderColor: "var(--dg-color-danger)" } : undefined
                        }
                      />
                      {fieldErrors.phone && (
                        <div
                          style={{
                            fontSize: "var(--dg-fs-footnote)",
                            color: "var(--dg-color-danger-text)",
                            marginTop: 4,
                          }}
                          role="alert"
                        >
                          {fieldErrors.phone}
                        </div>
                      )}
                      {!fieldErrors.phone && phoneConflict && (
                        <div
                          style={{
                            fontSize: "var(--dg-fs-footnote)",
                            color: "var(--dg-color-danger-text)",
                            marginTop: 4,
                          }}
                          role="alert"
                        >
                          {PHONE_BELONGS_TO_SOMEONE_ELSE}
                        </div>
                      )}
                    </div>
                    <div>
                      <label htmlFor={`${identityFieldIdPrefix}-email`} style={fieldLabel}>
                        Email
                      </label>
                      {emailLocked && !readOnly ? (
                        <button
                          type="button"
                          id={`${identityFieldIdPrefix}-email`}
                          aria-label={`Email, ${form.email}, locked`}
                          aria-haspopup="dialog"
                          onClick={onLockedEmailPress}
                          className="dg-input flex cursor-pointer items-center justify-between gap-2 text-left hover:border-[var(--dg-color-border-strong)]"
                        >
                          <span className="min-w-0 truncate text-[var(--dg-color-text-muted)]">
                            {form.email}
                          </span>
                          <Lock
                            size={15}
                            aria-hidden="true"
                            className="shrink-0 text-[var(--dg-color-text-subtle)]"
                          />
                        </button>
                      ) : (
                        <input
                          ref={emailInputRef}
                          id={`${identityFieldIdPrefix}-email`}
                          name="staff-email"
                          autoComplete="section-staff-editor email"
                          className="dg-input"
                          type="email"
                          value={form.email}
                          onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                          onBlur={() => markTouched("email")}
                          placeholder="name@example.com"
                          readOnly={readOnly || emailHeldInSandbox}
                          style={
                            fieldErrors.email
                              ? { borderColor: "var(--dg-color-danger)" }
                              : undefined
                          }
                        />
                      )}
                      {emailHeldInSandbox && !readOnly && (
                        <p className="dg-card-description mt-1">
                          Exit Practice Mode to change this.
                        </p>
                      )}
                      {fieldErrors.email && (
                        <div
                          style={{
                            fontSize: "var(--dg-fs-footnote)",
                            color: "var(--dg-color-danger-text)",
                            marginTop: 4,
                          }}
                          role="alert"
                        >
                          {fieldErrors.email}
                        </div>
                      )}
                      {!fieldErrors.email && emailConflict && (
                        <div
                          style={{
                            fontSize: "var(--dg-fs-footnote)",
                            color: "var(--dg-color-danger-text)",
                            marginTop: 4,
                          }}
                          role="alert"
                        >
                          {EMAIL_BELONGS_TO_SOMEONE_ELSE}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {inviteOption && inviteOnSave ? (
                  <InviteOptionBox
                    label={INVITE_ON_SAVE_LABELS[inviteOption.kind]}
                    checked={sendingInvite}
                    onCheckedChange={setInviteTicked}
                    role={
                      inviteOption.kind === "invite"
                        ? {
                            value: inviteRole,
                            options: inviteOnSave.roleOptions,
                            onChange: setInviteRole,
                          }
                        : undefined
                    }
                    permissions={
                      inviteOption.kind === "invite" &&
                      inviteOnSave.canSetAdminPermissions &&
                      inviteRole === "admin"
                        ? { value: invitePermissions, onChange: setInvitePermissions }
                        : undefined
                    }
                    note={
                      canSendEmail
                        ? describeInviteOnSaveNote(
                            inviteOption.kind,
                            sendingInvite,
                            pendingInvitation?.email ?? "",
                          )
                        : OUTAGE_REASONS.sendInvitation
                    }
                    disabled={readOnly || !canSendEmail}
                  />
                ) : null}

                {!workHoldsProfileFields && profileFields}
              </div>
            </div>

            {showScheduleAssignments && (
              <div
                className={sectioned ? "dg-card" : undefined}
                style={
                  sectioned
                    ? undefined
                    : {
                        borderTop: hideIdentityFields
                          ? "1px solid var(--dg-color-border-light)"
                          : undefined,
                        paddingTop: hideIdentityFields ? 20 : 0,
                        paddingBottom: 20,
                      }
                }
              >
                {sectioned ? (
                  <div className="dg-card-header">
                    <div className="dg-card-title">Work</div>
                  </div>
                ) : hideIdentityFields ? null : (
                  <div className="dg-type-content-group-heading" style={{ marginBottom: 8 }}>
                    Work
                  </div>
                )}
                <div
                  className={sectioned ? "dg-card-body" : undefined}
                  style={{ display: "flex", flexDirection: "column", gap: 16 }}
                >
                  {workFields}
                </div>
              </div>
            )}
          </EditorSections>

          {/* ── Invite status ── */}
          {canEdit &&
            !employee.userId &&
            employee.email &&
            ((pendingInvitation && onRevoke) || onInvite) && (
              <div
                style={{
                  borderTop: "1px solid var(--dg-color-border-light)",
                  paddingTop: 16,
                  paddingBottom: 4,
                }}
              >
                {pendingInvitation && onRevoke ? (
                  <PendingInvitationBanner
                    pendingInvitation={pendingInvitation}
                    onReinvite={onResend ? () => onResend(pendingInvitation.id) : undefined}
                    onRevoke={onRevoke}
                    isInSandbox={isInSandbox}
                  />
                ) : onInvite ? (
                  <Button
                    onClick={() => onInvite(employee)}
                    className="dg-btn dg-btn-ghost"
                    style={{
                      color: "var(--dg-color-link)",
                      fontSize: "var(--dg-fs-caption)",
                      padding: "6px 10px",
                      width: "100%",
                      justifyContent: "center",
                      border: "1px dashed var(--dg-color-brand-border)",
                      borderRadius: "var(--dg-btn-radius)",
                    }}
                  >
                    <svg
                      width="13"
                      height="13"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
                      <polyline points="22,6 12,13 2,6" />
                    </svg>
                    Send invitation
                  </Button>
                ) : null}
              </div>
            )}

          {/* ── Actions ── */}
          {!hideActions && (
            <div
              className="dg-footer-bar"
              style={
                {
                  "--dg-footer-bar-px": footerSidePadding,
                  margin: `0 calc(-1 * ${footerSidePadding})`,
                  display: "flex",
                  flexDirection: "column",
                  gap: 12,
                } as React.CSSProperties
              }
            >
              {/* Primary actions */}
              {canEdit && (
                <EditorActionRow
                  secondaryAction={
                    !persistent || isModified ? (
                      <Button onClick={handleDismiss} className="dg-btn dg-btn-secondary">
                        {getEditorDismissLabel({ hasUnsavedChanges: isModified })}
                      </Button>
                    ) : undefined
                  }
                  primaryAction={
                    <Button
                      onClick={handleSave}
                      disabled={!hasSomethingToSave || isSaveBlocked}
                      className="dg-btn dg-btn-primary"
                    >
                      {saveLabel ?? EDITOR_ACTION_LABELS.save}
                    </Button>
                  }
                />
              )}
              {!canEdit && (
                <EditorActionRow
                  secondaryAction={
                    <Button onClick={onCancel} className="dg-btn dg-btn-secondary">
                      {EDITOR_ACTION_LABELS.close}
                    </Button>
                  }
                />
              )}
            </div>
          )}
        </div>
        {stepUp.dialog}
      </>
    );
  },
);

export default EditEmployeePanel;
