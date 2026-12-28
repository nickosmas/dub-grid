"use client";

import { useCallback, useState, useEffect, useRef } from "react";
import { ButtonLoading } from "@/components/ButtonSpinner";
import { Form } from "@/components/Form";
import { Button } from "@/components/Button";
import { DubGridStackedLockup } from "@/components/Logo";
import { PageShell, Card } from "@/components/auth/AuthCard";
import { useTeamHost } from "@/components/auth/team-host";
import { ApexLandingLink } from "@/components/auth/ApexLandingLink";
import { OrganizationBadge } from "@/components/auth/OrganizationBadge";
import { ShieldCheck } from "lucide-react";
import {
  listBrowserMfaFactors,
  setBrowserSession,
  verifyBrowserTotpEnrollment,
} from "@/features/account/client";
import { settleWithRequestTimeout } from "@/lib/fetch-with-timeout";
import { getWebAuthRecoveryMessage } from "@/lib/auth-recovery";
import { isRetryableAuthRecoveryError } from "@dubgrid/client-errors";

interface MFAVerifyProps {
  /** Called after successful MFA verification. Awaited so the button stays
   * in its loading state until any post-verification navigation happens. */
  onVerified: () => void | Promise<void>;
  /** Called when user wants to go back to login */
  onCancel: () => void;
  /** The verified authenticator, when the caller already knows it; saves listing them. */
  factorId?: string | null;
  /** Optional: organization slug shown in the UI */
  orgSlug?: string;
  /** Optional: base domain for display */
  baseDomain?: string;
}

/** Matches who may manage whom on the team. */
const WHO_CAN_RESET = [
  ["Owners", "Ask another Owner"],
  ["Administrators", "Ask an Owner"],
  ["Everyone else", "Ask an Administrator or an Owner"],
] as const;

export function MFAVerify({
  onVerified,
  onCancel,
  factorId: knownFactorId = null,
  orgSlug,
  baseDomain,
}: MFAVerifyProps) {
  const teamHost = useTeamHost();
  const [lost, setLost] = useState(false);
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [factorId, setFactorId] = useState<string | null>(knownFactorId);
  const [factorLoading, setFactorLoading] = useState(knownFactorId === null);
  const [factorError, setFactorError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const verifyingRef = useRef(false);
  const loadingFactorsRef = useRef(false);

  const loadFactors = useCallback(async () => {
    if (loadingFactorsRef.current) return;
    loadingFactorsRef.current = true;
    setFactorLoading(true);
    setFactorError(null);
    try {
      const { data, error: listError } = await settleWithRequestTimeout(listBrowserMfaFactors());
      if (listError) throw listError;
      const totpFactor = data.totp.find(
        (factor: { status: string }) => factor.status === "verified",
      );
      if (!totpFactor) {
        setFactorError(
          "Couldn't find an authenticator app on this account. Contact support for help.",
        );
        return;
      }
      setFactorId(totpFactor.id);
    } catch (loadError) {
      setFactorError(
        getWebAuthRecoveryMessage(loadError, "Couldn't load your sign-in methods. Try again."),
      );
    } finally {
      loadingFactorsRef.current = false;
      setFactorLoading(false);
    }
  }, []);

  // Load the TOTP factor ID on mount, unless the caller passed it
  useEffect(() => {
    if (knownFactorId === null) void loadFactors();
    // Auto-focus the code input
    inputRef.current?.focus();
  }, [knownFactorId, loadFactors]);

  async function handleVerify(e: React.FormEvent) {
    e.preventDefault();
    if (verifyingRef.current || !factorId || code.length !== 6) return;

    verifyingRef.current = true;
    setLoading(true);
    setError(null);

    try {
      const { data: verified, error: verifyError } = await settleWithRequestTimeout(
        verifyBrowserTotpEnrollment({
          factorId,
          code,
        }),
      );
      if (verifyError) throw verifyError;

      // Write the verified session before handing control back. The challenge
      // is answered against Supabase from the browser, so nothing has told
      // this app about it yet: the cookie every Route Handler reads still
      // carries the password-only token for a moment afterwards. The caller
      // navigates immediately, the shell's first requests ride that stale
      // cookie, and now that an enrolled account below aal2 is refused they
      // come back 403 and the app sits on its loading screen. Awaiting the
      // write makes the cookie authoritative first.
      if (verified?.access_token && verified.refresh_token) {
        await setBrowserSession({
          access_token: verified.access_token,
          refresh_token: verified.refresh_token,
        });
      }

      // Stay in the loading state through the caller's post-verification
      // work (org switch, navigation) so the button doesn't flash idle
      // before the page transitions.
      await onVerified();
    } catch (verifyError) {
      const retryable = isRetryableAuthRecoveryError(verifyError);
      setError(
        getWebAuthRecoveryMessage(
          verifyError,
          retryable ? "Couldn't verify your code. Try again." : "That code isn't right. Try again.",
        ),
      );
      if (!retryable) setCode("");
      setLoading(false);
      inputRef.current?.focus();
    } finally {
      verifyingRef.current = false;
    }
  }

  if (lost) {
    return (
      <PageShell>
        <Card>
          <h1 className="dg-auth-heading dg-auth-page-heading">Get back into your account</h1>
          <p className="dg-auth-description">
            Someone who manages your account can reset two-factor. They confirm by phone or in
            person that it&apos;s you.
          </p>
          <dl className="dg-auth-facts">
            {WHO_CAN_RESET.map(([role, who]) => (
              <div key={role}>
                <dt>{role}</dt>
                <dd>{who}</dd>
              </div>
            ))}
          </dl>
          <p className="dg-auth-description">
            After the reset, sign in with your password and set up two-factor on your new phone.
          </p>
          <Button type="button" onClick={() => setLost(false)} className="dg-auth-link">
            Back to the code
          </Button>
        </Card>
      </PageShell>
    );
  }

  return (
    <PageShell>
      <Card>
        <ApexLandingLink className="dg-auth-logo-block" style={{ marginBottom: 24 }}>
          <DubGridStackedLockup />
        </ApexLandingLink>

        {orgSlug && baseDomain && (
          <OrganizationBadge
            slug={orgSlug}
            baseDomain={baseDomain}
            className="dg-auth-badge-wrap--compact"
          />
        )}

        <div className="dg-auth-code-head">
          <div className="dg-auth-code-title">
            {teamHost ? null : (
              <ShieldCheck size={32} className="dg-auth-code-icon" aria-hidden="true" />
            )}
            <h1 className="dg-auth-heading mb-0!">Two-factor authentication</h1>
          </div>
          <p>Enter the 6-digit code from your authenticator app.</p>
        </div>

        <Form onSubmit={handleVerify} className="dg-auth-code-form">
          {teamHost ? (
            <label htmlFor="auth-code" className="dg-auth-field-label -mb-2!">
              6-digit code
            </label>
          ) : null}
          <input
            id="auth-code"
            ref={inputRef}
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={6}
            autoComplete="one-time-code"
            placeholder="000000"
            value={code}
            onChange={(e) => {
              const val = e.target.value.replace(/\D/g, "").slice(0, 6);
              setCode(val);
              setError(null);
            }}
            aria-label={teamHost ? undefined : "6-digit code"}
            aria-invalid={Boolean(error)}
            className={`dg-auth-code-input${error ? " dg-auth-code-input--error" : ""}`}
          />

          {error && (
            <p role="alert" className="dg-auth-code-error">
              {error}
            </p>
          )}

          {factorError && (
            <div
              role="alert"
              style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12 }}
            >
              <p className="dg-form-error" style={{ margin: 0, textAlign: "center" }}>
                {factorError}
              </p>
              <Button
                type="button"
                onClick={() => loadFactors()}
                disabled={factorLoading}
                className="dg-btn dg-btn-secondary"
              >
                <ButtonLoading loading={factorLoading}>Try again</ButtonLoading>
              </Button>
            </div>
          )}

          <button
            type="submit"
            disabled={loading || factorLoading || code.length !== 6 || !factorId}
            className="dg-btn dg-btn-primary dg-btn-lg dg-auth-code-submit"
          >
            <ButtonLoading
              loading={loading}
              spinnerColor="var(--dg-color-text-inverse)"
              spinnerSize={20}
            >
              Verify
            </ButtonLoading>
          </button>
        </Form>

        <div className="dg-auth-code-links">
          {teamHost ? (
            <Button type="button" onClick={() => setLost(true)} className="dg-auth-link">
              Can&apos;t use your authenticator app?
            </Button>
          ) : null}
          <Button type="button" onClick={onCancel} className="dg-auth-link dg-auth-link--subtle">
            Back to sign in
          </Button>
        </div>
      </Card>
    </PageShell>
  );
}
