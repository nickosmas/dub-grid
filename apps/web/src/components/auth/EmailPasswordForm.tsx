"use client";

import Link from "next/link";
import { useState } from "react";
import { ButtonLoading } from "@/components/ButtonSpinner";
import { Form } from "@/components/Form";
import { PasswordInput } from "@/components/auth/PasswordInput";
import { useTeamHost } from "@/components/auth/team-host";

/**
 * The email + password sign-in form shared by the org and gridmaster login
 * flows. Manages its own show/hide-password state; the parent owns the
 * field values and submit handler.
 */
export function EmailPasswordForm({
  email,
  setEmail,
  password,
  setPassword,
  loading,
  onSubmit,
  submitLabel,
  forgotPasswordHref,
  error,
}: {
  email: string;
  setEmail: (v: string) => void;
  password: string;
  setPassword: (v: string) => void;
  loading: boolean;
  onSubmit: (e: React.FormEvent<HTMLFormElement>) => void;
  submitLabel: string;
  forgotPasswordHref?: string;
  /** Why the last try failed, shown above the button. */
  error?: string | null;
}) {
  const teamHost = useTeamHost();
  const [showPassword, setShowPassword] = useState(false);
  // Moving in place keeps the team's background, which a page load would change.
  const ForgotLink = teamHost ? Link : "a";
  const forgot = forgotPasswordHref ? (
    <ForgotLink href={forgotPasswordHref} className="dg-auth-link dg-auth-link--subtle">
      Forgot password?
    </ForgotLink>
  ) : null;
  return (
    <Form onSubmit={onSubmit} className="dg-auth-form dg-auth-form--narrow">
      <div>
        <label htmlFor="auth-email" className="dg-auth-field-label">
          Email
        </label>
        <input
          id="auth-email"
          type="email"
          required
          autoComplete="email"
          className="dg-auth-input"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </div>

      <div className={teamHost && forgot ? "dg-auth-password--forgot" : undefined}>
        <label htmlFor="auth-password" className="dg-auth-field-label">
          Password
        </label>
        <PasswordInput
          id="auth-password"
          placeholder=""
          value={password}
          onChange={setPassword}
          showPassword={showPassword}
          onToggle={() => setShowPassword((v) => !v)}
          autoComplete="current-password"
          minLength={1}
          disabled={loading}
        />
        {teamHost ? forgot : null}
      </div>

      {forgot && !teamHost ? <div className="dg-auth-forgot">{forgot}</div> : null}

      {error ? (
        <p role="alert" className="dg-form-error m-0!">
          {error}
        </p>
      ) : null}

      <button
        type="submit"
        disabled={loading}
        className="dg-btn dg-btn-primary dg-btn-lg dg-auth-submit"
      >
        <ButtonLoading
          loading={loading}
          spinnerColor="var(--dg-color-text-inverse)"
          spinnerSize={20}
        >
          {submitLabel}
        </ButtonLoading>
      </button>
    </Form>
  );
}
