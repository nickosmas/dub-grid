import { useMemo, useRef, useState } from "react";
import { ApiResponseError } from "@dubgrid/api-client";
import { mayHavePasswordUpdateCommitted } from "@dubgrid/client-errors";
import {
  getPasswordMismatchError,
  getPasswordStrengthHints,
  isPasswordAcceptable,
  passwordsMatch,
} from "@dubgrid/domain";
import type { TextInput } from "react-native";
import { StyleSheet, View } from "react-native";
import { AppIcon } from "../../../shared/components/AppIcon";
import { AppText } from "../../../shared/components/AppText";
import { BottomSheetModal, SheetHeader } from "../../../shared/components/BottomSheetModal";
import { Button } from "../../../shared/components/Button";
import { ConfirmationModal } from "../../../shared/components/ConfirmationModal";
import { InlineError } from "../../../shared/components/InlineError";
import { PasswordVisibilityButton } from "../../../shared/components/PasswordVisibilityButton";
import { Text } from "../../../shared/components/Text";
import { useUnsavedChangesGuard } from "../../../shared/hooks/useUnsavedChangesGuard";
import { requireMobileCredentialAssurance, signOutMobileSessions } from "../../../shared/lib/api";
import {
  disablePushForCurrentDevice,
  handleExpiredMobileSession,
} from "../../../shared/lib/auth-reset";
import { clearSavedStepUpPassword } from "../../../shared/lib/biometric-step-up";
import { getInlineErrorMessageOrToast } from "../../../shared/lib/errors";
import { reauthenticateMobileMfa } from "../../../shared/lib/mfa-lifecycle";
import { getSupabaseClient } from "../../../shared/lib/supabase";
import { useSheetColors } from "../../../shared/providers/ThemeModeProvider";
import { useToast } from "../../../shared/providers/ToastProvider";
import {
  mobileSheetText,
  mobileSpace,
  mobileText,
  type MobileColors,
} from "../../../shared/theme/tokens";
import { useAccessToken } from "../../auth/hooks/useAccessToken";
import { settleMobileAuthAction } from "../../auth/lib/request-deadline";
import { useMobileStepUpAction } from "../hooks/useMobileStepUpAction";
import { getMobileStepUpMethod } from "../lib/step-up";
import { ProfileTextInput } from "./ProfilePrimitives";

type Step =
  | "current"
  /** Only with two-factor on. */
  | "code"
  | "new"
  /** The password changed, but signing out every device failed. */
  | "signOut";

const TITLES: Record<Step, string> = {
  current: "Change password",
  code: "Change password",
  new: "New password",
  signOut: "Finish signing out",
};

const CONFIRM_AGAIN = "It's been a while. Enter your current password again.";

/** What the server refused, or null when it was something else. */
function getRefusedCredential(error: unknown, sentCode: boolean): "password" | "code" | null {
  if (!(error instanceof ApiResponseError) || error.status !== 403) return null;
  const code = (error.payload as { code?: unknown } | null)?.code;
  if (code === "WRONG_PASSWORD") return "password";
  if (code === "WRONG_CODE") return "code";
  // A server from before the codes: without a code to blame, it was the password.
  return code === undefined && !sentCode ? "password" : null;
}

/** What the password needs, under its field; a rule's mark fills once it's met. */
function PasswordRules({ password }: { password: string }) {
  const mobileColors = useSheetColors();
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
 * Changes the password: the current one first, then the authenticator code
 * when two-factor is on, then the new one with its rules (owner, 2026-12-26).
 * One eye shows both new fields, since they are read against each other.
 */
export function PasswordSheet({
  visible,
  mfaEnabled,
  onDismiss,
}: {
  visible: boolean;
  mfaEnabled: boolean;
  onDismiss: () => void;
}) {
  const mobileColors = useSheetColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const accessToken = useAccessToken();
  const { pushToast } = useToast();
  const stepUp = useMobileStepUpAction();
  const [step, setStep] = useState<Step>("current");
  const [currentPassword, setCurrentPassword] = useState("");
  const [code, setCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const confirmInputRef = useRef<TextInput>(null);
  /** The session signed in with the current password, which the change runs on. */
  const freshTokenRef = useRef<string | null>(null);
  // Set once the password has (or may have) changed. What is left is then only
  // the sign-out: repeating the update would replay a change that landed.
  const changedRef = useRef<{ unconfirmed: boolean } | null>(null);

  // Reset as it opens, so the sheet doesn't change under the closing slide.
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) {
      setStep(changedRef.current ? "signOut" : "current");
      setError(null);
      setShowCurrent(false);
      setShowNew(false);
    }
  }

  const mismatch = getPasswordMismatchError(newPassword, confirmPassword);
  const newPasswordReady =
    isPasswordAcceptable(newPassword) && passwordsMatch(newPassword, confirmPassword);

  const guard = useUnsavedChangesGuard({
    isDirty:
      step === "signOut" || (step === "new" && (newPassword !== "" || confirmPassword !== "")),
    disabled: busy,
    title: step === "signOut" ? "Leave without signing out?" : "Discard this password change?",
    body:
      step === "signOut"
        ? "Your password has already changed, but your other sessions are still signed in."
        : "Your password stays as it was.",
    ...(step === "signOut" ? { confirmLabel: "Leave", cancelLabel: "Stay" } : {}),
    onDiscard: () => {
      setCurrentPassword("");
      setCode("");
      setNewPassword("");
      setConfirmPassword("");
      freshTokenRef.current = null;
    },
    onClose: onDismiss,
  });

  function goTo(next: Step) {
    setError(null);
    setStep(next);
  }

  function showFailure(failure: unknown, fallbackMessage: string) {
    setError(getInlineErrorMessageOrToast(pushToast, { error: failure, fallbackMessage }));
  }

  /** Signs in again with what was typed, so the change runs on a new session (F-62). */
  async function confirmIdentity(withCode: boolean) {
    if (busy || !accessToken) return;
    setBusy(true);
    setError(null);
    try {
      const session = await reauthenticateMobileMfa(
        accessToken,
        currentPassword,
        withCode ? code : undefined,
      );
      freshTokenRef.current = session.access_token;
      goTo("new");
    } catch (failure) {
      if (getMobileStepUpMethod(failure) === "totp") {
        goTo("code");
        return;
      }
      const refused = getRefusedCredential(failure, withCode);
      setCode("");
      if (refused === "password") {
        setStep("current");
        setError("Wrong password.");
      } else if (refused === "code") {
        setError("Wrong code. Enter a new one.");
      } else {
        showFailure(failure, "Couldn't confirm your password. Try again.");
      }
    } finally {
      setBusy(false);
    }
  }

  function submitCurrent() {
    if (currentPassword === "") return;
    // The server checks the password together with the code, so with two-factor
    // on there is nothing to send yet.
    if (mfaEnabled) goTo("code");
    else void confirmIdentity(false);
  }

  function submitCode() {
    if (code.length === 6) void confirmIdentity(true);
  }

  async function updatePassword() {
    const freshToken = freshTokenRef.current;
    if (busy || !newPasswordReady || !freshToken) return;
    setBusy(true);
    setError(null);
    try {
      // The preflight must finish before calling Supabase's public mutation.
      // The mutation is never replayed after an ambiguous provider failure.
      await requireMobileCredentialAssurance(freshToken);
      let unconfirmed = false;
      try {
        const result = await settleMobileAuthAction(
          getSupabaseClient().auth.updateUser({
            password: newPassword,
            // Auth refuses a signed-in change without it; recovery is exempt.
            current_password: currentPassword,
          }),
        );
        if (result.error) throw result.error;
      } catch (updateError) {
        // A deadline or a lost response may hide an applied change, so it
        // finishes as one: every session signed out, never a retry (41b2).
        if (!mayHavePasswordUpdateCommitted(updateError)) throw updateError;
        unconfirmed = true;
      }
      // The copy Face ID releases is the old password now. Left in place, a
      // later identity check would offer it and be refused.
      await clearSavedStepUpPassword();
      changedRef.current = { unconfirmed };
    } catch (failure) {
      setBusy(false);
      if (getMobileStepUpMethod(failure)) {
        // Confirmed too long ago. The new password stays typed for the way back.
        setCurrentPassword("");
        setCode("");
        setStep("current");
        setError(CONFIRM_AGAIN);
        return;
      }
      showFailure(failure, "Couldn't update your password.");
      return;
    }
    await signOutEverywhere(freshToken);
    setBusy(false);
  }

  async function signOutEverywhere(token: string) {
    // Before the sign-out, while this device's token is still valid.
    await disablePushForCurrentDevice();
    try {
      await signOutMobileSessions(token, { scope: "global", reason: "password_change" });
    } catch {
      goTo("signOut");
      return;
    }
    if (changedRef.current?.unconfirmed) {
      pushToast({
        message:
          "Couldn't confirm the change, so you're signed out everywhere. Try your new password, then your old one.",
        tone: "info",
      });
    }
    // Every session is already revoked; this only clears the device.
    await handleExpiredMobileSession();
  }

  async function finishSigningOut() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await stepUp.run(async (actionAccessToken) => {
        await requireMobileCredentialAssurance(actionAccessToken);
        await signOutEverywhere(actionAccessToken);
      });
    } catch (failure) {
      showFailure(failure, "Couldn't sign out every device. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const footers: Record<Step, React.ReactNode> = {
    current: (
      <Button
        disabled={currentPassword === "" || busy}
        label="Continue"
        loading={busy}
        onPress={submitCurrent}
      />
    ),
    code: (
      <Button
        disabled={code.length !== 6 || busy}
        label="Continue"
        loading={busy}
        onPress={submitCode}
      />
    ),
    new: (
      <Button
        disabled={!newPasswordReady || busy}
        label="Update password"
        loading={busy}
        onPress={updatePassword}
      />
    ),
    signOut: (
      <Button
        disabled={busy}
        label="Sign out everywhere"
        loading={busy}
        onPress={finishSigningOut}
      />
    ),
  };

  return (
    <>
      <BottomSheetModal
        debugName="Change password"
        dismissDisabled={busy}
        footer={footers[step]}
        hasUnsavedChanges={guard.isDirty}
        header={
          <SheetHeader
            onBack={step === "code" ? () => goTo("current") : undefined}
            title={TITLES[step]}
          />
        }
        onDismiss={guard.requestClose}
        visible={visible && !stepUp.active}
      >
        <View style={styles.body}>
          {step === "current" ? (
            <>
              <AppText style={mobileSheetText} tone="secondary" variant="body">
                Enter your current password.
              </AppText>
              <ProfileTextInput
                autoCapitalize="none"
                autoComplete="current-password"
                autoCorrect={false}
                autoFocus
                error={error}
                label="Current password"
                onChangeText={(value) => {
                  setCurrentPassword(value);
                  setError(null);
                }}
                onSubmitEditing={submitCurrent}
                returnKeyType="next"
                secureTextEntry={!showCurrent}
                submitBehavior="submit"
                trailingAccessory={
                  <PasswordVisibilityButton
                    name="current password"
                    onToggle={() => setShowCurrent((shown) => !shown)}
                    visible={showCurrent}
                  />
                }
                value={currentPassword}
              />
            </>
          ) : null}
          {step === "code" ? (
            <>
              <AppText style={mobileSheetText} tone="secondary" variant="body">
                Enter the code from your authenticator app.
              </AppText>
              <ProfileTextInput
                autoComplete="one-time-code"
                autoFocus
                error={error}
                keyboardType="number-pad"
                label="Authenticator code"
                maxLength={6}
                onChangeText={(value) => {
                  setCode(value.replace(/\D/g, "").slice(0, 6));
                  setError(null);
                }}
                value={code}
              />
            </>
          ) : null}
          {step === "new" ? (
            <>
              <ProfileTextInput
                autoCapitalize="none"
                autoComplete="new-password"
                autoCorrect={false}
                autoFocus
                label="New password"
                onChangeText={setNewPassword}
                onSubmitEditing={() => confirmInputRef.current?.focus()}
                returnKeyType="next"
                secureTextEntry={!showNew}
                submitBehavior="submit"
                trailingAccessory={
                  <PasswordVisibilityButton
                    name="new password"
                    onToggle={() => setShowNew((shown) => !shown)}
                    visible={showNew}
                  />
                }
                value={newPassword}
              />
              <PasswordRules password={newPassword} />
              <ProfileTextInput
                autoCapitalize="none"
                autoComplete="new-password"
                autoCorrect={false}
                error={mismatch}
                label="Confirm new password"
                onChangeText={setConfirmPassword}
                onSubmitEditing={updatePassword}
                ref={confirmInputRef}
                returnKeyType="go"
                secureTextEntry={!showNew}
                value={confirmPassword}
              />
              <AppText style={mobileSheetText} tone="secondary" variant="body">
                This signs you out on every device.
              </AppText>
              {error ? <InlineError message={error} /> : null}
            </>
          ) : null}
          {step === "signOut" ? (
            <>
              <AppText style={mobileSheetText} tone="secondary" variant="body">
                Your password changed, but we couldn't sign out every device.
              </AppText>
              {error ? <InlineError message={error} /> : null}
            </>
          ) : null}
        </View>
      </BottomSheetModal>
      {stepUp.sheet}
      <ConfirmationModal {...guard.confirmationProps} />
    </>
  );
}

const createStyles = (mobileColors: MobileColors) =>
  StyleSheet.create({
    body: {
      gap: mobileSpace.md,
    },
    rules: {
      ...mobileSheetText,
      columnGap: mobileSpace.lg,
      flexDirection: "row",
      flexWrap: "wrap",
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
  });
