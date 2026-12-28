"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { decodeJwt } from "jose";
import { useTheme } from "next-themes";
import { toast } from "sonner";
import { PublicRoute } from "@/components/RouteGuards";
import { useAuth } from "@/components/AuthProvider";
import { primeSignInQueries } from "@/components/SignInPrefetch";
import { platformAccessFromClaims } from "@dubgrid/authz";
import { ACCOUNT_DISABLED_CODE } from "@dubgrid/domain";
import { markAuthTransition } from "@/lib/auth-transition";
import { GRIDMASTER_POST_LOGIN_DESTINATION } from "@/lib/auth/integrity-contract";
import { takeReturnDestination } from "@/lib/auth/return-after-sign-in";
import { PageShell, Card } from "@/components/auth/AuthCard";
import { EmailPasswordForm } from "@/components/auth/EmailPasswordForm";
import { Banner } from "@/components/ui/Banner";
import { MFAVerify } from "@/components/profile/MFAVerify";
import { verifiedTotpFactorId } from "@/lib/totp-factor";
import {
  getBrowserAuthSession,
  recordBrowserSignInCompleted,
  refreshBrowserSession,
  setBrowserSession,
  signOutFromBrowser,
  syncBrowserSessionInBackground,
} from "@/features/account/client";
import {
  AccountDisabledModal,
  resolvePostLoginDestination,
  useClientHost,
  useLoginNotice,
} from "./shared";
import { fetchWithTimeout, settleWithRequestTimeout } from "@/lib/fetch-with-timeout";
import { getWebAuthRecoveryMessage } from "@/lib/auth-recovery";
import { withThemeParam, type ThemePreference } from "@/lib/theme-preference";

function carriesGridmasterRole(accessToken: string): boolean {
  try {
    return platformAccessFromClaims(decodeJwt(accessToken)).length > 0;
  } catch {
    return false;
  }
}

export default function GridmasterLogin({
  initialTheme,
}: {
  /** The theme the request arrived with, resolved by the server page. */
  initialTheme?: ThemePreference;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user: signedInUser } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [mfaRequired, setMfaRequired] = useState(false);
  const [mfaFactorId, setMfaFactorId] = useState<string | null>(null);
  const [accountDisabled, setAccountDisabled] = useState(false);
  // Mirrors OrgLogin's marker so browser automation can wait for the form to
  // be interactive instead of typing into inert server-rendered markup.
  const [isHydrated, setIsHydrated] = useState(false);
  useEffect(() => {
    setIsHydrated(true);
  }, []);
  const submittingRef = useRef(false);

  const notice = useLoginNotice();

  const { theme } = useTheme();
  const { parsed, protocol } = useClientHost();
  // The apex is a separate origin with its own localStorage, so every link
  // back to it hands the theme over, the way the domain selector does on the
  // way in. next-themes reads localStorage synchronously on the client but
  // has nothing on the server, so its value only takes over once hydration
  // has finished; until then the server-resolved theme keeps both renders
  // building the same href.
  const handoverTheme = isHydrated ? theme : initialTheme;
  const apexOrigin = `${protocol}//${parsed?.rootDomain ?? "localhost"}${parsed?.port ?? ""}`;
  const landingUrl = withThemeParam(`${apexOrigin}/`, handoverTheme);
  const apexLoginUrl = withThemeParam(`${apexOrigin}/login`, handoverTheme);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submittingRef.current) return;
    submittingRef.current = true;
    const priorUserId = signedInUser?.id ?? null;
    setLoading(true);

    try {
      // Use server-side login route for brute-force protection. For the
      // non-MFA path it also resolves the post-refresh session and
      // destination server-side (see orchestratePostSignIn in
      // api/auth/login/route.ts) — no separate refreshSession/terms round
      // trips needed here.
      // Deadline, not optional: a stalled connection leaves a bare `fetch`
      // pending indefinitely, and every path that clears this form's loading
      // state runs after the await — so a bad signal would leave the button
      // spinning with no way back.
      const res = await fetchWithTimeout("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const result = await res.json().catch(() => null);

      if (!res.ok) {
        if (res.status === 429) {
          toast.error("Too many sign-in attempts. Wait a few minutes and try again.");
          setLoading(false);
          return;
        }
        if (res.status === 403 && result?.code === ACCOUNT_DISABLED_CODE) {
          setAccountDisabled(true);
          setPassword("");
          setLoading(false);
          return;
        }
        if (res.status === 401) {
          toast.error("Check your email and password and try again.");
          setLoading(false);
          return;
        }
        toast.error(
          getWebAuthRecoveryMessage({ status: res.status }, "Couldn't sign you in. Try again."),
        );
        setLoading(false);
        return;
      }
      if (!result) throw Object.assign(new Error("Unexpected login response"), { status: 502 });

      // The login route wrote the session cookies: navigate now and sync the
      // auth client alongside the page load (see OrgLogin's handleSubmit).
      if (result.sessionCookieSet && (priorUserId === null || priorUserId === result.user.id)) {
        void syncBrowserSessionInBackground(result.session);
        primeSignInQueries(queryClient, result.session.access_token);
        markAuthTransition();
        router.replace(takeReturnDestination(result.destination, result.user?.id));
        return;
      }

      // Set the session in the client using the tokens from the server
      await settleWithRequestTimeout(
        setBrowserSession({
          access_token: result.session.access_token,
          refresh_token: result.session.refresh_token,
        }),
      );

      // Check if MFA is required before proceeding
      if (result.mfa_required) {
        setMfaFactorId(verifiedTotpFactorId(result.user));
        setMfaRequired(true);
        setLoading(false);
        return;
      }

      // Soft client navigation — keeps the SPA alive (no full-page reload).
      // markAuthTransition() keeps ProtectedRoute from bouncing to /login
      // while the auth context finishes settling after sign-in.
      markAuthTransition();
      router.replace(takeReturnDestination(result.destination, result.user?.id));
    } catch (err: unknown) {
      toast.error(getWebAuthRecoveryMessage(err, "Couldn't sign you in. Try again."));
      setLoading(false);
    } finally {
      submittingRef.current = false;
    }
  }

  async function handleMFAVerified() {
    // The refresh exists so the access-token hook stamps platform_role on a
    // token minted without it, as the login route does on the password path.
    // The verified session was minted just now, so it normally carries it.
    // Failures reject on a deadline rather than leave the code screen hanging.
    let session = await settleWithRequestTimeout(getBrowserAuthSession());
    if (!session || !carriesGridmasterRole(session.access_token)) {
      session = await settleWithRequestTimeout(refreshBrowserSession());
    }
    if (session) primeSignInQueries(queryClient, session.access_token);
    const [destination] = await Promise.all([
      settleWithRequestTimeout(resolvePostLoginDestination(GRIDMASTER_POST_LOGIN_DESTINATION)),
      recordBrowserSignInCompleted(),
    ]);
    markAuthTransition();
    router.replace(takeReturnDestination(destination, session?.user?.id));
  }

  function handleMFACancel() {
    void signOutFromBrowser("local");
    setMfaRequired(false);
    setLoading(false);
  }

  if (mfaRequired) {
    return (
      <MFAVerify factorId={mfaFactorId} onVerified={handleMFAVerified} onCancel={handleMFACancel} />
    );
  }

  return (
    <PublicRoute>
      <PageShell signInDisclaimer>
        <Card data-testid="gridmaster-login" data-hydrated={isHydrated}>
          <h1 className="dg-auth-heading">Sign in to Gridmaster</h1>

          {notice ? (
            <div className="mb-5">
              <Banner tone="info">{notice}</Banner>
            </div>
          ) : null}

          <EmailPasswordForm
            email={email}
            setEmail={setEmail}
            password={password}
            setPassword={setPassword}
            loading={loading}
            onSubmit={handleSubmit}
            submitLabel="Sign in"
            forgotPasswordHref="/forgot-password"
          />

          {/* Navigation links */}
          <div className="dg-auth-login-navigation">
            <a href={apexLoginUrl} className="dg-auth-link">
              Sign in to your organization instead
            </a>
            <a href={landingUrl} className="dg-auth-link">
              Go to dubgrid.com
            </a>
          </div>
        </Card>
        {accountDisabled && (
          <AccountDisabledModal forTeam onClose={() => setAccountDisabled(false)} />
        )}
      </PageShell>
    </PublicRoute>
  );
}
