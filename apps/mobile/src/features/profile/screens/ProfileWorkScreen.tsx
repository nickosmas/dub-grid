import { useEffect, useRef, useState } from "react";
import { PaneTitle } from "../../../shared/layout/PaneTitle";
import { useReturnToSplit } from "../../../shared/layout/useReturnToSplit";
import { mobileSpace } from "../../../shared/theme/tokens";
import { useMutation, useQuery } from "@tanstack/react-query";
import { StyleSheet, View } from "react-native";
import { router } from "expo-router";
import type {
  MobileFocusArea,
  MobileBootstrapRole,
  MobileNamedItem,
  MobilePersonUpdateBody,
  MobileProfileResponse,
} from "@dubgrid/contracts";
import {
  getOptionalUsPhoneError,
  getRequiredStaffEmailError,
  getStaffNameError,
  getStaffNotesError,
  normalizeOptionalUsPhone,
  normalizeRequiredStaffEmail,
  normalizeStaffName,
  normalizeStaffNotes,
} from "@dubgrid/contracts";
import { getMobileEditorDismissLabel } from "@dubgrid/design-tokens";
import { Button } from "../../../shared/components/Button";
import { InlineError } from "../../../shared/components/InlineError";
import { ConfirmationModal } from "../../../shared/components/ConfirmationModal";
import { EmptyStateCard } from "../../../shared/components/EmptyStateCard";
import { Screen } from "../../../shared/components/Screen";
import { IS_NATIVE_LIST } from "../../../shared/lib/native-list";
import { DISCARD_CONFIRM, EditBarActions } from "../../../shared/navigation/EditBarActions";
import { StatusBanner } from "../../../shared/components/StatusBanner";
import { useManualRefresh } from "../../../shared/hooks/useManualRefresh";
import {
  FocusAreaShiftsCancelledError,
  useFocusAreaShiftsQuestion,
} from "../../../shared/hooks/useFocusAreaShiftsQuestion";
import { useNavigationDiscardGuard } from "../../../shared/hooks/useNavigationDiscardGuard";
import { usePushSettled } from "../../../shared/navigation/usePushSettled";
import { useUnsavedChangesGuard } from "../../../shared/hooks/useUnsavedChangesGuard";
import {
  createProfileChangeRequest,
  getProfile,
  requireMobileCredentialAssurance,
  updateMobilePerson,
  updateProfileAccount,
  updateProfilePhone,
} from "../../../shared/lib/api";
import { getDepartmentNames, getScheduledDepartmentNames } from "../../../shared/lib/departments";
import { EMAIL_UNAVAILABLE_MESSAGE, translateErrorMessage } from "@dubgrid/client-errors";
import { getMobileAuthIdentityKey } from "../../../shared/lib/access-token";
import { getClientFriendlyErrorMessage } from "../../../shared/lib/errors";
import { singularLabelNoun } from "../../../shared/lib/labels";
import { queryClient } from "../../../shared/lib/query-client";
import { useMobileContentState } from "../../../shared/hooks/useMobileContentState";
import { mobileQueryKeys } from "../../../shared/lib/mobile-query-keys";
import { getSupabaseClient } from "../../../shared/lib/supabase";
import { useToast } from "../../../shared/providers/ToastProvider";
import { useAccessToken } from "../../auth/hooks/useAccessToken";
import { useBootstrap } from "../../auth/hooks/useBootstrap";
import { ManagementAccessSheet } from "../../people/components/ManagementAccessSheet";
import { SectionNotice } from "../../people/components/SectionNotice";
import type { ManagementAccessSubject } from "../../people/lib/managementAccess";
import {
  ProfileChoiceGroup,
  ProfileInfoRow,
  ProfileList,
  ProfileNavRow,
  ProfilePanel,
  ProfileSection,
  ProfileTextInput,
} from "../components/ProfilePrimitives";
import { isRoleCertificationBlocked } from "../lib/role-certification";
import {
  makeProfileDraft as makeDraft,
  profileDraftHasChanges,
  profileEmailChanged,
  profileFirstNameChanged,
  profileLastNameChanged,
  profileNameChanged,
  profilePhoneChanged,
  profileWorkChanged,
  type ProfileDraft,
} from "../lib/profile-draft";
import { ProfileSkeleton } from "../components/ProfileSkeleton";
import { useMobileStepUpAction } from "../hooks/useMobileStepUpAction";
import { useOwnContactCheck } from "../hooks/useOwnContactCheck";
import {
  OWN_EMAIL_TAKEN_MESSAGE,
  OWN_PHONE_TAKEN_MESSAGE,
} from "../../people/lib/contactConflicts";
import { getMobileStepUpMethod } from "../lib/step-up";
import { ADMINISTRATIVE_TEAM_LABELS, describeEmploymentStatus } from "@dubgrid/domain";

const PENDING_PROFILE_CHANGE_MESSAGE = "A profile change request is pending admin review.";

type SaveConfirmation =
  | { kind: "email"; email: string; isNameRequest: boolean; hasOtherChanges: boolean }
  | { kind: "name"; hasOtherChanges: boolean };

/**
 * Field-level validation for the edit form.
 *
 * Module scope, same reasoning as `profileDraftHasChanges`: the footer
 * Save button's `disabled` state and the panel's inline per-field errors both
 * need this, and computing it twice by hand risks the two disagreeing about
 * whether the draft is actually valid.
 */
function getProfileEditFieldErrors(
  draft: ProfileDraft,
  {
    canEditProfileDirectly,
    hasLinkedEmployee,
    isManagementUser,
    focusAreaLabel,
    emailTaken = false,
    phoneTaken = false,
  }: {
    canEditProfileDirectly: boolean;
    hasLinkedEmployee: boolean;
    /** Someone in your organizations already uses the changed email or phone. */
    emailTaken?: boolean;
    phoneTaken?: boolean;
    /**
     * Someone with management departments can come off the schedule without
     * being orphaned, the same allowance the person page and web's editor
     * make; for anyone else an empty set is a missing answer.
     */
    isManagementUser: boolean;
    focusAreaLabel: string;
  },
) {
  return {
    firstName: getStaffNameError(draft.firstName, "First name"),
    lastName: getStaffNameError(draft.lastName, "Last name"),
    email: getRequiredStaffEmailError(draft.email) ?? (emailTaken ? OWN_EMAIL_TAKEN_MESSAGE : null),
    phone: hasLinkedEmployee
      ? (getOptionalUsPhoneError(draft.phone) ?? (phoneTaken ? OWN_PHONE_TAKEN_MESSAGE : null))
      : null,
    contactNotes: getStaffNotesError(draft.contactNotes),
    requestNote: getStaffNotesError(draft.requestNote),
    focusAreaIds:
      canEditProfileDirectly &&
      hasLinkedEmployee &&
      !isManagementUser &&
      draft.focusAreaIds.length === 0
        ? `Select at least one ${singularLabelNoun(focusAreaLabel)}.`
        : null,
  };
}

export default function ProfileWorkScreen({
  embedded = false,
  onUnsavedChange,
}: {
  embedded?: boolean;
  /**
   * Embedded, Profile swaps settings without navigating, so the route's
   * discard guard never runs; this tells Profile to ask instead.
   */
  onUnsavedChange?: (unsaved: boolean) => void;
} = {}) {
  useReturnToSplit(!embedded, "work");
  const accessToken = useAccessToken();
  const { pushToast } = useToast();
  const [draft, setDraft] = useState<ProfileDraft | null>(null);
  const seededIdentityRef = useRef<string | null>(null);
  const draftTouchedRef = useRef(false);
  // Only the save confirmation now: the discard half belongs to the guard,
  // which has to answer to back navigation as well as to the Cancel button.
  // Fixed when Save opens it, so a draft that moves underneath can't turn an
  // email change into a name change request.
  const [saveConfirmation, setSaveConfirmation] = useState<SaveConfirmation | null>(null);
  const showSaveConfirmation = saveConfirmation !== null;
  const focusAreaQuestion = useFocusAreaShiftsQuestion();
  const [saveError, setSaveError] = useState<string | null>(null);
  const stepUp = useMobileStepUpAction();
  const profileQuery = useQuery({
    queryKey: mobileQueryKeys.profile(accessToken),
    queryFn: ({ signal }) => getProfile(accessToken!, signal),
    enabled: Boolean(accessToken),
  });
  const bootstrapQuery = useBootstrap(accessToken);
  const manualRefresh = useManualRefresh(() => profileQuery.refetch());
  const profile = profileQuery.data ?? null;
  const linkedEmployee = profile?.linkedEmployee ?? null;
  // Until the bootstrap answers, nobody is treated as someone who must ask:
  // Save waits instead of offering a Super Admin a name change request.
  const permissionsKnown = Boolean(bootstrapQuery.data);
  const canEditProfileDirectly = Boolean(bootstrapQuery.data?.permissions.canManageEmployees);
  const isNameRequest = Boolean(
    permissionsKnown &&
    !canEditProfileDirectly &&
    profile &&
    draft &&
    profileNameChanged(draft, profile),
  );
  const hasEmailChange = Boolean(profile && draft && profileEmailChanged(draft, profile));
  const hasOtherChanges = Boolean(
    profile &&
    draft &&
    (profileEmailChanged(draft, profile) || profilePhoneChanged(draft, linkedEmployee)),
  );
  const contactCheck = useOwnContactCheck({
    accessToken,
    email:
      hasEmailChange && draft && !getRequiredStaffEmailError(draft.email)
        ? draft.email.trim()
        : null,
    phone:
      draft &&
      draft.phone.trim() &&
      profilePhoneChanged(draft, linkedEmployee) &&
      !getOptionalUsPhoneError(draft.phone)
        ? draft.phone.trim()
        : null,
  });
  const contentState = useMobileContentState({
    hasData: Boolean(profile),
    isLoading: profileQuery.isLoading,
    error: profileQuery.error,
  });
  const focusAreas = bootstrapQuery.data?.focusAreas ?? profile?.focusAreas ?? [];
  const roles = bootstrapQuery.data?.roles ?? [];
  const certifications = bootstrapQuery.data?.certifications ?? [];
  const useCompactRoleCertificationLabels =
    bootstrapQuery.data?.currentOrg?.useCompactRoleCertificationLabels ?? false;
  const departmentNames = getScheduledDepartmentNames(
    linkedEmployee?.focusAreaIds ?? [],
    focusAreas,
    bootstrapQuery.data?.departments,
  );
  const managementDepartmentNames = getDepartmentNames(
    profile?.managementDepartmentIds ?? [],
    bootstrapQuery.data?.departments,
  );
  const isManagementUser = (profile?.managementDepartmentIds.length ?? 0) > 0;
  // Super-admin/gridmaster only, the same bar web holds management access
  // behind on its profile page: the row below opens the same sheet a manager
  // uses on a teammate, aimed at your own membership.
  const canManageManagementAccess = Boolean(
    bootstrapQuery.data?.permissions.canManageManagementAccess,
  );
  const managementDepartments = (bootstrapQuery.data?.departments ?? []).filter(
    (department) => department.type === "management",
  );
  const [showManagementAccess, setShowManagementAccess] = useState(false);
  const managementSubject: ManagementAccessSubject | null =
    profile && linkedEmployee
      ? {
          id: linkedEmployee.id,
          firstName: linkedEmployee.firstName,
          lastName: linkedEmployee.lastName,
          email: linkedEmployee.email,
          orgRole: profile.currentMembership.orgRole,
          userId: profile.user.id,
          membershipUpdatedAt: profile.membershipUpdatedAt,
          managementDepartmentIds: profile.managementDepartmentIds,
          pendingInvitation: null,
        }
      : null;
  useEffect(() => {
    if (!profile) return;
    // Who is signed in, not the token: a refresh or an identity check mints a
    // new token for the same person, and must not wipe what they typed.
    const identityKey = `${getMobileAuthIdentityKey(accessToken).join(":")}:${profile.user.id}:${linkedEmployee?.id ?? "no-employee"}`;
    if (seededIdentityRef.current === identityKey && draftTouchedRef.current) return;
    seededIdentityRef.current = identityKey;
    setDraft(makeDraft(profile, linkedEmployee));
  }, [accessToken, profile, linkedEmployee]);

  const saveMutation = useMutation({
    mutationFn: async (actionAccessToken: string | null) => {
      if (!accessToken || !profile || !draft) {
        throw new Error("Profile unavailable");
      }

      const savedEmail = (profile.user.email ?? "").trim().toLowerCase();
      const normalizedEmail = normalizeRequiredStaffEmail(draft.email);
      const normalizedFirst = normalizeStaffName(draft.firstName);
      const normalizedLast = normalizeStaffName(draft.lastName);
      const normalizedPhone = normalizeOptionalUsPhone(draft.phone);

      const emailChanged = normalizedEmail !== savedEmail;
      const nameChanged = profileNameChanged(draft, profile);
      const phoneChanged = profilePhoneChanged(draft, linkedEmployee);
      const workChanged = linkedEmployee != null && profileWorkChanged(draft, linkedEmployee);

      // The sign-in email is account-wide, so nothing in this save is written
      // until the caller has freshly confirmed their identity.
      if (emailChanged) {
        if (!actionAccessToken) {
          throw new Error("Confirm your identity before changing your sign-in email.");
        }
        await requireMobileCredentialAssurance(actionAccessToken);
      }

      let focusAreaShiftsNotCleared: string | null = null;
      if (canEditProfileDirectly) {
        if (nameChanged) {
          await updateProfileAccount(accessToken, {
            firstName: normalizedFirst || null,
            lastName: normalizedLast || null,
          });
        }

        if (linkedEmployee && (nameChanged || phoneChanged || workChanged)) {
          const body: MobilePersonUpdateBody = {
            expectedVersion: draft.baseVersion ?? linkedEmployee.version,
            firstName: normalizedFirst,
            lastName: normalizedLast,
            employmentType: draft.employmentType,
            phone: normalizedPhone,
            email: linkedEmployee.email,
            contactNotes: normalizeStaffNotes(draft.contactNotes),
            certificationId: draft.certificationId,
            focusAreaIds: draft.focusAreaIds,
            roleIds: draft.roleIds,
            departmentIds: draft.departmentIds,
          };
          const saved = await focusAreaQuestion.saveAsking(
            normalizedFirst,
            (focusAreaShifts) =>
              updateMobilePerson(accessToken, linkedEmployee.id, {
                ...body,
                ...(focusAreaShifts ? { focusAreaShifts } : {}),
              }),
            { self: true, beforeAsk: () => setSaveConfirmation(null) },
          );
          focusAreaShiftsNotCleared = saved.focusAreaShiftsNotCleared ?? null;
        }
      } else {
        if (phoneChanged && linkedEmployee) {
          await updateProfilePhone(accessToken, {
            phone: normalizedPhone,
            expectedVersion: draft.baseVersion ?? linkedEmployee.version,
          });
        }

        if (nameChanged) {
          const requestedChanges: Record<string, string> = {};
          if (profileFirstNameChanged(draft, profile)) {
            requestedChanges.firstName = normalizedFirst;
          }
          if (profileLastNameChanged(draft, profile)) {
            requestedChanges.lastName = normalizedLast;
          }
          await createProfileChangeRequest(accessToken, {
            type: "profile_update",
            requestedChanges,
            requestNote: normalizeStaffNotes(draft.requestNote),
          });
        }
      }

      let emailFailure: string | null = null;
      if (emailChanged) {
        const result = await getSupabaseClient().auth.updateUser({
          email: normalizedEmail,
        });
        if (result.error) {
          const savedOthers = nameChanged || phoneChanged || workChanged;
          // An address another account signs in with can't be taken, so "try
          // again" would only fail the same way. Whose it is stays unsaid.
          const taken =
            result.error.code === "email_exists" ||
            translateErrorMessage(result.error.message ?? "") === EMAIL_UNAVAILABLE_MESSAGE;
          emailFailure = taken
            ? savedOthers
              ? "Your other changes were saved, but we can't use that email. Try a different one."
              : EMAIL_UNAVAILABLE_MESSAGE
            : savedOthers
              ? "Your other changes were saved, but we couldn't change your email. Try again."
              : "We couldn't change your email. Try again.";
        }
      }

      return {
        emailChanged,
        emailFailure,
        focusAreaShiftsNotCleared,
        nameChanged,
        requestedNameChange: !canEditProfileDirectly && nameChanged,
      };
    },
    onMutate: () => setSaveError(null),
    onError: (error) => {
      if (getMobileStepUpMethod(error)) return;
      // Closing the question about your shifts keeps the form open, unsaved.
      if (error instanceof FocusAreaShiftsCancelledError) return;
      setSaveError(
        getClientFriendlyErrorMessage(error, "We couldn't save your profile right now."),
      );
    },
    onSuccess: async (result) => {
      setSaveConfirmation(null);
      const [profileResult] = await Promise.all([
        profileQuery.refetch(),
        bootstrapQuery.refetch(),
        queryClient.invalidateQueries({ queryKey: ["mobile", "people"] }),
        queryClient.invalidateQueries({ queryKey: ["mobile", "person"] }),
      ]);
      if (profileResult.data) {
        draftTouchedRef.current = false;
        setDraft(makeDraft(profileResult.data, profileResult.data.linkedEmployee ?? null));
      }
      if (result.focusAreaShiftsNotCleared) {
        pushToast({
          tone: "warning",
          title: "Profile updated",
          message: result.focusAreaShiftsNotCleared,
        });
        return;
      }
      if (result.emailFailure) {
        pushToast({
          tone: "warning",
          title: result.emailChanged ? "Email not changed" : "Profile updated",
          message: result.emailFailure,
        });
        return;
      }
      const message = result.requestedNameChange
        ? "Your changes were saved and a name change request was sent."
        : result.emailChanged
          ? "We emailed a link to your current address and your new one. Your email changes once you confirm both."
          : "Your profile was updated.";
      pushToast({
        tone: "success",
        title: "Profile updated",
        message,
      });
    },
  });

  function discardChanges() {
    draftTouchedRef.current = false;
    if (profile) {
      setDraft(makeDraft(profile, linkedEmployee));
    }
  }

  const hasChanges = Boolean(
    profile && draft && profileDraftHasChanges(draft, profile, linkedEmployee),
  );
  const saveConfirmationPoints =
    saveConfirmation?.kind === "email"
      ? [
          ...(saveConfirmation.isNameRequest ? ["An admin reviews your new name."] : []),
          ...(saveConfirmation.isNameRequest && saveConfirmation.hasOtherChanges
            ? ["Other edits you made are saved."]
            : []),
          "Your email changes for every organization you belong to.",
          "You'll confirm it's you first.",
          "We'll email a link to your current address and your new one. Your email changes once you confirm both.",
        ]
      : [];
  const pushSettled = usePushSettled();

  const editFieldErrors =
    draft && profile
      ? getProfileEditFieldErrors(draft, {
          canEditProfileDirectly,
          hasLinkedEmployee: Boolean(linkedEmployee),
          isManagementUser,
          focusAreaLabel: profile.currentOrg.labels.focusArea,
          emailTaken: contactCheck.emailTaken,
          phoneTaken: contactCheck.phoneTaken,
        })
      : null;
  const hasValidationErrors = editFieldErrors
    ? Object.values(editFieldErrors).some(Boolean)
    : false;
  // Save is offered from the prompt only for a plain save: a name change
  // request and an email change each confirm first, and an invalid form can't
  // save at all.
  const canSaveFromPrompt =
    hasChanges &&
    !hasValidationErrors &&
    !contactCheck.checking &&
    permissionsKnown &&
    !isNameRequest &&
    !hasEmailChange;
  // No `onClose`: unlike PersonDetailScreen there is no view mode to fall back
  // to, so nothing here calls `requestClose`. Leaving is `router.back()`, and
  // `useNavigationDiscardGuard` below is what puts the confirmation in front of
  // it. `hasChanges` alone is a tight enough flag on a screen that is only ever
  // the editor: on iOS the whole surface is a back-swipe target, so a guard
  // keyed on anything looser would interrupt an ordinary swipe back.
  const guard = useUnsavedChangesGuard({
    isDirty: hasChanges,
    disabled: saveMutation.isPending,
    onDiscard: discardChanges,
    onSave: canSaveFromPrompt
      ? () =>
          saveMutation.mutateAsync(null).then(
            () => true,
            () => false,
          )
      : undefined,
  });
  // Header back, Android hardware back and the iOS back swipe ask too, through
  // this same confirmation rather than a second one of their own.
  useNavigationDiscardGuard(guard);

  function handleSave() {
    if (!profile || !draft || !editFieldErrors || contactCheck.checking) return;
    const firstError =
      editFieldErrors.firstName ??
      editFieldErrors.lastName ??
      editFieldErrors.email ??
      editFieldErrors.phone ??
      editFieldErrors.requestNote ??
      editFieldErrors.focusAreaIds;
    if (firstError) {
      pushToast({
        tone: "warning",
        title: "Check profile",
        message: firstError,
      });
      return;
    }
    if (isNameRequest || hasEmailChange) {
      setSaveConfirmation(
        hasEmailChange
          ? { kind: "email", email: draft.email.trim(), isNameRequest, hasOtherChanges }
          : { kind: "name", hasOtherChanges },
      );
      return;
    }
    return saveMutation.mutateAsync(null);
  }

  useEffect(() => {
    onUnsavedChange?.(hasChanges);
  }, [hasChanges, onUnsavedChange]);
  // Embedded there is nothing to leave, so the actions appear with an edit.
  const footer =
    draft && profile && (!embedded || hasChanges) ? (
      <View style={styles.actionsRow}>
        <View style={styles.actionButton}>
          <Button
            compact
            disabled={saveMutation.isPending}
            // Same tri-state web uses. Discard resets the fields and stays on
            // the screen; leaving with edits in hand is the back gesture, which
            // `useNavigationDiscardGuard` already routes through a confirmation.
            label={getMobileEditorDismissLabel({ hasUnsavedChanges: hasChanges })}
            onPress={hasChanges ? discardChanges : () => router.back()}
            tone="plain"
          />
        </View>
        <View style={styles.actionButton}>
          <Button
            compact
            disabled={
              saveMutation.isPending ||
              !hasChanges ||
              hasValidationErrors ||
              contactCheck.checking ||
              !permissionsKnown
            }
            label={isNameRequest ? "Send request" : "Save"}
            loading={saveMutation.isPending}
            onPress={handleSave}
          />
        </View>
      </View>
    ) : null;

  // On the phones the editor's actions sit in the navigation bar; the web build
  // and the tests keep them along the bottom. They join the bar once the push
  // has finished: during it, iOS morphed Profile's Edit into a long pill on
  // the way to this checkmark.
  // Embedded beside Profile on an open iPhone Duo, the bar is the list's: the
  // actions join it once there is an edit, in place of its pen, so editing
  // reads the same as on the phone.
  const actionsInBar = IS_NATIVE_LIST && (!embedded || hasChanges);
  const barActions =
    actionsInBar && pushSettled ? (
      <EditBarActions
        save={{
          label: isNameRequest ? "Send" : "Save",
          accessibilityLabel: isNameRequest ? "Send request" : "Save",
          disabled:
            !draft ||
            !profile ||
            saveMutation.isPending ||
            !hasChanges ||
            hasValidationErrors ||
            contactCheck.checking ||
            !permissionsKnown,
          loading: saveMutation.isPending,
          onPress: handleSave,
        }}
        discard={
          hasChanges
            ? { label: "Discard", onPress: discardChanges, confirm: DISCARD_CONFIRM }
            : null
        }
      />
    ) : null;

  return (
    <Screen
      bottomPaddingMode="tabbed"
      footer={actionsInBar ? null : footer}
      refreshing={manualRefresh.isRefreshing}
      onRefresh={manualRefresh.refresh}
      // A skeleton is a placeholder, not content: it must not scroll, and there
      // is nothing to pull-to-refresh while the thing is already loading.
      // Everything else scrolls — `Screen`'s `flexGrow: 1` gives a `fillScreen`
      // state real space to centre in without leaving scroll mode.
      scrollEnabled={contentState.kind !== "loading"}
    >
      {embedded ? <PaneTitle title="Profile details" /> : null}
      {barActions}
      {contentState.kind === "loading" ? (
        contentState.showSkeleton ? (
          <ProfileSkeleton
            // The staff record (status, department, focus area) only for a
            // member the organization schedules; the account fields for all.
            sections={
              bootstrapQuery.data?.linkedEmployee ? [{ rows: 3 }, { rows: 4 }] : [{ rows: 4 }]
            }
            showHero={false}
          />
        ) : null
      ) : contentState.kind === "error" ? (
        <StatusBanner
          actionLabel="Try again"
          body={contentState.message}
          cause={contentState.reason}
          fillScreen
          title="Couldn't load profile"
          variant="centered"
          onAction={() => {
            void profileQuery.refetch();
          }}
        />
      ) : !profile ? (
        <EmptyStateCard
          actionLabel="Try again"
          body="Check your connection."
          fillScreen
          onAction={() => {
            void profileQuery.refetch();
          }}
          scene="profile-unavailable"
          title="Couldn't load your profile"
        />
      ) : (
        <>
          {profile.pendingProfileChangeRequest ? (
            <StatusBanner body={PENDING_PROFILE_CHANGE_MESSAGE} title="Request pending" />
          ) : null}

          {/* No organization block here. This page is the account and staff
              record it can edit; which organization that record lives in is the
              profile hub's job, and printing it again above the editable fields
              made the first thing on "Profile details" the one thing on it that
              isn't a profile detail. */}
          {saveError && !showSaveConfirmation ? <InlineError message={saveError} /> : null}
          {draft ? (
            <>
              {linkedEmployee ? (
                <ProfileSection title="Staff profile">
                  <ProfileList>
                    <ProfileInfoRow
                      iconName="pulse-outline"
                      label="Status"
                      value={describeEmploymentStatus(
                        linkedEmployee.status,
                        linkedEmployee.awayUntil,
                      )}
                    />
                    {linkedEmployee.employeeNumber != null ? (
                      <ProfileInfoRow
                        iconName="card-outline"
                        label="Employee ID"
                        value={`#${linkedEmployee.employeeNumber}`}
                      />
                    ) : null}
                    <ProfileInfoRow
                      iconName="business-outline"
                      isLast={!canManageManagementAccess && managementDepartmentNames.length === 0}
                      label={profile.currentOrg.labels.department}
                      value={departmentNames.length > 0 ? departmentNames.join(", ") : "Not set"}
                    />
                    {/* Your own management departments, editable where web
                        lets a super admin edit them, from the same sheet a
                        manager gets on a teammate. Clearing every department
                        there is how management access is given up. */}
                    {canManageManagementAccess && managementSubject ? (
                      <ProfileNavRow
                        iconName="briefcase-outline"
                        isLast
                        label={ADMINISTRATIVE_TEAM_LABELS.plural}
                        value={
                          managementDepartmentNames.length > 0
                            ? managementDepartmentNames.join(", ")
                            : "Not on an administrative team"
                        }
                        onPress={() => setShowManagementAccess(true)}
                      />
                    ) : managementDepartmentNames.length > 0 ? (
                      <ProfileInfoRow
                        iconName="briefcase-outline"
                        isLast
                        label={ADMINISTRATIVE_TEAM_LABELS.plural}
                        value={managementDepartmentNames.join(", ")}
                      />
                    ) : null}
                  </ProfileList>
                </ProfileSection>
              ) : null}
              <EditPanel
                canEditProfileDirectly={canEditProfileDirectly}
                certificationLabel={profile.currentOrg.labels.certification}
                certifications={certifications}
                draft={draft}
                emailTaken={contactCheck.emailTaken}
                focusAreaLabel={profile.currentOrg.labels.focusArea}
                focusAreas={focusAreas}
                hasLinkedEmployee={Boolean(linkedEmployee)}
                isManagementUser={isManagementUser}
                isNameRequest={isNameRequest}
                phoneTaken={contactCheck.phoneTaken}
                onChange={(nextDraft) => {
                  draftTouchedRef.current = true;
                  setDraft(nextDraft);
                }}
                roleLabel={profile.currentOrg.labels.role}
                roles={roles}
                useCompactRoleCertificationLabels={useCompactRoleCertificationLabels}
                saving={saveMutation.isPending}
              />
            </>
          ) : null}
        </>
      )}
      <ConfirmationModal
        body={
          saveConfirmation?.kind === "email"
            ? undefined
            : saveConfirmation?.hasOtherChanges
              ? "An admin will review your new name. Your other edits will be saved."
              : "An admin will review your new name."
        }
        summary={saveConfirmationPoints.length > 0 ? { points: saveConfirmationPoints } : undefined}
        error={saveError}
        confirmLabel={saveConfirmation?.kind === "email" ? "Request changes" : "Send request"}
        loading={saveMutation.isPending}
        onCancel={() => {
          setSaveError(null);
          setSaveConfirmation(null);
        }}
        onConfirm={async () => {
          if (saveConfirmation?.kind !== "email") {
            await saveMutation.mutateAsync(null);
            return;
          }
          // Closed before the identity check, never after: on a phone this is
          // the system alert, which reopens with whatever the screen says the
          // moment it is visible again. Cancelling the check leaves the form as
          // it was, and a failure shows on the form.
          setSaveConfirmation(null);
          try {
            await stepUp.run((actionAccessToken) => saveMutation.mutateAsync(actionAccessToken));
          } catch (error) {
            if (
              !getMobileStepUpMethod(error) &&
              !(error instanceof FocusAreaShiftsCancelledError)
            ) {
              setSaveError(
                getClientFriendlyErrorMessage(error, "We couldn't save your profile right now."),
              );
            }
          }
        }}
        title={
          saveConfirmation?.kind === "email"
            ? `Change your sign-in email to ${saveConfirmation.email}?`
            : "Send name change request?"
        }
        visible={showSaveConfirmation}
      />
      {stepUp.sheet}
      {focusAreaQuestion.modal}
      <ConfirmationModal {...guard.confirmationProps} />
      {canManageManagementAccess && managementSubject ? (
        <ManagementAccessSheet
          isSelf
          managementDepartments={managementDepartments}
          onDismiss={() => setShowManagementAccess(false)}
          person={managementSubject}
          visible={showManagementAccess}
        />
      ) : null}
    </Screen>
  );
}

/** Names in the order Settings lists them, the way a teammate's page reads them. */
function namesInOrgOrder(
  ids: number[],
  items: { id: number; name: string; abbr?: string | null }[],
  compact: boolean,
): string {
  const names = items
    .filter((item) => ids.includes(item.id))
    .map((item) => (compact && item.abbr) || item.name);
  return names.length > 0 ? names.join(", ") : "None";
}

function EditPanel({
  canEditProfileDirectly,
  certificationLabel,
  certifications,
  draft,
  emailTaken,
  focusAreaLabel,
  focusAreas,
  hasLinkedEmployee,
  isManagementUser,
  isNameRequest,
  phoneTaken,
  onChange,
  roleLabel,
  roles,
  useCompactRoleCertificationLabels,
  saving,
}: {
  canEditProfileDirectly: boolean;
  certificationLabel: string;
  certifications: MobileNamedItem[];
  draft: ProfileDraft;
  emailTaken: boolean;
  focusAreaLabel: string;
  focusAreas: MobileFocusArea[];
  hasLinkedEmployee: boolean;
  isManagementUser: boolean;
  isNameRequest: boolean;
  phoneTaken: boolean;
  onChange: (draft: ProfileDraft) => void;
  roleLabel: string;
  roles: MobileBootstrapRole[];
  useCompactRoleCertificationLabels: boolean;
  saving: boolean;
}) {
  const [focusedField, setFocusedField] = useState<
    "firstName" | "lastName" | "email" | "phone" | "contactNotes" | "requestNote" | null
  >(null);

  const fieldErrors = getProfileEditFieldErrors(draft, {
    canEditProfileDirectly,
    hasLinkedEmployee,
    isManagementUser,
    focusAreaLabel,
    emailTaken,
    phoneTaken,
  });
  // Raised once for the whole section, the way the person page does: only a
  // management user can come off the schedule at all, and for them an empty
  // set is a consequence of saving rather than a missing answer.
  const assignmentNotices =
    isManagementUser && draft.focusAreaIds.length === 0
      ? ["Saving now removes you from the schedule. You'll stay on your administrative teams."]
      : [];

  const isOnSchedule = draft.focusAreaIds.length > 0;

  const setField = <K extends keyof ProfileDraft>(key: K, value: ProfileDraft[K]) => {
    onChange({ ...draft, [key]: value });
  };
  const toggle = (key: "focusAreaIds" | "roleIds", id: number) => {
    const current = draft[key];
    setField(
      key,
      current.includes(id) ? current.filter((value) => value !== id) : [...current, id],
    );
  };

  return (
    <>
      {!canEditProfileDirectly ? (
        <StatusBanner
          body="An Admin reviews name changes. A new phone number saves right away, and a new email needs confirming from both your current and new inboxes."
          title="Editing your profile"
          tone="info"
        />
      ) : null}
      <ProfileSection title="Personal details">
        <ProfilePanel>
          <ProfileTextInput
            accessibilityLabel="First name"
            autoCapitalize="words"
            editable={!saving}
            error={fieldErrors.firstName}
            focused={focusedField === "firstName"}
            label="First name"
            placeholder="First name"
            value={draft.firstName}
            onBlur={() => setFocusedField(null)}
            onChangeText={(value) => setField("firstName", value)}
            onFocus={() => setFocusedField("firstName")}
          />
          <ProfileTextInput
            accessibilityLabel="Last name"
            autoCapitalize="words"
            editable={!saving}
            error={fieldErrors.lastName}
            focused={focusedField === "lastName"}
            label="Last name"
            placeholder="Last name"
            value={draft.lastName}
            onBlur={() => setFocusedField(null)}
            onChangeText={(value) => setField("lastName", value)}
            onFocus={() => setFocusedField("lastName")}
          />
          <ProfileTextInput
            accessibilityLabel="Email"
            autoCapitalize="none"
            editable={!saving}
            error={fieldErrors.email}
            focused={focusedField === "email"}
            keyboardType="email-address"
            autoComplete="email"
            autoCorrect={false}
            label="Email"
            placeholder="Email"
            value={draft.email}
            onBlur={() => setFocusedField(null)}
            onChangeText={(value) => setField("email", value)}
            onFocus={() => setFocusedField("email")}
          />
          {hasLinkedEmployee ? (
            <ProfileTextInput
              accessibilityLabel="Phone"
              editable={!saving}
              error={fieldErrors.phone}
              focused={focusedField === "phone"}
              keyboardType="phone-pad"
              autoComplete="tel"
              label="Phone"
              placeholder="Phone"
              value={draft.phone}
              onBlur={() => setFocusedField(null)}
              onChangeText={(value) => setField("phone", value)}
              onFocus={() => setFocusedField("phone")}
            />
          ) : null}
        </ProfilePanel>
      </ProfileSection>

      {hasLinkedEmployee && canEditProfileDirectly ? (
        <>
          <ProfileSection title="Work">
            <ProfileChoiceGroup
              items={[
                { id: 0, name: "Full-time" },
                { id: 1, name: "Part-time" },
              ]}
              label="Employment"
              selection="single"
              selectedIds={[draft.employmentType === "part_time" ? 1 : 0]}
              onToggle={(id) => setField("employmentType", id === 1 ? "part_time" : "full_time")}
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
              selectedIds={draft.certificationId == null ? [-1] : [draft.certificationId]}
              onToggle={(id) => setField("certificationId", id === -1 ? null : id)}
            />
          </ProfileSection>

          <ProfileSection>
            <SectionNotice messages={assignmentNotices} />
            <ProfileChoiceGroup
              error={fieldErrors.focusAreaIds}
              items={focusAreas.map((item) => ({
                id: item.id,
                name: item.name,
              }))}
              label={focusAreaLabel}
              selectedIds={draft.focusAreaIds}
              onToggle={(id) => toggle("focusAreaIds", id)}
            />
            <ProfileChoiceGroup
              items={roles
                .filter(
                  (item) =>
                    !isRoleCertificationBlocked({
                      role: item,
                      certificationId: draft.certificationId,
                      selectedRoleIds: draft.roleIds,
                      roleId: item.id,
                    }),
                )
                .map((item) => ({
                  id: item.id,
                  name: useCompactRoleCertificationLabels ? item.abbr || item.name : item.name,
                }))}
              label={roleLabel}
              selectedIds={draft.roleIds}
              onToggle={(id) => toggle("roleIds", id)}
            />
          </ProfileSection>

          <ProfileSection title="Notes">
            <ProfilePanel>
              <ProfileTextInput
                accessibilityLabel="Contact notes"
                editable={!saving}
                error={fieldErrors.contactNotes}
                focused={focusedField === "contactNotes"}
                label="Contact notes"
                multiline
                placeholder="Add notes"
                value={draft.contactNotes}
                onBlur={() => setFocusedField(null)}
                onChangeText={(value) => setField("contactNotes", value)}
                onFocus={() => setFocusedField("contactNotes")}
              />
            </ProfilePanel>
          </ProfileSection>
        </>
      ) : null}

      {hasLinkedEmployee && !canEditProfileDirectly ? (
        <ProfileSection title="Work">
          <ProfileList>
            <ProfileInfoRow
              iconName="briefcase-outline"
              isLast={!isOnSchedule}
              label="Employment"
              value={draft.employmentType === "part_time" ? "Part-time" : "Full-time"}
            />
            {/* As on web, someone who only manages has no schedule fields. */}
            {isOnSchedule ? (
              <>
                <ProfileInfoRow
                  iconName="ribbon-outline"
                  label={certificationLabel}
                  value={namesInOrgOrder(
                    draft.certificationId == null ? [] : [draft.certificationId],
                    certifications,
                    useCompactRoleCertificationLabels,
                  )}
                />
                <ProfileInfoRow
                  iconName="albums-outline"
                  label={focusAreaLabel}
                  value={namesInOrgOrder(draft.focusAreaIds, focusAreas, false)}
                />
                <ProfileInfoRow
                  iconName="people-circle-outline"
                  isLast
                  label={roleLabel}
                  value={namesInOrgOrder(draft.roleIds, roles, useCompactRoleCertificationLabels)}
                />
              </>
            ) : null}
          </ProfileList>
        </ProfileSection>
      ) : null}

      {isNameRequest ? (
        <ProfileSection title="Name change request">
          <ProfilePanel>
            <ProfileTextInput
              accessibilityLabel="Note for admins"
              editable={!saving}
              error={fieldErrors.requestNote}
              focused={focusedField === "requestNote"}
              label="Note for admins (optional)"
              multiline
              placeholder="Add context for your admin"
              value={draft.requestNote}
              onBlur={() => setFocusedField(null)}
              onChangeText={(value) => setField("requestNote", value)}
              onFocus={() => setFocusedField("requestNote")}
            />
          </ProfilePanel>
        </ProfileSection>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  actionsRow: {
    flexDirection: "row",
    gap: mobileSpace.md,
  },
  actionButton: {
    flex: 1,
  },
});
