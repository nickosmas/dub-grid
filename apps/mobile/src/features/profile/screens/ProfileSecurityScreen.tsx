import { useReturnToSplit } from "../../../shared/layout/useReturnToSplit";
import { useState } from "react";
import * as LocalAuthentication from "expo-local-authentication";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Button } from "../../../shared/components/Button";
import { ConfirmationModal } from "../../../shared/components/ConfirmationModal";
import { StatusBanner } from "../../../shared/components/StatusBanner";
import { useManualRefresh } from "../../../shared/hooks/useManualRefresh";
import {
  appLockUnsupported,
  confirmDeviceOwner,
  setAppLockEnabled,
} from "../../../shared/lib/app-lock";
import {
  createProfileChangeRequest,
  getProfile,
  getProfileSessions,
} from "../../../shared/lib/api";
import { pushClientFriendlyErrorToast } from "../../../shared/lib/errors";
import { useMobileContentState } from "../../../shared/hooks/useMobileContentState";
import { mobileQueryKeys } from "../../../shared/lib/mobile-query-keys";
import { clearSavedStepUpPassword } from "../../../shared/lib/biometric-step-up";
import { useAppLockEnabled } from "../../../shared/providers/AppLockProvider";
import { useToast } from "../../../shared/providers/ToastProvider";
import { useAccessToken } from "../../auth/hooks/useAccessToken";
import { useBootstrap } from "../../auth/hooks/useBootstrap";
import {
  ProfileList,
  ProfileNavRow,
  ProfileListAction,
  ProfileSection,
  ProfileSwitchRow,
} from "../components/ProfilePrimitives";
import { SettingsPage } from "../components/SettingsPage";
import { IS_NATIVE_LIST } from "../../../shared/lib/native-list";
import { DevicesSheet } from "../components/DevicesSheet";
import { PasswordSheet } from "../components/PasswordSheet";
import { ProfileSkeleton } from "../components/ProfileSkeleton";
import { TwoFactorSheet } from "../components/TwoFactorSheet";
import { APP_LOCK_DESCRIPTION } from "../lib/device-copy";

const PENDING_ACCOUNT_DELETION_MESSAGE = "Waiting for a Super Admin to review it.";

/**
 * The security hub: a list of places, not a page of editors.
 *
 * This screen used to hold the password form, the 2FA enrollment flow, the app
 * lock, account deletion and the full session list on one scroll. The password,
 * two-factor and signed-in devices each open in a sheet, as everything inside a
 * settings page does (owner, 2026-12-27). Only the app-lock switch stays inline.
 */
export default function ProfileSecurityScreen({ embedded = false }: { embedded?: boolean } = {}) {
  useReturnToSplit(!embedded, "security");
  const accessToken = useAccessToken();
  const { pushToast } = useToast();
  const [openSheet, setOpenSheet] = useState<"password" | "twoFactor" | "devices" | null>(null);
  const [isConfirmingDeletion, setIsConfirmingDeletion] = useState(false);
  const [appLockToggling, setAppLockToggling] = useState(false);
  // Read through the same external store the lock itself runs on, rather than
  // mirroring it into local state in an effect — the two could disagree.
  const appLockEnabled = useAppLockEnabled();

  const profileQuery = useQuery({
    queryKey: mobileQueryKeys.profile(accessToken),
    queryFn: ({ signal }) => getProfile(accessToken!, signal),
    enabled: Boolean(accessToken),
  });
  const sessionsQuery = useQuery({
    queryKey: mobileQueryKeys.profileSessions(accessToken),
    queryFn: ({ signal }) => getProfileSessions(accessToken!, signal),
    enabled: Boolean(accessToken),
  });
  const bootstrapQuery = useBootstrap(accessToken);
  // Deletion is a super admin's decision, and a super admin deletes from the
  // web profile; every other member, people managers included, requests it.
  const isSuperAdmin = Boolean(bootstrapQuery.data?.permissions.canManageManagementAccess);
  // Offered only once the role is known: before the bootstrap answers, a Super
  // Admin would otherwise be shown the request meant for everyone else.
  const canRequestDeletion = Boolean(bootstrapQuery.data) && !isSuperAdmin;
  const deletionRequestMutation = useMutation({
    mutationFn: () =>
      createProfileChangeRequest(accessToken!, {
        type: "account_deletion",
        requestNote: "Account deletion requested from mobile profile.",
      }),
    onSuccess: async () => {
      await profileQuery.refetch();
      pushToast({
        tone: "success",
        message: "Deletion request sent",
      });
    },
    onError: (error) => {
      pushClientFriendlyErrorToast(pushToast, {
        error,
        title: "Couldn't request deletion",
        fallbackMessage: "Try again.",
      });
    },
  });
  const manualRefresh = useManualRefresh(() =>
    Promise.all([profileQuery.refetch(), sessionsQuery.refetch()]),
  );
  // Both queries in one gate: the session count is part of this page's first
  // paint, so waiting on it here is what stops the old second loading wave
  // (an inline "Loading" that appeared after the skeleton cleared).
  const contentState = useMobileContentState({
    hasData: Boolean(profileQuery.data && sessionsQuery.data),
    isLoading: profileQuery.isLoading || sessionsQuery.isLoading,
    error: profileQuery.error ?? sessionsQuery.error,
  });
  const activeSessionCount = sessionsQuery.data?.active.length ?? 0;

  async function toggleAppLock(next: boolean) {
    if (appLockToggling) return;
    setAppLockToggling(true);
    try {
      if (next) {
        const [hasHardware, isEnrolled] = await Promise.all([
          LocalAuthentication.hasHardwareAsync(),
          LocalAuthentication.isEnrolledAsync(),
        ]);
        if (!hasHardware || !isEnrolled) {
          pushToast({
            tone: "error",
            title: "Couldn't turn on app lock",
            message: "Set up a passcode or biometrics in your device settings first.",
          });
          return;
        }
      } else {
        // Whoever turns the lock off must be able to pass it. A device that can
        // no longer check at all is not locked anyway, so it may turn it off.
        const check = await confirmDeviceOwner("Turn off app lock");
        if (check === "failed") return;
      }
      await setAppLockEnabled(next);
      if (!next) await clearSavedStepUpPassword();
    } finally {
      setAppLockToggling(false);
    }
  }

  return (
    <SettingsPage
      art="security"
      caption="Protect your account and your organization's schedule with a strong password and two‑factor authentication."
      embedded={embedded}
      title="Security & sessions"
      refreshing={manualRefresh.isRefreshing}
      onRefresh={manualRefresh.refresh}
      scrollEnabled={contentState.kind !== "loading"}
    >
      {contentState.kind === "loading" ? (
        contentState.showSkeleton ? (
          <ProfileSkeleton
            sections={[
              { rows: 3, rowVariant: "nav" },
              ...(appLockUnsupported ? [] : [{ rows: 1, rowVariant: "toggle" as const }]),
            ]}
            showHero={false}
          />
        ) : null
      ) : contentState.kind === "error" ? (
        <StatusBanner
          actionLabel="Try again"
          body={contentState.message}
          cause={contentState.reason}
          fillScreen
          title="Couldn't load your security settings"
          variant="centered"
          onAction={() => {
            void profileQuery.refetch();
            void sessionsQuery.refetch();
          }}
        />
      ) : profileQuery.data ? (
        <>
          {profileQuery.data.pendingAccountDeletionRequest ? (
            <StatusBanner
              body={PENDING_ACCOUNT_DELETION_MESSAGE}
              title="Account deletion requested"
            />
          ) : null}

          <ProfileSection>
            <ProfileList>
              <ProfileNavRow
                iconName="key"
                label="Password"
                opensPage={false}
                onPress={() => setOpenSheet("password")}
              />
              <ProfileNavRow
                iconName="permissions"
                label="Two-factor authentication"
                opensPage={false}
                value={profileQuery.data.user.mfaEnabled ? "On" : "Off"}
                onPress={() => setOpenSheet("twoFactor")}
              />

              <ProfileNavRow
                iconName="phone"
                isLast
                label="Signed-in devices"
                opensPage={false}
                value={String(activeSessionCount)}
                onPress={() => setOpenSheet("devices")}
              />
            </ProfileList>
          </ProfileSection>

          {!appLockUnsupported ? (
            <ProfileSection>
              <ProfileList>
                <ProfileSwitchRow
                  accessibilityLabel="App lock"
                  detail={APP_LOCK_DESCRIPTION}
                  disabled={appLockToggling}
                  isLast
                  label="App lock"
                  value={appLockEnabled}
                  onValueChange={(next) => void toggleAppLock(next)}
                />
              </ProfileList>
            </ProfileSection>
          ) : null}

          {canRequestDeletion && !profileQuery.data.pendingAccountDeletionRequest ? (
            <ProfileSection>
              {IS_NATIVE_LIST ? (
                <ProfileList>
                  <ProfileListAction
                    align="center"
                    isLast
                    label="Request account deletion"
                    loading={deletionRequestMutation.isPending}
                    onPress={() => setIsConfirmingDeletion(true)}
                    tone="danger"
                  />
                </ProfileList>
              ) : (
                <Button
                  disabled={deletionRequestMutation.isPending}
                  label="Request account deletion"
                  loading={deletionRequestMutation.isPending}
                  onPress={() => setIsConfirmingDeletion(true)}
                  tone="danger"
                />
              )}
            </ProfileSection>
          ) : null}
        </>
      ) : null}
      <ConfirmationModal
        body="A Super Admin reviews the request before your account is deleted."
        confirmLabel="Request"
        confirmTone="danger"
        loading={deletionRequestMutation.isPending}
        onCancel={() => setIsConfirmingDeletion(false)}
        onConfirm={() => {
          setIsConfirmingDeletion(false);
          return deletionRequestMutation.mutateAsync();
        }}
        title="Request account deletion?"
        visible={isConfirmingDeletion}
      />
      <PasswordSheet
        mfaEnabled={Boolean(profileQuery.data?.user.mfaEnabled)}
        onDismiss={() => setOpenSheet(null)}
        visible={openSheet === "password"}
      />
      <TwoFactorSheet onDismiss={() => setOpenSheet(null)} visible={openSheet === "twoFactor"} />
      <DevicesSheet onDismiss={() => setOpenSheet(null)} visible={openSheet === "devices"} />
    </SettingsPage>
  );
}
