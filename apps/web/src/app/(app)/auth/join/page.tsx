"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getPasswordMismatchError, isPasswordAcceptable } from "@dubgrid/domain";
import { ButtonLoading } from "@/components/ButtonSpinner";
import { Form } from "@/components/Form";
import { DubGridStackedLockup } from "@/components/Logo";
import { ApexLandingLink } from "@/components/auth/ApexLandingLink";
import { Card, PageShell } from "@/components/auth/AuthCard";
import { AuthStateCard } from "@/components/auth/AuthStateCard";
import { PasswordInput } from "@/components/auth/PasswordInput";
import { PasswordStrength } from "@/components/auth/PasswordStrength";
import { acceptTeamInvitation, fetchTeamInvitation } from "@/features/account/client";
import { ACTION_SIGN_IN } from "@/lib/action-copy";
import { scrubBrowserSecretQuery } from "@/lib/auth/browser-secret-query";
import { DEAD_INVITATION_CODE } from "@/lib/auth/dead-invitation";
import { formatClientErrorMessage } from "@/lib/client-facing";

type PageState = "loading" | "unreachable" | "dead" | "form" | "done";

const isDead = (error: unknown) =>
  (error as { code?: unknown } | null)?.code === DEAD_INVITATION_CODE;

/** Where an invitation to the DubGrid team opens: it sets the account's first password. */
export default function JoinTeamPage() {
  const [state, setState] = useState<PageState>("loading");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const token = useRef<string | null>(null);
  const started = useRef(false);

  const check = useCallback(async () => {
    if (!token.current) return setState("dead");
    setState("loading");
    try {
      setEmail((await fetchTeamInvitation(token.current)).email);
      setState("form");
    } catch (error) {
      setState(isDead(error) ? "dead" : "unreachable");
    }
  }, []);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    token.current = scrubBrowserSecretQuery(["token"]).token ?? null;
    void check();
  }, [check]);

  const mismatch = getPasswordMismatchError(password, confirmation);
  const canSubmit = isPasswordAcceptable(password) && mismatch === null;

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (saving || !canSubmit || !token.current) return;
    setSaving(true);
    setFormError(null);
    try {
      await acceptTeamInvitation(token.current, password);
      setState("done");
    } catch (error) {
      if (isDead(error)) setState("dead");
      else setFormError(formatClientErrorMessage(error, "Couldn't set your password. Try again."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <PageShell>
      <Card>
        <ApexLandingLink className="dg-auth-logo-block dg-auth-logo-block--compact">
          <DubGridStackedLockup />
        </ApexLandingLink>
        {state === "loading" ? (
          <AuthStateCard icon="spinner" heading="Opening your invitation" />
        ) : state === "unreachable" ? (
          <AuthStateCard
            heading="Check your connection"
            message="Couldn't open this invitation."
            primaryCta={{ label: "Try again", onClick: () => void check() }}
          />
        ) : state === "dead" ? (
          <AuthStateCard
            heading="This invitation no longer works"
            message="It may have run out, been used, or been replaced by a newer one. Ask whoever invited you to send another. If you already set a password, sign in."
            primaryCta={{ label: ACTION_SIGN_IN, href: "/login" }}
          />
        ) : state === "done" ? (
          <AuthStateCard
            icon="check"
            heading="Password set"
            message="Sign in, then set up two-factor."
            primaryCta={{ label: ACTION_SIGN_IN, href: "/login" }}
          />
        ) : (
          <>
            <h1 className="dg-auth-heading dg-auth-page-heading">Join the DubGrid team</h1>
            <p className="dg-auth-description">
              Set a password for {email}: at least 10 characters with a lowercase letter, an
              uppercase letter, a number and a symbol.
            </p>
            <Form onSubmit={handleSubmit} className="dg-auth-form">
              <input type="hidden" name="email" autoComplete="username" value={email} readOnly />
              <div>
                <label htmlFor="join-password" className="dg-auth-field-label">
                  Password
                </label>
                <PasswordInput
                  id="join-password"
                  placeholder="Enter password"
                  value={password}
                  onChange={setPassword}
                  showPassword={showPassword}
                  onToggle={() => setShowPassword((shown) => !shown)}
                  autoComplete="new-password"
                  ariaDescribedBy={
                    "password-strength-label password-strength-hints" +
                    (formError ? " join-form-error" : "")
                  }
                  disabled={saving}
                />
                {password.length > 0 && <PasswordStrength password={password} />}
              </div>
              <div>
                <label htmlFor="join-confirm-password" className="dg-auth-field-label">
                  Confirm password
                </label>
                <PasswordInput
                  id="join-confirm-password"
                  placeholder="Confirm password"
                  value={confirmation}
                  onChange={setConfirmation}
                  showPassword={showPassword}
                  onToggle={() => setShowPassword((shown) => !shown)}
                  autoComplete="new-password"
                  ariaDescribedBy={mismatch ? "join-confirm-error" : undefined}
                  disabled={saving}
                />
                {mismatch && (
                  <p className="dg-form-error" id="join-confirm-error">
                    {mismatch}
                  </p>
                )}
              </div>
              {formError && (
                <p className="dg-form-error" id="join-form-error" role="alert">
                  {formError}
                </p>
              )}
              <button
                type="submit"
                disabled={saving || !canSubmit}
                className="dg-btn dg-btn-primary dg-btn-lg dg-auth-submit"
              >
                <ButtonLoading
                  loading={saving}
                  spinnerColor="var(--dg-color-text-inverse)"
                  spinnerSize={20}
                >
                  Set password
                </ButtonLoading>
              </button>
            </Form>
          </>
        )}
      </Card>
    </PageShell>
  );
}
