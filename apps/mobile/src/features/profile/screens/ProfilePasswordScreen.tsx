import { useMemo, useRef, useState } from "react";
import {
  PASSWORD_MISMATCH_MESSAGE,
  getPasswordMismatchError,
  getPasswordStrengthHints,
  isPasswordAcceptable,
  passwordsMatch,
} from "@dubgrid/domain";
import { useQuery } from "@tanstack/react-query";
import type { TextInput } from "react-native";
import { StyleSheet, View } from "react-native";
import { Text } from "../../../shared/components/Text";
import { Button } from "../../../shared/components/Button";
import { PasswordVisibilityButton } from "../../../shared/components/PasswordVisibilityButton";
import { ConfirmationModal } from "../../../shared/components/ConfirmationModal";
import { InlineError } from "../../../shared/components/InlineError";
import { Screen } from "../../../shared/components/Screen";
import { clearSavedStepUpPassword } from "../../../shared/lib/biometric-step-up";
import { StatusBanner } from "../../../shared/components/StatusBanner";
import {
  getProfile,
  requireMobileCredentialAssurance,
  signOutMobileSessions,
} from "../../../shared/lib/api";
import {
  disablePushForCurrentDevice,
  handleExpiredMobileSession,
} from "../../../shared/lib/auth-reset";
import { getInlineErrorMessageOrToast } from "../../../shared/lib/errors";
import { useMobileContentState } from "../../../shared/hooks/useMobileContentState";
import { mobileQueryKeys } from "../../../shared/lib/mobile-query-keys";
import { useNavigationDiscardGuard } from "../../../shared/hooks/useNavigationDiscardGuard";
import { useUnsavedChangesGuard } from "../../../shared/hooks/useUnsavedChangesGuard";
import { getSupabaseClient } from "../../../shared/lib/supabase";
import { mayHavePasswordUpdateCommitted } from "@dubgrid/client-errors";
import { settleMobileAuthAction } from "../../auth/lib/request-deadline";
import { useMobileColors, useSheetColors } from "../../../shared/providers/ThemeModeProvider";
import { useToast } from "../../../shared/providers/ToastProvider";
import {
  mobileSpace,
  mobileText,
  mobileTextWeighted,
  type MobileColors,
} from "../../../shared/theme/tokens";
import { useAccessToken } from "../../auth/hooks/useAccessToken";
import { ProfilePanel, ProfileTextInput } from "../components/ProfilePrimitives";
import { ProfileSkeleton } from "../components/ProfileSkeleton";
import { useMobileStepUpAction } from "../hooks/useMobileStepUpAction";
import { getMobileStepUpMethod } from "../lib/step-up";
import { reauthenticateMobileMfa } from "../../../shared/lib/mfa-lifecycle";
import { AppIcon } from "../../../shared/components/AppIcon";

/** What the password needs, on the page under its fields; a rule's mark fills once it's met. */
function PasswordRules({ password }: { password: string }) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);

  return (
    <View accessibilityLabel="Password rules" style={styles.rules}>
      {getPasswordStrengthHints(password).map((rule) => (
        <View
          accessible
          accessibilityLabel={`${rule.label}, ${rule.met ? "met" : "not met"}`}
          key={rule.id}
          style={styles.rule}
        >
          <AppIcon
            color={rule.met ? mobileColors.successText : mobileColors.textMuted}
            filled={rule.met}
            name={rule.met ? "success" : "unmet"}
            size={16}
          />
          <Text style={[styles.ruleText, rule.met && styles.ruleTextMet]}>{rule.label}</Text>
        </View>
      ))}
    </View>
  );
}

/**
 * Password change, as a pushed screen: the current password, then the new one
 * typed twice with its rules under it. One eye shows both of the new ones,
 * since they are read against each other.
 */
export default function ProfilePasswordScreen() {
  const mobileColors = useMobileColors();
  const sheetColors = useSheetColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const accessToken = useAccessToken();
  const { pushToast } = useToast();
  const stepUp = useMobileStepUpAction();
  const [currentPassword, setCurrentPassword] = useState("");
  const [code, setCode] = useState("");
  const [serverAskedForCode, setServerAskedForCode] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [isConfirming, setIsConfirming] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const codeInputRef = useRef<TextInput>(null);
  const newPasswordInputRef = useRef<TextInput>(null);
  const confirmPasswordInputRef = useRef<TextInput>(null);

  const profileQuery = useQuery({
    queryKey: mobileQueryKeys.profile(accessToken),
    queryFn: ({ signal }) => getProfile(accessToken!, signal),
    enabled: Boolean(accessToken),
  });
  const contentState = useMobileContentState({
    hasData: Boolean(profileQuery.data),
    isLoading: profileQuery.isLoading,
    error: profileQuery.error,
  });
  const confirmPasswordError = getPasswordMismatchError(newPassword, confirmPassword);
  // The same bar as the reset flow and web, via the shared rule. Gating on
  // length alone let a password the reset screen would reject enable this
  // submit, which is the exact drift `@dubgrid/domain/password` exists to stop.
  const needsCode = Boolean(profileQuery.data?.user.mfaEnabled) || serverAskedForCode;
  const passwordLooksReady =
    currentPassword !== "" &&
    (!needsCode || /^\d{6}$/.test(code)) &&
    isPasswordAcceptable(newPassword) &&
    passwordsMatch(newPassword, confirmPassword);

  // Set once the password has (or may have) changed. A retry after a failed
  // sign-out then finishes only the sign-out: repeating the update would
  // replay a change that already landed and be refused as a reused password.
  const passwordChangeRef = useRef<{ unconfirmed: boolean } | null>(null);
  // Mirrors the ref for rendering: once set, the fields lock and the only
  // action left is finishing the sign-out (41b2/F-02).
  const [passwordChanged, setPasswordChanged] = useState(false);

  // Anything typed into any of the three fields. Back navigation is the only
  // way off this screen, so without a guard a part-entered password change is
  // gone the moment a swipe is misread as a back gesture.
  const hasUnsavedChanges =
    currentPassword !== "" || code !== "" || newPassword !== "" || confirmPassword !== "";
  const guard = useUnsavedChangesGuard({
    isDirty: hasUnsavedChanges,
    disabled: passwordSaving,
    // After the change landed there is nothing left to discard, only a
    // sign-out left unfinished (41b2/F-09).
    title: passwordChanged ? "Leave without signing out?" : "Discard this password change?",
    body: passwordChanged
      ? "Your password has already changed, but your other sessions are still signed in."
      : "The password you were entering won't be saved.",
    onDiscard: () => {
      setCurrentPassword("");
      setCode("");
      setNewPassword("");
      setConfirmPassword("");
    },
  });
  useNavigationDiscardGuard(guard);

  function showPasswordError(message: string) {
    pushToast({ tone: "error", title: "Couldn't change password", message });
  }

  function requestPasswordChange() {
    if (passwordSaving) {
      return;
    }
    if (passwordChanged) {
      setConfirmError(null);
      setIsConfirming(true);
      return;
    }

    if (!isPasswordAcceptable(newPassword)) {
      // Same wording as the reset flow: the strength hints above the field
      // already name the specific rule that is still unmet.
      showPasswordError("Choose a stronger password.");
      return;
    }
    if (!passwordsMatch(newPassword, confirmPassword)) {
      showPasswordError(PASSWORD_MISMATCH_MESSAGE);
      return;
    }
    setConfirmError(null);
    setIsConfirming(true);
  }

  async function saveNewPassword() {
    if (passwordSaving) {
      return;
    }
    setPasswordSaving(true);
    setConfirmError(null);
    let isRedirecting = false;
    // Null when a failure's message already went to a toast (the network
    // case getInlineErrorMessageOrToast handles itself) — the dialog can
    // close then, the toast is the whole story. Any other string means the
    // dialog needs to stay open and show it.
    let inlineError: string | null = null;
    let failed = false;
    let identityCancelled = false;

    function fail(error: unknown, fallbackMessage: string) {
      failed = true;
      inlineError = getInlineErrorMessageOrToast(pushToast, { error, fallbackMessage });
      setConfirmError(inlineError);
    }

    try {
      let assuredAccessToken: string | null = null;
      if (!passwordChangeRef.current) {
        // Every change signs in again first, with the current password and any
        // authenticator code, so it runs on a brand-new session that
        // Supabase's secure password change always accepts (F-62).
        let session: { access_token: string };
        try {
          session = await reauthenticateMobileMfa(
            accessToken!,
            currentPassword,
            needsCode ? code : undefined,
          );
        } catch (reauthError) {
          if (getMobileStepUpMethod(reauthError) !== "totp") throw reauthError;
          setServerAskedForCode(true);
          pushToast({
            tone: "info",
            message: "Enter the code from your authenticator app to continue.",
          });
          return;
        }
        // The preflight must finish before calling Supabase's public mutation.
        // The mutation is never replayed after an ambiguous provider failure.
        await requireMobileCredentialAssurance(session.access_token);
        let unconfirmed = false;
        try {
          const updateResult = await settleMobileAuthAction(
            getSupabaseClient().auth.updateUser({
              password: newPassword,
              // Auth refuses a signed-in change without it; recovery is exempt.
              current_password: currentPassword,
            }),
          );
          if (updateResult.error) throw updateResult.error;
        } catch (updateError) {
          // A deadline or a lost response may hide an applied change, so it
          // finishes as one: every session signed out, never a retry (41b2).
          if (!mayHavePasswordUpdateCommitted(updateError)) throw updateError;
          unconfirmed = true;
        }
        // The copy Face ID releases is the old password now. Left in place, the
        // "Finish signing out" retry would offer it and be refused.
        await clearSavedStepUpPassword();
        passwordChangeRef.current = { unconfirmed };
        setPasswordChanged(true);
        assuredAccessToken = session.access_token;
      } else {
        // A retry only finishes the sign-out; it refreshes the assurance that needs.
        const completed = await stepUp.run(async (actionAccessToken) => {
          await requireMobileCredentialAssurance(actionAccessToken);
          assuredAccessToken = actionAccessToken;
        });
        if (!completed) {
          identityCancelled = true;
          return;
        }
      }
      const unconfirmed = passwordChangeRef.current?.unconfirmed ?? false;

      // Before the sign-out, while this device's token is still valid.
      await disablePushForCurrentDevice();

      try {
        if (!assuredAccessToken) throw new Error("Missing assured session");
        await signOutMobileSessions(assuredAccessToken, {
          scope: "global",
          reason: "password_change",
        });
      } catch {
        // Always inline, even for a network failure: the person must know the
        // password already changed before they decide what to do next.
        failed = true;
        inlineError = "Your password changed, but we couldn't sign out every device. Try again.";
        setConfirmError(inlineError);
        return;
      }

      isRedirecting = true;
      if (unconfirmed) {
        pushToast({
          message:
            "Couldn't confirm the change, so you're signed out everywhere. Try your new password, then your old one.",
          tone: "info",
        });
      }
      // Every session is already revoked; this only clears the device.
      await handleExpiredMobileSession();
    } catch (error) {
      isRedirecting = false;
      fail(error, "Couldn't update your password.");
    } finally {
      setPasswordSaving(false);
      // Stays open when there's an inline message to show, next to "Update
      // and sign out" for an immediate retry — closing unconditionally (as a
      // plain `finally` once did) meant a toast was the only trace of what
      // happened, easy to miss and gone once dismissed.
      if (!isRedirecting && !identityCancelled && !(failed && inlineError)) {
        setIsConfirming(false);
      }
    }
  }

  return (
    <Screen bottomPaddingMode="tabbed" scrollEnabled={contentState.kind !== "loading"}>
      {contentState.kind === "loading" ? (
        contentState.showSkeleton ? (
          <ProfileSkeleton
            sections={[{ rows: 3, rowVariant: "field", description: true }]}
            showHero={false}
          />
        ) : null
      ) : contentState.kind === "error" ? (
        <StatusBanner
          actionLabel="Try again"
          body={contentState.message}
          cause={contentState.reason}
          fillScreen
          title="Couldn't load your account"
          variant="centered"
          onAction={() => {
            void profileQuery.refetch();
          }}
        />
      ) : (
        <View style={styles.form}>
          <ProfilePanel>
            <ProfileTextInput
              autoCapitalize="none"
              autoComplete="current-password"
              autoCorrect={false}
              blurOnSubmit={false}
              editable={!passwordChanged}
              label="Current password"
              onChangeText={setCurrentPassword}
              onSubmitEditing={() =>
                (needsCode ? codeInputRef : newPasswordInputRef).current?.focus()
              }
              returnKeyType="next"
              secureTextEntry={!showCurrentPassword}
              trailingAccessory={
                <PasswordVisibilityButton
                  name="current password"
                  onToggle={() => setShowCurrentPassword((current) => !current)}
                  visible={showCurrentPassword}
                />
              }
              value={currentPassword}
            />
            {needsCode ? (
              <ProfileTextInput
                autoComplete="one-time-code"
                editable={!passwordChanged}
                keyboardType="number-pad"
                label="Authenticator code"
                maxLength={6}
                onChangeText={(value) => setCode(value.replace(/\D/g, "").slice(0, 6))}
                placeholder="6-digit code"
                ref={codeInputRef}
                value={code}
              />
            ) : null}
          </ProfilePanel>
          <View style={styles.newPassword}>
            <ProfilePanel>
              <ProfileTextInput
                autoCapitalize="none"
                autoComplete="new-password"
                autoCorrect={false}
                blurOnSubmit={false}
                editable={!passwordChanged}
                label="New password"
                onChangeText={setNewPassword}
                onSubmitEditing={() => confirmPasswordInputRef.current?.focus()}
                ref={newPasswordInputRef}
                returnKeyType="next"
                secureTextEntry={!showNewPassword}
                trailingAccessory={
                  <PasswordVisibilityButton
                    name="new password"
                    onToggle={() => setShowNewPassword((current) => !current)}
                    visible={showNewPassword}
                  />
                }
                value={newPassword}
              />
              <ProfileTextInput
                autoCapitalize="none"
                autoComplete="new-password"
                autoCorrect={false}
                editable={!passwordChanged}
                error={confirmPasswordError}
                label="Confirm new password"
                onChangeText={setConfirmPassword}
                onSubmitEditing={() => {
                  if (passwordLooksReady) requestPasswordChange();
                }}
                ref={confirmPasswordInputRef}
                returnKeyType="go"
                secureTextEntry={!showNewPassword}
                value={confirmPassword}
              />
            </ProfilePanel>
            <PasswordRules password={newPassword} />
          </View>
          <Button
            disabled={(!passwordChanged && !passwordLooksReady) || passwordSaving}
            label={passwordChanged ? "Finish signing out" : "Update password"}
            loading={passwordSaving}
            onPress={requestPasswordChange}
            size="lg"
          />
        </View>
      )}
      <ConfirmationModal
        body={
          passwordChanged
            ? "Your password has already changed."
            : "You'll be signed out on every device, including this one."
        }
        confirmLabel={passwordChanged ? "Sign out everywhere" : "Update and sign out"}
        confirmTone="warning"
        iconName="key"
        loading={passwordSaving}
        onCancel={() => {
          setIsConfirming(false);
          setConfirmError(null);
        }}
        onConfirm={() => saveNewPassword()}
        title={passwordChanged ? "Finish signing out?" : "Update password?"}
        visible={isConfirming && !stepUp.active}
      >
        {confirmError ? (
          <View style={styles.confirmErrorBlock}>
            <Text style={[styles.confirmErrorTitle, { color: sheetColors.dangerText }]}>
              {passwordChanged ? "Couldn't sign out every device" : "Couldn't change password"}
            </Text>
            <InlineError message={confirmError} />
          </View>
        ) : null}
      </ConfirmationModal>
      {stepUp.sheet}
      <ConfirmationModal {...guard.confirmationProps} />
    </Screen>
  );
}

const createStyles = (mobileColors: MobileColors) =>
  StyleSheet.create({
    form: {
      gap: mobileSpace.xl,
    },
    newPassword: {
      gap: mobileSpace.md,
    },
    rules: {
      columnGap: mobileSpace.lg,
      flexDirection: "row",
      flexWrap: "wrap",
      paddingHorizontal: mobileSpace.lg,
      rowGap: mobileSpace.sm,
    },
    rule: {
      alignItems: "center",
      flexDirection: "row",
      gap: mobileSpace.xs,
    },
    ruleText: {
      ...mobileText.meta,
      color: mobileColors.textMuted,
      flexShrink: 1,
    },
    ruleTextMet: {
      color: mobileColors.successText,
    },
    confirmErrorBlock: {
      gap: 4,
    },
    confirmErrorTitle: {
      ...mobileTextWeighted("body", "semibold"),
      color: mobileColors.dangerText,
    },
  });
