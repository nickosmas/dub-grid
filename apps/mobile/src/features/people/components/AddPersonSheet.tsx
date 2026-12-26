import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  getOptionalStaffEmailError,
  getStaffNameError,
  normalizeOptionalStaffEmail,
  normalizeStaffName,
} from "@dubgrid/contracts";
import { getMobileEditorDismissLabel } from "@dubgrid/design-tokens";
import {
  FIRST_DAY_FIELD_HINT,
  PLANNED_START_MAX_DAYS,
  type AdminPermissions,
  DEFAULT_ORGANIZATION_LABELS,
} from "@dubgrid/domain";
import { addDaysToIsoDate, getIsoDateInTimeZone } from "@dubgrid/schedule-core";
import {
  BottomSheetModal,
  SheetActions,
  SheetHeader,
} from "../../../shared/components/BottomSheetModal";
import { Button } from "../../../shared/components/Button";
import { ConfirmationModal } from "../../../shared/components/ConfirmationModal";
import { InlineError } from "../../../shared/components/InlineError";
import { StatusBanner } from "../../../shared/components/StatusBanner";
import {
  checkMobilePersonContact,
  createMobilePerson,
  createMobilePersonInvitation,
  parseMobileContactConflict,
  parseMobileStaffFieldErrors,
  type MobileStaffField,
} from "../../../shared/lib/api";
import { getClientFriendlyErrorMessage } from "../../../shared/lib/errors";
import { singularLabelNoun } from "../../../shared/lib/labels";
import { useToast } from "../../../shared/providers/ToastProvider";
import { useMobileContentState } from "../../../shared/hooks/useMobileContentState";
import { useUnsavedChangesGuard } from "../../../shared/hooks/useUnsavedChangesGuard";
import { PersonFormSkeleton } from "./PersonFormSkeleton";
import { ReturnDateField } from "./ReturnDatePicker";
import { EMAIL_CONFLICT_MESSAGES } from "../lib/contactConflicts";
import { useAccessToken } from "../../auth/hooks/useAccessToken";
import { useBootstrap } from "../../auth/hooks/useBootstrap";
import {
  ProfileChoiceGroup,
  ProfileList,
  ProfilePanel,
  ProfileSection,
  ProfileSwitchRow,
  ProfileTextInput,
} from "../../profile/components/ProfilePrimitives";
import { InvitePermissionsRow } from "./InvitePermissionsRow";
import { OrgRoleChoice } from "./OrgRoleChoice";
import type { OrgRole } from "./OrgRoleSheet";

/**
 * Add a scheduled staff member. A sheet, like the management invitation next
 * to it, so the two kinds of person are added the same way: the pushed page
 * this used to be made one flow leave the roster and the other stay on it.
 */
export function AddPersonSheet({
  visible,
  onDismiss,
}: {
  visible: boolean;
  onDismiss: () => void;
}) {
  const accessToken = useAccessToken();
  const { pushToast } = useToast();
  const queryClient = useQueryClient();
  const bootstrapQuery = useBootstrap(accessToken);
  // Bootstrap is usually warm here — the tab that got you to this form already
  // read it — so the placeholder only paints if the wait is long enough to be
  // worth acknowledging. Routed through the shared content state, like every
  // other screen, so a failed bootstrap is a state of its own rather than
  // falling through to the form.
  const contentState = useMobileContentState({
    hasData: Boolean(bootstrapQuery.data),
    isLoading: bootstrapQuery.isLoading,
    error: bootstrapQuery.error,
  });

  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [employmentType, setEmploymentType] = useState<"full_time" | "part_time">("full_time");
  const [certificationId, setCertificationId] = useState<number | null>(null);
  const [focusAreaIds, setFocusAreaIds] = useState<number[]>([]);
  const [firstDay, setFirstDay] = useState<string | null>(null);
  const [invite, setInvite] = useState(true);
  const [orgRole, setOrgRole] = useState<OrgRole>("user");
  const [adminPermissions, setAdminPermissions] = useState<AdminPermissions | null>(null);
  const [focusedField, setFocusedField] = useState<"firstName" | "lastName" | "email" | null>(null);
  /**
   * Field errors only the server can find, chiefly a duplicate email. Kept apart
   * from the format checks below so the two can't overwrite each other, and so
   * Save has one place to look before it opens.
   */
  const [serverFieldErrors, setServerFieldErrors] = useState<
    Partial<Record<MobileStaffField, string>>
  >({});
  const [createError, setCreateError] = useState<string | null>(null);
  const [wasVisible, setWasVisible] = useState(visible);

  // Cleared on each open rather than on close, so the fields are never seen
  // emptying themselves as the sheet slides away.
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) resetDraft();
  }

  // Anything typed or picked counts: this form starts empty, so any departure
  // from that is work the user did.
  const hasUnsavedChanges =
    firstName.trim() !== "" ||
    lastName.trim() !== "" ||
    email.trim() !== "" ||
    employmentType !== "full_time" ||
    certificationId !== null ||
    focusAreaIds.length > 0 ||
    firstDay !== null ||
    !invite ||
    orgRole !== "user" ||
    adminPermissions !== null;

  const focusAreaLabel =
    bootstrapQuery.data?.currentOrg.labels.focusArea ?? DEFAULT_ORGANIZATION_LABELS.focusArea;
  // A new hire's first day (51g4) is today or later here; an earlier one is set on the web.
  const today = getIsoDateInTimeZone(new Date(), bootstrapQuery.data?.currentOrg.timezone ?? null);
  const certificationLabel =
    bootstrapQuery.data?.currentOrg.labels.certification ?? "Certification";
  const focusAreas = bootstrapQuery.data?.focusAreas ?? [];
  const certifications = bootstrapQuery.data?.certifications ?? [];
  const useCompactRoleCertificationLabels =
    bootstrapQuery.data?.currentOrg?.useCompactRoleCertificationLabels ?? false;

  const emailFormatError = email.trim().length > 0 ? getOptionalStaffEmailError(email) : null;
  const fieldErrors = {
    firstName:
      (firstName.trim().length > 0 ? getStaffNameError(firstName, "First name") : null) ??
      serverFieldErrors.firstName,
    lastName:
      (lastName.trim().length > 0 ? getStaffNameError(lastName, "Last name") : null) ??
      serverFieldErrors.lastName,
    // Format first: an address that isn't valid was never checked for
    // uniqueness, so calling it taken would answer a question nobody asked.
    email: emailFormatError ?? serverFieldErrors.email,
    focusAreaIds:
      focusAreaIds.length === 0 && (firstName.trim().length > 0 || lastName.trim().length > 0)
        ? `Select at least one ${singularLabelNoun(focusAreaLabel)}`
        : null,
  };
  const canSubmit =
    firstName.trim().length > 0 &&
    lastName.trim().length > 0 &&
    focusAreaIds.length > 0 &&
    !fieldErrors.firstName &&
    !fieldErrors.lastName &&
    !fieldErrors.email;

  // Web debounces the same pre-flight at 400ms and soft-fails it. A flaky check
  // must never be what stops a legitimate save: the 409 the create returns is
  // still there as the real gate.
  const emailToCheck = emailFormatError ? "" : email.trim();
  // An invite needs an address, so the choice appears once one is typed.
  const canInvite = emailToCheck !== "";
  const canGrantElevatedRoles = bootstrapQuery.data?.effectiveRole === "super_admin";
  // Only a Super Admin sets an Admin's permissions; anyone else's invite gets the standard set.
  const setsPermissions = canGrantElevatedRoles && orgRole === "admin";
  useEffect(() => {
    if (!accessToken || !emailToCheck) {
      setServerFieldErrors((current) =>
        current.email ? { ...current, email: undefined } : current,
      );
      return;
    }

    let cancelled = false;
    const timer = setTimeout(() => {
      void checkMobilePersonContact(accessToken, { email: emailToCheck })
        .then((result) => {
          if (cancelled) return;
          setServerFieldErrors((current) => ({
            ...current,
            email: result.email?.conflict
              ? EMAIL_CONFLICT_MESSAGES[result.email.reason ?? "employee_duplicate"]
              : undefined,
          }));
        })
        .catch(() => {
          if (cancelled) return;
          setServerFieldErrors((current) => ({ ...current, email: undefined }));
        });
    }, 400);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [accessToken, emailToCheck]);

  const createMutation = useMutation({
    mutationFn: async () => {
      const normalizedEmail = normalizeOptionalStaffEmail(email);
      const result = await createMobilePerson(accessToken!, {
        firstName: normalizeStaffName(firstName),
        lastName: normalizeStaffName(lastName),
        employmentType,
        certificationId,
        focusAreaIds,
        email: normalizedEmail,
        firstDay,
      });

      let invitationSent = true;

      if (normalizedEmail && invite) {
        try {
          await createMobilePersonInvitation(accessToken!, result.person.id, {
            email: normalizedEmail,
            orgRole,
            ...(setsPermissions && adminPermissions
              ? { adminPermissions: { ...adminPermissions } }
              : {}),
          });
        } catch {
          // The person was created, so this isn't fatal and must not roll the
          // create back. It does have to be said out loud, though: silently
          // swallowing it leaves an admin believing an invite is on its way.
          invitationSent = false;
        }
      }

      return { ...result, invitationSent };
    },
    onMutate: () => setCreateError(null),
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: ["mobile", "people"] });
      pushToast(
        result.invitationSent
          ? {
              tone: "success",
              title: "Person added",
              message: `${firstName} ${lastName}`,
            }
          : {
              tone: "warning",
              title: "Person added, invitation not sent",
              message: `${firstName} ${lastName} is on your roster. Send the invitation from their profile.`,
            },
      );
      onDismiss();
    },
    onError: (error) => {
      // A rejection the server pinned to a field belongs on that field. Left as
      // a toast alone, the input stayed unmarked and Add person stayed live to
      // fail on the same duplicate again.
      const conflict = parseMobileContactConflict(error);
      const fieldErrorsFromServer = conflict
        ? { [conflict.field]: conflict.message }
        : parseMobileStaffFieldErrors(error);
      if (fieldErrorsFromServer) {
        setServerFieldErrors((current) => ({ ...current, ...fieldErrorsFromServer }));
      } else {
        // In the sheet: a toast from here paints behind it.
        setCreateError(
          getClientFriendlyErrorMessage(error, "We couldn't add that person right now."),
        );
      }
    },
  });

  // The success handler closes the sheet directly rather than through the
  // guard, so the still-filled fields never prompt "discard your changes?".
  // No `onDiscard` either: the draft is cleared on open, above.
  const guard = useUnsavedChangesGuard({
    isDirty: hasUnsavedChanges,
    disabled: createMutation.isPending,
    title: "Discard this staff profile?",
    body: "The details you filled in won't be saved.",
    onClose: onDismiss,
  });

  /** Back to the empty form the sheet opened with. */
  function resetDraft() {
    setFirstName("");
    setLastName("");
    setEmail("");
    setEmploymentType("full_time");
    setCertificationId(null);
    setFocusAreaIds([]);
    setFirstDay(null);
    setInvite(true);
    setOrgRole("user");
    setAdminPermissions(null);
    setCreateError(null);
    setServerFieldErrors({});
  }

  /** A server verdict only holds for the value it was given. */
  function retireServerError(field: MobileStaffField) {
    setServerFieldErrors((current) =>
      current[field] ? { ...current, [field]: undefined } : current,
    );
  }

  function toggleFocusArea(id: number) {
    setFocusAreaIds((current) =>
      current.includes(id) ? current.filter((value) => value !== id) : [...current, id],
    );
  }

  // Focus areas and certifications come from bootstrap. Rendering the form
  // before it resolves shows an empty Assignments picker next to a live
  // "Select at least one <focus area>" error, which reads as broken rather
  // than loading. A bootstrap that failed is the same picture with no way to
  // retry, so it is a state of its own.
  const isReady = contentState.kind !== "loading" && contentState.kind !== "error";

  return (
    <BottomSheetModal
      dismissDisabled={createMutation.isPending}
      hasUnsavedChanges={hasUnsavedChanges}
      // Inside the sheet: iOS refuses a second Modal while one is up.
      overlay={<ConfirmationModal presentation="inline" {...guard.confirmationProps} />}
      footer={
        isReady ? (
          <>
            {createError ? <InlineError message={createError} /> : null}
            <SheetActions
              primaryAction={
                <Button
                  disabled={!canSubmit || createMutation.isPending}
                  label="Add person"
                  loading={createMutation.isPending}
                  onPress={() =>
                    new Promise<void>((resolve) => {
                      createMutation.mutate(undefined, { onSettled: () => resolve() });
                    })
                  }
                />
              }
            >
              <Button
                disabled={createMutation.isPending}
                // Same tri-state the edit surfaces use: Discard empties the form
                // and stays put, Cancel closes.
                label={getMobileEditorDismissLabel({ hasUnsavedChanges })}
                onPress={hasUnsavedChanges ? resetDraft : guard.requestClose}
                tone="neutral"
              />
            </SheetActions>
          </>
        ) : undefined
      }
      header={
        <SheetHeader
          subtitle="They'll appear on the schedule with a staff profile."
          title="Add person"
        />
      }
      scrollable
      visible={visible}
      onDismiss={guard.requestClose}
    >
      {contentState.kind === "loading" ? (
        contentState.showSkeleton ? (
          <PersonFormSkeleton />
        ) : null
      ) : contentState.kind === "error" ? (
        <StatusBanner
          actionLabel="Try again"
          body={contentState.message}
          cause={contentState.reason}
          title="Couldn't load this form"
          variant="centered"
          onAction={() => {
            void bootstrapQuery.refetch();
          }}
        />
      ) : (
        <>
          <ProfileSection title="Name">
            <ProfilePanel>
              <ProfileTextInput
                accessibilityLabel="First name"
                autoCapitalize="words"
                error={fieldErrors.firstName}
                focused={focusedField === "firstName"}
                label="First name"
                placeholder="First name"
                value={firstName}
                onBlur={() => setFocusedField(null)}
                onChangeText={(value) => {
                  setFirstName(value);
                  retireServerError("firstName");
                }}
                onFocus={() => setFocusedField("firstName")}
              />
              <ProfileTextInput
                accessibilityLabel="Last name"
                autoCapitalize="words"
                error={fieldErrors.lastName}
                focused={focusedField === "lastName"}
                label="Last name"
                placeholder="Last name"
                value={lastName}
                onBlur={() => setFocusedField(null)}
                onChangeText={(value) => {
                  setLastName(value);
                  retireServerError("lastName");
                }}
                onFocus={() => setFocusedField("lastName")}
              />
            </ProfilePanel>
          </ProfileSection>

          <ProfileSection title="Contact">
            <ProfilePanel>
              <ProfileTextInput
                accessibilityLabel="Email"
                autoCapitalize="none"
                error={fieldErrors.email}
                focused={focusedField === "email"}
                keyboardType="email-address"
                autoComplete="email"
                autoCorrect={false}
                label="Email (optional)"
                placeholder="name@example.com"
                value={email}
                onBlur={() => setFocusedField(null)}
                onChangeText={setEmail}
                onFocus={() => setFocusedField("email")}
              />
            </ProfilePanel>
          </ProfileSection>

          {canInvite ? (
            <>
              <ProfileSection>
                <ProfileList>
                  <ProfileSwitchRow
                    accessibilityLabel="Invite to the app"
                    isLast
                    label="Invite to the app"
                    value={invite}
                    onValueChange={setInvite}
                  />
                </ProfileList>
              </ProfileSection>
              {invite ? (
                <OrgRoleChoice
                  canGrantElevatedRoles={canGrantElevatedRoles}
                  value={orgRole}
                  onChange={setOrgRole}
                />
              ) : null}
              {invite && setsPermissions ? (
                <InvitePermissionsRow
                  labels={{
                    focusAreaLabel,
                    certificationLabel,
                    roleLabel: bootstrapQuery.data?.currentOrg.labels.role ?? "Roles",
                  }}
                  onChange={setAdminPermissions}
                  personName={
                    [firstName.trim(), lastName.trim()].filter(Boolean).join(" ") || "New person"
                  }
                  value={adminPermissions}
                />
              ) : null}
            </>
          ) : null}

          <ProfileSection holdsGroups>
            <ProfileChoiceGroup
              items={[
                { id: 0, name: "Full-time" },
                { id: 1, name: "Part-time" },
              ]}
              label="Employment"
              selection="single"
              selectedIds={[employmentType === "part_time" ? 1 : 0]}
              onToggle={(id) => setEmploymentType(id === 1 ? "part_time" : "full_time")}
            />
            <ReturnDateField
              emptyLabel="Not set"
              hint={FIRST_DAY_FIELD_HINT}
              label="First day"
              maxDate={addDaysToIsoDate(today, PLANNED_START_MAX_DAYS)}
              minDate={today}
              onChange={setFirstDay}
              value={firstDay}
            />
            <ProfileChoiceGroup
              items={[
                { id: -1, name: "None" },
                ...certifications.map((item) => ({
                  id: item.id,
                  name: useCompactRoleCertificationLabels ? item.abbr || item.name : item.name,
                })),
              ]}
              label={certificationLabel}
              selection="single"
              selectedIds={certificationId == null ? [-1] : [certificationId]}
              onToggle={(id) => setCertificationId(id === -1 ? null : id)}
            />
          </ProfileSection>

          <ProfileSection holdsGroups>
            <ProfileChoiceGroup
              error={fieldErrors.focusAreaIds}
              items={focusAreas.map((item) => ({ id: item.id, name: item.name }))}
              label={focusAreaLabel}
              selectedIds={focusAreaIds}
              onToggle={toggleFocusArea}
            />
          </ProfileSection>
        </>
      )}
    </BottomSheetModal>
  );
}
