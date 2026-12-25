"use client";

import { useCallback, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { getPasswordMismatchError, isPasswordAcceptable } from "@dubgrid/domain";
import { mayHavePasswordUpdateCommitted } from "@dubgrid/client-errors";

import { Form } from "@/components/Form";
import { Button } from "@/components/Button";
import { MaybeHint } from "@/components/ui/hint";
import ConfirmDialog from "@/components/ConfirmDialog";
import { ButtonLoading } from "@/components/ButtonSpinner";
import { PasswordInput } from "@/components/auth/PasswordInput";
import { PasswordStrength } from "@/components/auth/PasswordStrength";
import { MFASetup } from "@/components/profile/MFASetup";
import { SessionList } from "@/components/profile/SessionList";
import { getEditorDismissLabel } from "@/components/ui/editor-action-labels";
import { extractErrorMessage } from "@/lib/error-handling";
import { settleWithRequestTimeout } from "@/lib/fetch-with-timeout";
import { useIsInSandbox, useLogout } from "@/hooks";
import { useStepUpAction } from "@/hooks/useStepUpAction";
import { getStepUpMethod } from "@/features/account/client/step-up";
import { queryKeys } from "@/lib/query-keys";
import {
  reauthenticateBrowserMfa,
  requireCredentialAssurance,
  updateBrowserUserPassword,
  signOutAccountSessions,
  type SelfProfileRecord,
} from "@/features/account/client";
import type { User } from "@supabase/supabase-js";
import type { Dispatch, SetStateAction } from "react";

interface SecurityPanelProps {
  user: User | null;
  profile: SelfProfileRecord | null;
  setProfile: Dispatch<SetStateAction<SelfProfileRecord | null>>;
}

export function SecurityPanel({ user, profile, setProfile }: SecurityPanelProps) {
  const { signOut } = useLogout();
  const stepUp = useStepUpAction();
  const isInSandbox = useIsInSandbox();
  const queryClient = useQueryClient();
  const mfaEnabled = profile?.mfa_enabled ?? false;

  const [showPasswordForm, setShowPasswordForm] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [code, setCode] = useState("");
  const [serverAskedForCode, setServerAskedForCode] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState(false);
  const [signingOut, setSigningOut] = useState<"others" | "global" | null>(null);
  const [pendingSessionSignOut, setPendingSessionSignOut] = useState<"others" | "global" | null>(
    null,
  );
  const [otherSessionCount, setOtherSessionCount] = useState<number | null>(null);

  const handleOtherSessionCountChange = useCallback((count: number) => {
    setOtherSessionCount(count);
  }, []);

  const needsCode = mfaEnabled || serverAskedForCode;
  const hasPasswordChanges =
    currentPassword.length > 0 ||
    code.length > 0 ||
    newPassword.length > 0 ||
    confirmPassword.length > 0;

  function clearFields() {
    setCurrentPassword("");
    setCode("");
    setNewPassword("");
    setConfirmPassword("");
    setShowPassword(false);
  }

  function openForm() {
    setError(null);
    clearFields();
    setShowPasswordForm(true);
  }

  function closeForm() {
    setError(null);
    clearFields();
    setShowPasswordForm(false);
  }

  function discardChanges() {
    setError(null);
    clearFields();
  }

  // Derived so the warning appears as the user types the confirmation, matching
  // the mobile in-app change screen.
  const mismatchError = getPasswordMismatchError(newPassword, confirmPassword);
  const canSubmitPassword =
    currentPassword.length > 0 &&
    (!needsCode || /^\d{6}$/.test(code)) &&
    isPasswordAcceptable(newPassword) &&
    mismatchError === null;

  function requestPasswordChange(e: FormEvent) {
    e.preventDefault();
    if (saving) return;
    setError(null);
    if (mismatchError) return setError(mismatchError);
    if (!isPasswordAcceptable(newPassword)) return setError("Choose a stronger password.");
    setPendingConfirm(true);
  }

  async function handlePasswordChange() {
    if (saving) return;
    setError(null);
    setSaving(true);
    let passwordUpdated = false;
    let shouldRedirect = false;
    let unconfirmed = false;
    try {
      // Every change signs in again first, with the current password and any
      // authenticator code, so it runs on a brand-new session that Supabase's
      // secure password change always accepts (F-62).
      let session: { access_token: string };
      try {
        session = await settleWithRequestTimeout(
          reauthenticateBrowserMfa(currentPassword, needsCode ? code : undefined),
        );
      } catch (reauthError) {
        // Back to the form, where the message and any code field are.
        setPendingConfirm(false);
        if (getStepUpMethod(reauthError) === "totp") {
          setServerAskedForCode(true);
          setError("Enter the code from your authenticator app to continue.");
        } else {
          setError(
            extractErrorMessage(reauthError, "We couldn't confirm your password. Try again."),
          );
        }
        return;
      }
      // The preflight must finish before calling Supabase's public mutation.
      // The mutation is never automatically replayed after an ambiguous error.
      await requireCredentialAssurance(session.access_token);
      try {
        await settleWithRequestTimeout(updateBrowserUserPassword(newPassword, currentPassword));
      } catch (updateError) {
        // A lost response or a deadline may hide an applied change, so it
        // finishes as one: everywhere signed out, never a retry (41b2).
        if (!mayHavePasswordUpdateCommitted(updateError)) throw updateError;
        unconfirmed = true;
      }
      passwordUpdated = true;
      shouldRedirect = true;
      // Rotate session everywhere after a password change. /goodbye handles teardown.
      signOut({
        scope: "global",
        reason: unconfirmed ? "password-unconfirmed" : "password-changed",
      });
    } catch (err) {
      const msg = extractErrorMessage(err, "").toLowerCase();
      if (msg.includes("same") || msg.includes("different")) {
        setError("New password must be different from your current password.");
      } else if (msg.includes("reauthentication") || msg.includes("recently")) {
        setError("Sign out and sign in again before changing your password.");
      } else if (msg.includes("weak") || msg.includes("short")) {
        setError("That password is too weak. Choose a stronger one.");
      } else {
        toast.error(
          passwordUpdated
            ? "Password updated, but we couldn't sign you out. Sign out and sign in again."
            : "We couldn't update your password. Try again.",
        );
      }
    } finally {
      if (!shouldRedirect) {
        setSaving(false);
      }
    }
  }

  async function handleSessionSignOut(scope: "others" | "global") {
    if (signingOut !== null) return;
    setSigningOut(scope);
    try {
      const completed = await stepUp.run((token) => signOutAccountSessions(scope, token));
      if (!completed) return;
      setPendingSessionSignOut(null);
      if (scope === "global") {
        // The protected bulk mutation finished before navigation and teardown.
        signOut({ scope: "local" });
      } else {
        setOtherSessionCount(0);
        toast.success("Your other devices are signed out.");
      }
    } catch {
      toast.error(
        "We couldn't sign out every device. Check which devices are still signed in, then try again.",
      );
    } finally {
      setSigningOut(null);
      // Password confirmation can replace the current browser session even
      // when the action is subsequently cancelled or fails.
      if (user)
        void queryClient.invalidateQueries({ queryKey: queryKeys.account.sessions(user.id) });
    }
  }

  return (
    <>
      <section aria-labelledby="security-sign-in-title" className="dg-card">
        <div className="dg-card-header">
          <h2 id="security-sign-in-title" className="dg-card-title">
            Password and two-factor
          </h2>
        </div>
        <div className="divide-y divide-[var(--dg-color-border-light)]">
          <div className="dg-card-body">
            <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-[14px] font-medium text-[var(--dg-color-text-primary)]">
                    Password
                  </div>
                  <p className="dg-card-description">
                    Choose a strong password: at least 10 characters with a lowercase letter, an
                    uppercase letter, a number and a symbol.
                  </p>
                </div>
                {!showPasswordForm && (
                  <MaybeHint
                    content={isInSandbox ? "Exit Practice Mode to change your password" : null}
                  >
                    <Button
                      type="button"
                      onClick={openForm}
                      disabled={isInSandbox}
                      className="dg-btn dg-btn-secondary dg-btn-sm self-start"
                    >
                      Change password
                    </Button>
                  </MaybeHint>
                )}
              </div>

              {showPasswordForm && (
                <Form
                  onSubmit={requestPasswordChange}
                  style={{ display: "flex", flexDirection: "column", gap: 14 }}
                >
                  <div>
                    <label className="dg-label" htmlFor="security-current-password">
                      Current Password
                    </label>
                    <PasswordInput
                      id="security-current-password"
                      placeholder="Enter your current password"
                      value={currentPassword}
                      onChange={setCurrentPassword}
                      showPassword={showPassword}
                      onToggle={() => setShowPassword((v) => !v)}
                      autoComplete="current-password"
                      className="dg-input"
                    />
                  </div>
                  {needsCode && (
                    <div>
                      <label className="dg-label" htmlFor="security-authenticator-code">
                        Authenticator Code
                      </label>
                      <input
                        id="security-authenticator-code"
                        className="dg-input dg-tabular-nums"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        maxLength={6}
                        placeholder="6-digit code"
                        value={code}
                        onChange={(event) =>
                          setCode(event.target.value.replace(/\D/g, "").slice(0, 6))
                        }
                      />
                    </div>
                  )}
                  <div>
                    <label className="dg-label">New Password</label>
                    <PasswordInput
                      placeholder="Enter new password"
                      value={newPassword}
                      onChange={setNewPassword}
                      showPassword={showPassword}
                      onToggle={() => setShowPassword((v) => !v)}
                      autoComplete="new-password"
                      ariaDescribedBy="password-strength-label password-strength-hints"
                      className="dg-input"
                    />
                    <PasswordStrength password={newPassword} />
                  </div>
                  <div>
                    <label className="dg-label">Confirm New Password</label>
                    <PasswordInput
                      placeholder="Confirm new password"
                      value={confirmPassword}
                      onChange={setConfirmPassword}
                      showPassword={showPassword}
                      onToggle={() => setShowPassword((v) => !v)}
                      ariaDescribedBy={mismatchError ? "security-confirm-error" : undefined}
                      autoComplete="new-password"
                      className="dg-input"
                    />
                    {mismatchError && (
                      <p className="dg-form-error" id="security-confirm-error">
                        {mismatchError}
                      </p>
                    )}
                  </div>
                  {error && <p className="dg-form-error">{error}</p>}
                  <div className="dg-footer-bar dg-footer-bar--bleed flex flex-wrap justify-end gap-2">
                    <Button
                      type="button"
                      onClick={hasPasswordChanges ? discardChanges : closeForm}
                      className="dg-btn dg-btn-secondary dg-btn-sm"
                    >
                      {getEditorDismissLabel({ hasUnsavedChanges: hasPasswordChanges })}
                    </Button>
                    <button
                      type="submit"
                      disabled={saving || !canSubmitPassword}
                      className="dg-btn dg-btn-primary dg-btn-sm"
                    >
                      <ButtonLoading
                        loading={saving}
                        spinnerColor="var(--dg-color-text-inverse)"
                        spinnerSize={16}
                      >
                        Update Password
                      </ButtonLoading>
                    </button>
                  </div>
                </Form>
              )}
            </div>
          </div>

          <div className="dg-card-body">
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div>
                <div className="text-[14px] font-medium text-[var(--dg-color-text-primary)]">
                  Two-factor authentication
                </div>
              </div>
              {isInSandbox ? (
                <p className="dg-card-description">Exit Practice Mode to change this.</p>
              ) : (
                <MFASetup
                  mfaEnabled={mfaEnabled}
                  onStatusChange={(enabled) => {
                    setProfile((current) => ({
                      first_name: current?.first_name ?? null,
                      last_name: current?.last_name ?? null,
                      mfa_enabled: enabled,
                    }));
                    if (user) {
                      void queryClient.invalidateQueries({
                        queryKey: queryKeys.account.all(user.id),
                      });
                    }
                  }}
                />
              )}
            </div>
          </div>
        </div>
      </section>

      <section aria-labelledby="security-devices-title" className="dg-card">
        <div className="dg-card-header">
          <div>
            <h2 id="security-devices-title" className="dg-card-title">
              Devices
            </h2>
          </div>
        </div>
        <div className="dg-card-body">
          <SessionList onOtherSessionCountChange={handleOtherSessionCountChange} />
        </div>
        <div className="dg-card-body grid grid-cols-2 gap-3 border-t border-[var(--dg-color-border-light)]">
          <MaybeHint
            content={
              signingOut === null && otherSessionCount === 0
                ? "You're signed in on this device only"
                : null
            }
          >
            <Button
              type="button"
              onClick={() => setPendingSessionSignOut("others")}
              disabled={signingOut !== null || otherSessionCount === 0}
              className="dg-btn dg-btn-secondary dg-btn-sm min-w-0"
            >
              <ButtonLoading loading={signingOut === "others"} spinnerSize={14}>
                Sign out other devices
              </ButtonLoading>
            </Button>
          </MaybeHint>
          <Button
            type="button"
            onClick={() => setPendingSessionSignOut("global")}
            disabled={signingOut !== null}
            className="dg-btn dg-btn-danger dg-btn-sm min-w-0"
          >
            <ButtonLoading loading={signingOut === "global"} spinnerSize={14}>
              Sign out all devices
            </ButtonLoading>
          </Button>
        </div>
      </section>

      {pendingConfirm && !stepUp.dialog && (
        <ConfirmDialog
          title="Update password?"
          message="You'll be signed out of every session."
          confirmLabel="Update and sign out"
          variant="warning"
          isLoading={saving}
          onConfirm={() => handlePasswordChange()}
          onCancel={() => {
            if (!saving) setPendingConfirm(false);
          }}
        />
      )}
      {stepUp.dialog}
      {pendingSessionSignOut && !stepUp.dialog && (
        <ConfirmDialog
          title={
            pendingSessionSignOut === "others" ? "Sign out other devices?" : "Sign out all devices?"
          }
          message={
            pendingSessionSignOut === "global" ? "You'll need to sign in again here." : undefined
          }
          confirmLabel="Sign out"
          variant="danger"
          isLoading={signingOut === pendingSessionSignOut}
          onConfirm={() => handleSessionSignOut(pendingSessionSignOut)}
          onCancel={() => {
            if (signingOut === null) setPendingSessionSignOut(null);
          }}
        />
      )}
    </>
  );
}
