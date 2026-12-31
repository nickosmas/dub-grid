import { useEffect, useMemo, useRef, useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  isRetryableAuthRecoveryError,
  mayHavePasswordUpdateCommitted,
} from "@dubgrid/client-errors";
import {
  EMAIL_OTP_LENGTH,
  PASSWORD_MISMATCH_MESSAGE,
  TOTP_CODE_LENGTH,
  getPasswordMismatchError,
  isPasswordAcceptable,
} from "@dubgrid/domain";
import type { TextInput } from "react-native";
import { Button } from "../../../shared/components/Button";
import { PasswordVisibilityButton } from "../../../shared/components/PasswordVisibilityButton";
import { requestPasswordRecovery, signOutMobileSessions } from "../../../shared/lib/api";
import { createEphemeralSupabaseClient } from "../../../shared/lib/supabase";
import { useToast } from "../../../shared/providers/ToastProvider";
import {
  AuthError,
  AuthActions,
  AuthFields,
  AuthHeader,
  AuthProgress,
  AuthShell,
  AuthStage,
} from "../components/AuthShell";
import { AuthField } from "../components/AuthField";
import { CodeBoxes } from "../components/CodeBoxes";
import { PasswordStrengthHints } from "../components/PasswordStrengthHints";
import { getRecoveryErrorMessage } from "../lib/recovery-errors";
import { settleMobileAuthAction } from "../lib/request-deadline";

const RESEND_COOLDOWN_SECONDS = 60;

type Stage = "link" | "code" | "factor" | "no-factor" | "password";

const NO_FACTOR_MESSAGE =
  "Couldn't find an authenticator app on this account. Contact support for help.";
const USED_LINK_MESSAGE = "That reset link has expired or was already used. Request a new code.";
const WRONG_FACTOR_CODE_MESSAGE =
  "That code didn't work. Check your authenticator app and try again.";

export default function ResetPasswordScreen() {
  const params = useLocalSearchParams<{ email?: string; tokenHash?: string }>();
  const email = params.email ?? "";
  // Set when a reset email's link opened the app: the link stands in for the code.
  const tokenHash = params.tokenHash?.trim() ?? "";
  const { pushToast } = useToast();

  const [stage, setStage] = useState<Stage>(tokenHash ? "link" : "code");
  const [code, setCode] = useState("");
  const [factorCode, setFactorCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(RESEND_COOLDOWN_SECONDS);

  const codeInputRef = useRef<TextInput>(null);
  const factorInputRef = useRef<TextInput>(null);
  const factorIdRef = useRef<string | null>(null);
  const passwordInputRef = useRef<TextInput>(null);
  const confirmPasswordInputRef = useRef<TextInput>(null);
  // Held from the verification itself: a timed-out update can still hold the
  // client's auth lock, and reading the session back would wait behind it.
  const recoveryAccessTokenRef = useRef<string | null>(null);

  /**
   * One client for the whole flow, and deliberately the *ephemeral* one.
   *
   * `verifyOtp({ type: "recovery" })` returns a real session. On the persistent
   * client that session lands in SecureStore, `AuthSessionProvider` picks it up,
   * and `LoginScreen`'s `if (accessToken) return <Redirect href="/(tabs)/home">`
   * fires, dropping the user into the tab tree mid-reset with no organization
   * session behind it. The ephemeral client holds the token in memory just long
   * enough for `updateUser`, and never persists it.
   */
  const supabase = useMemo<SupabaseClient>(() => createEphemeralSupabaseClient(), []);

  // Derived, not stored: the warning has to appear as the user types the
  // confirmation, not after they press Update and are told they wasted a tap.
  const mismatchError = getPasswordMismatchError(password, confirmPassword);
  const canSubmitPassword = isPasswordAcceptable(password) && mismatchError === null;

  const linkVerifiedRef = useRef(false);
  const [linkUnreachable, setLinkUnreachable] = useState(false);
  useEffect(() => {
    if (!tokenHash || linkVerifiedRef.current || linkUnreachable) return;
    linkVerifiedRef.current = true;
    void (async () => {
      try {
        // Single-use: a retry after a later step failed doesn't spend it again.
        if (!recoveryAccessTokenRef.current) {
          const { data, error: verifyError } = await settleMobileAuthAction(
            supabase.auth.verifyOtp({ token_hash: tokenHash, type: "recovery" }),
          );
          if (verifyError) throw verifyError;
          recoveryAccessTokenRef.current = data?.session?.access_token ?? null;
        }
        if (await needsSecondFactor()) {
          await openFactorStage();
          return;
        }
        setStage("password");
        setTimeout(() => passwordInputRef.current?.focus(), 0);
      } catch (caught) {
        if (isRetryableAuthRecoveryError(caught)) {
          linkVerifiedRef.current = false;
          setLinkUnreachable(true);
          return;
        }
        pushToast({ message: USED_LINK_MESSAGE, tone: "info" });
        router.replace("/(auth)/forgot-password");
      }
    })();
  }, [tokenHash, linkUnreachable]);

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const timer = setTimeout(() => setCooldown((current) => current - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  async function verifyCode(entered: string) {
    if (submitting || entered.length !== EMAIL_OTP_LENGTH) return;

    setError(null);
    setSubmitting(true);
    try {
      // The emailed code is single-use: once it has verified, a retry after a
      // failed lookup below only repeats the lookup (41b2/F-03).
      if (!recoveryAccessTokenRef.current) {
        const { data, error: verifyError } = await settleMobileAuthAction(
          supabase.auth.verifyOtp({
            email,
            token: entered,
            type: "recovery",
          }),
        );
        if (verifyError) throw verifyError;
        recoveryAccessTokenRef.current = data?.session?.access_token ?? null;
      }

      if (await needsSecondFactor()) {
        await openFactorStage();
        return;
      }
      setStage("password");
      setTimeout(() => passwordInputRef.current?.focus(), 0);
    } catch (caught) {
      setError(getRecoveryErrorMessage(caught));
      // A refused code clears for the next one. A connection failure, or a code
      // already spent on a lookup that failed, stays to be sent again.
      if (!recoveryAccessTokenRef.current && !isRetryableAuthRecoveryError(caught)) {
        setCode("");
        setTimeout(() => codeInputRef.current?.focus(), 0);
      }
    } finally {
      setSubmitting(false);
    }
  }

  // Supabase refuses a new password from a two-factor account's recovery
  // session until its authenticator code promotes the session to aal2 (41b2).
  async function needsSecondFactor(): Promise<boolean> {
    const { data, error: levelError } = await settleMobileAuthAction(
      supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
    );
    if (levelError) throw levelError;
    return data?.currentLevel === "aal1" && data.nextLevel === "aal2";
  }

  async function openFactorStage() {
    const { data, error: listError } = await settleMobileAuthAction(
      supabase.auth.mfa.listFactors(),
    );
    if (listError) throw listError;
    const factor = data?.totp.find((candidate) => candidate.status === "verified");
    if (!factor) {
      setError(null);
      setStage("no-factor");
      return;
    }
    factorIdRef.current = factor.id;
    setFactorCode("");
    setError(null);
    setStage("factor");
    setTimeout(() => factorInputRef.current?.focus(), 0);
  }

  async function verifyFactor(entered: string) {
    const factorId = factorIdRef.current;
    if (submitting || !factorId || entered.length !== TOTP_CODE_LENGTH) return;

    setError(null);
    setSubmitting(true);
    try {
      const { data, error: verifyError } = await settleMobileAuthAction(
        supabase.auth.mfa.challengeAndVerify({ factorId, code: entered }),
      );
      if (verifyError) throw verifyError;
      // The promoted session is the one the recovery sign-out must present.
      recoveryAccessTokenRef.current = data?.access_token ?? recoveryAccessTokenRef.current;
      setStage("password");
      setTimeout(() => passwordInputRef.current?.focus(), 0);
    } catch (caught) {
      const status = (caught as { status?: unknown } | null)?.status;
      setError(
        status === 400 || status === 422
          ? WRONG_FACTOR_CODE_MESSAGE
          : getRecoveryErrorMessage(caught),
      );
      if (!isRetryableAuthRecoveryError(caught)) {
        setFactorCode("");
        setTimeout(() => factorInputRef.current?.focus(), 0);
      }
    } finally {
      setSubmitting(false);
    }
  }

  function leaveRecovery() {
    // Not awaited: the ephemeral client may still hold its auth lock after a
    // timed-out request, and leaving must never wait on it (41b2/F-11).
    void settleMobileAuthAction(supabase.auth.signOut({ scope: "local" })).catch(() => undefined);
    router.replace("/(auth)/login");
  }

  async function resendCode() {
    if (resending) return;

    setError(null);
    setResending(true);
    try {
      // Through DubGrid's server, like the first request, so a resend meets the
      // same per-address and per-device limits. It answers the same whether or
      // not the address has an account, so the toast cannot promise a code.
      await settleMobileAuthAction(requestPasswordRecovery(email));

      setCooldown(RESEND_COOLDOWN_SECONDS);
      pushToast({ message: "If an account uses this email, we sent a new code.", tone: "info" });
    } catch (caught) {
      setError(getRecoveryErrorMessage(caught));
    } finally {
      setResending(false);
    }
  }

  async function savePassword() {
    if (submitting) return;

    if (!isPasswordAcceptable(password)) {
      setError("Choose a stronger password.");
      return;
    }
    if (mismatchError) {
      setError(PASSWORD_MISMATCH_MESSAGE);
      return;
    }

    setError(null);
    setSubmitting(true);
    let confirmed: boolean;
    try {
      const { error: updateError } = await settleMobileAuthAction(
        supabase.auth.updateUser({ password }),
      );
      if (updateError) throw updateError;
      confirmed = true;
    } catch (caught) {
      if ((caught as { code?: unknown } | null)?.code === "insufficient_aal") {
        setSubmitting(false);
        await openFactorStage().catch((factorError: unknown) =>
          setError(getRecoveryErrorMessage(factorError)),
        );
        return;
      }
      if (!mayHavePasswordUpdateCommitted(caught)) {
        setError(getRecoveryErrorMessage(caught));
        setSubmitting(false);
        return;
      }
      // The provider may have applied it after the deadline or before the
      // response was lost. A retry would replay a change that may be done, so
      // the flow finishes as if it were, and never re-enables the submit.
      confirmed = false;
    }
    await finishRecovery(confirmed);
  }

  /**
   * Revoke everywhere: a password reset usually means the old one was
   * compromised, so any session still holding it has to go. DubGrid records the
   * revocation too, or a copied access token keeps working until it expires.
   */
  async function finishRecovery(confirmed: boolean) {
    let revoked = false;
    try {
      const accessToken = recoveryAccessTokenRef.current;
      if (accessToken) {
        await signOutMobileSessions(accessToken, {
          scope: "global",
          reason: "password_recovery",
        });
        revoked = true;
      }
    } catch {
      revoked = false;
    }
    // Not awaited, as in `leaveRecovery`: the global revoke above already ended
    // this session, and the local sign-out only drops the ephemeral copy.
    void settleMobileAuthAction(supabase.auth.signOut({ scope: "local" })).catch(() => undefined);

    if (!confirmed) {
      pushToast({
        message:
          "Couldn't confirm the change. Try your new password. If it doesn't work, request a new code.",
        tone: "info",
      });
    } else if (revoked) {
      pushToast({ message: "Password updated. Sign in with your new password!", tone: "success" });
    } else {
      pushToast({
        message: "Your password changed. Sign in and check which devices are signed in.",
        tone: "info",
      });
    }
    router.replace("/(auth)/login");
  }

  return (
    <AuthShell>
      {stage === "link" ? (
        <AuthStage key="link">
          <AuthHeader
            subtitle={
              linkUnreachable
                ? "Couldn't check your reset link. Check your connection, then try again."
                : "Checking your reset link."
            }
            title="Reset your password"
          />
          {linkUnreachable ? (
            <Button label="Try again" onPress={() => setLinkUnreachable(false)} />
          ) : null}
        </AuthStage>
      ) : stage === "code" ? (
        <AuthStage key="code">
          <AuthHeader
            subtitle={
              email
                ? `We sent a ${EMAIL_OTP_LENGTH}-digit code to ${email}.`
                : "Enter the code from your email."
            }
            title="Enter your code"
          />

          <AuthFields>
            <CodeBoxes
              accessibilityLabel="Reset code"
              hasError={Boolean(error)}
              ref={codeInputRef}
              value={code}
              onChangeCode={(entered) => {
                if (submitting) return;
                setCode(entered);
                setError(null);
                // Verifies on the last digit, typed, pasted or autofilled.
                if (entered.length === EMAIL_OTP_LENGTH) void verifyCode(entered);
              }}
            />
            {error ? <AuthError message={error} /> : null}
          </AuthFields>

          <AuthActions
            primaryAction={
              // A whole code at rest is one a connection failure kept, with no
              // last digit left to type.
              code.length === EMAIL_OTP_LENGTH && !submitting ? (
                <Button label="Try again" onPress={() => verifyCode(code)} size="lg" />
              ) : undefined
            }
          >
            <Button
              disabled={cooldown > 0 || submitting || resending}
              label={cooldown > 0 ? `Resend code in ${cooldown}s` : "Resend code"}
              loading={resending}
              onPress={() => resendCode()}
              tone="link"
            />
            <Button
              disabled={submitting}
              label="Back to sign in"
              onPress={() => leaveRecovery()}
              tone="link"
            />
          </AuthActions>
          {submitting ? <AuthProgress>Checking your code</AuthProgress> : null}
        </AuthStage>
      ) : stage === "no-factor" ? (
        <AuthStage key="no-factor">
          <AuthHeader subtitle={NO_FACTOR_MESSAGE} title="We can't finish this reset" />
          <AuthActions
            primaryAction={
              <Button label="Back to sign in" onPress={() => leaveRecovery()} size="lg" />
            }
          />
        </AuthStage>
      ) : stage === "factor" ? (
        <AuthStage key="factor">
          <AuthHeader
            subtitle={<>Enter the {TOTP_CODE_LENGTH}-digit code from your authenticator app.</>}
            title="Enter your authenticator code"
          />

          <AuthFields>
            <CodeBoxes
              accessibilityLabel="Authenticator code"
              hasError={Boolean(error)}
              ref={factorInputRef}
              value={factorCode}
              onChangeCode={(entered) => {
                if (submitting) return;
                setFactorCode(entered);
                setError(null);
                // Verifies on the last digit, typed, pasted or autofilled.
                if (entered.length === TOTP_CODE_LENGTH) void verifyFactor(entered);
              }}
            />
            {error ? <AuthError message={error} /> : null}
          </AuthFields>

          <AuthActions
            primaryAction={
              // A whole code at rest is one a connection failure kept, with no
              // last digit left to type.
              factorCode.length === TOTP_CODE_LENGTH && !submitting ? (
                <Button label="Try again" onPress={() => verifyFactor(factorCode)} size="lg" />
              ) : undefined
            }
          >
            <Button
              disabled={submitting}
              label="Back to sign in"
              onPress={() => leaveRecovery()}
              tone="link"
            />
          </AuthActions>
          {submitting ? <AuthProgress>Checking your code</AuthProgress> : null}
        </AuthStage>
      ) : (
        <AuthStage key="password">
          <AuthHeader
            subtitle="Choose a password you haven't used before."
            title="Set a new password"
          />

          <AuthFields>
            <AuthField
              accessibilityLabel="New password"
              autoCapitalize="none"
              autoComplete="new-password"
              autoCorrect={false}
              hasError={Boolean(error)}
              onChangeText={(value) => {
                setPassword(value);
                if (error) setError(null);
              }}
              // `returnKeyType="next"` promised a focus advance the field never
              // made: with no `onSubmitEditing` the key only blurred, and
              // without `blurOnSubmit={false}` the keyboard closed on the way.
              blurOnSubmit={false}
              onSubmitEditing={() => confirmPasswordInputRef.current?.focus()}
              placeholder="New password"
              ref={passwordInputRef}
              returnKeyType="next"
              secureTextEntry={!showPassword}
              trailingAccessory={
                <PasswordVisibilityButton
                  visible={showPassword}
                  onToggle={() => setShowPassword((current) => !current)}
                />
              }
              value={password}
            />
            <AuthField
              accessibilityLabel="Confirm password"
              autoCapitalize="none"
              autoComplete="new-password"
              autoCorrect={false}
              hasError={Boolean(error) || Boolean(mismatchError)}
              onChangeText={(value) => {
                setConfirmPassword(value);
                if (error) setError(null);
              }}
              onSubmitEditing={() => void savePassword()}
              placeholder="Confirm password"
              ref={confirmPasswordInputRef}
              returnKeyType="go"
              secureTextEntry={!showPassword}
              value={confirmPassword}
            />
            {mismatchError ? <AuthError message={mismatchError} /> : null}
            <PasswordStrengthHints password={password} />
            {error ? <AuthError message={error} /> : null}
          </AuthFields>

          <AuthActions>
            <Button
              disabled={!canSubmitPassword}
              label="Update password"
              loading={submitting}
              onPress={() => savePassword()}
              size="lg"
            />
          </AuthActions>
        </AuthStage>
      )}
    </AuthShell>
  );
}
