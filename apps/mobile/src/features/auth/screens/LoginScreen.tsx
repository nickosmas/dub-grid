import { useEffect, useMemo, useRef, useState } from "react";
import Ionicons from "@expo/vector-icons/Ionicons";
import { ApiResponseError } from "@dubgrid/api-client";
import { isRetryableAuthRecoveryError } from "@dubgrid/client-errors";
import type { MobileAuthLoginResponse } from "@dubgrid/contracts";
import {
  accessSuspendedBody,
  ACCESS_SUSPENDED_TITLE,
  ACCOUNT_DISABLED_CODE,
  ACCOUNT_DISABLED_MESSAGE,
  ACCOUNT_SUSPENDED_CODE,
} from "@dubgrid/domain";
import { Redirect, router, useLocalSearchParams } from "expo-router";
import { resolvePostLoginDestination } from "../lib/post-login-destination";
import { Platform, StyleSheet, TextInput, View } from "react-native";
import { Text } from "../../../shared/components/Text";
import { Button } from "../../../shared/components/Button";
import { AuthField } from "../components/AuthField";
import { DomainEmailSheet, DomainHelp } from "../components/DomainHelp";
import { OrganizationChoices } from "../components/OrganizationChoices";
import { CODE_LENGTH, CodeBoxes } from "../components/CodeBoxes";
import { InlineError } from "../../../shared/components/InlineError";
import { useKeyboardDoneAccessory } from "../../../shared/components/KeyboardDoneAccessory";
import { AuthActions, AuthShell } from "../components/AuthShell";
import { NetworkConnectionRecoveryScreen } from "./NetworkConnectionRecoveryScreen";
import {
  useIsConsentDecisionPending,
  useRecheckConsentDecision,
} from "../../consent/components/ConsentGate";
import { clearStoredConsent, getLegalUrls } from "../../consent/lib/consent";
import {
  getBootstrap,
  loginToOrganization,
  lookupOrganization,
  recordMobileSignInCompleted,
  verifyMobileTotpFactor,
} from "../../../shared/lib/api";
import { buildBootstrapQueryKey } from "../hooks/useBootstrap";
import { authEntryRecorder } from "../lib/auth-entry-measurement";
import { prefetchHomeQueries } from "../lib/prefetch-home";
import { settleMobileAuthAction } from "../lib/request-deadline";
import { beginSignInHandoff, useSignInHandoffPending } from "../lib/sign-in-handoff";
import { queryClient } from "../../../shared/lib/query-client";
import { getUserIdFromAccessToken } from "../../../shared/lib/access-token";
import { rememberSignInPassword } from "../../../shared/lib/biometric-step-up";
import { getInlineErrorMessageOrToast } from "../../../shared/lib/errors";
import {
  forgetRememberedOrg,
  loadLastOrg,
  loadRememberedOrgs,
  saveLastOrg,
  type RememberedOrg,
  type StoredLastOrg,
} from "../../../shared/lib/session";
import { markHasSeenOnboarding } from "../hooks/useHasSeenOnboarding";
import { getSupabaseClient } from "../../../shared/lib/supabase";
import { useSessionState } from "../../../shared/providers/AuthSessionProvider";
import { openInAppBrowser } from "../../../shared/lib/inAppBrowser";
import { useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import { useToast } from "../../../shared/providers/ToastProvider";
import {
  MAX_FONT_SCALE,
  mobileRadii,
  mobileSpace,
  mobileText,
  mobileTextWeighted,
  mobileTypography,
  type MobileColors,
} from "../../../shared/theme/tokens";

type Stage = "organization" | "credentials" | "mfa";

type PendingMfaLogin = MobileAuthLoginResponse & {
  mfaRequired: true;
  mfa: NonNullable<MobileAuthLoginResponse["mfa"]>;
};

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function isValidEmail(value: string): boolean {
  return EMAIL_REGEX.test(value.trim());
}

export default function LoginScreen() {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const { accessToken, isLoading, restoreError, retryRestore, clearSessionAndSignIn } =
    useSessionState();
  // A protected route that sent us here names itself in `next`.
  const { next } = useLocalSearchParams<{ next?: string }>();
  const postLoginDestination = resolvePostLoginDestination(next);
  const isConsentDecisionPending = useIsConsentDecisionPending();
  const recheckConsentDecision = useRecheckConsentDecision();
  const orgInputRef = useRef<TextInput>(null);
  const emailInputRef = useRef<TextInput>(null);
  const passwordInputRef = useRef<TextInput>(null);
  const mfaInputRef = useRef<TextInput>(null);
  // The keyboard covers each stage's submit button, so every field gets a Done
  // bar even when its own return key could also dismiss it. A bar looks for its
  // field once, when it reaches the screen, and a field already focused by then
  // never shows it. So each field has its own bar, rendered after it, and the
  // stage focuses its first field a frame after mounting rather than through
  // autoFocus, once the bar is attached.
  const orgDone = useKeyboardDoneAccessory({ always: true });
  const emailDone = useKeyboardDoneAccessory({ always: true });
  const passwordDone = useKeyboardDoneAccessory({ always: true });
  const codeDone = useKeyboardDoneAccessory({ always: true });
  const [orgSlug, setOrgSlug] = useState("");
  const [orgName, setOrgName] = useState<string | null>(null);
  // True only while a remembered organization's name is still being fetched,
  // which is the one window where we don't yet know what to call it.
  const [isResolvingOrgName, setIsResolvingOrgName] = useState(false);
  const [stage, setStage] = useState<Stage>("organization");
  // The organization is remembered only once a sign-in succeeds, so arriving
  // with one means this phone has signed in before: the one case that says
  // Welcome back. Someone who just typed it is signing in to it.
  const [openedFromRememberedOrg, setOpenedFromRememberedOrg] = useState(false);
  // Until the remembered organization is read from the device, the stage stays
  // blank: showing the organization step first flashed it on every return visit.
  const [checkingRememberedOrg, setCheckingRememberedOrg] = useState(true);
  // Each stage opens with its first field focused, a frame after it mounts so
  // the field's Done bar is attached first. The stage mounts only once the
  // privacy choice is settled, so the keyboard never rises under the consent
  // sheet.
  useEffect(() => {
    if (checkingRememberedOrg) return;
    const field =
      stage === "organization"
        ? orgInputRef
        : stage === "credentials"
          ? emailInputRef
          : mfaInputRef;
    const frame = requestAnimationFrame(() => field.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [stage, checkingRememberedOrg]);
  const rememberedOrgLookupRef = useRef(0);
  const [slowRememberedOrg, setSlowRememberedOrg] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mfaCode, setMfaCode] = useState("");
  const [pendingMfaLogin, setPendingMfaLogin] = useState<PendingMfaLogin | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showOrgHelp, setShowOrgHelp] = useState(false);
  const [emailSheetOpen, setEmailSheetOpen] = useState(false);
  // The organizations this phone has signed in to. With two or more the
  // organization step opens on them; the field is one step away.
  const [remembered, setRemembered] = useState<RememberedOrg[]>([]);
  const [choosing, setChoosing] = useState(false);
  const [orgLoading, setOrgLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [slowSubmission, setSlowSubmission] = useState(false);
  const [restoringSession, setRestoringSession] = useState(false);
  const signInHandoffPending = useSignInHandoffPending();
  const releaseSignInHandoffRef = useRef<(() => void) | null>(null);
  const { pushToast } = useToast();

  /**
   * Opens a remembered organization's sign-in at once; the server checks the
   * organization on sign-in, so the lookup only confirms its name. If it fails
   * before a sign-in starts, the slug stays in the field for a retry.
   */
  async function openStoredOrganization(storedOrg: StoredLastOrg, isMounted = () => true) {
    const lookupId = ++rememberedOrgLookupRef.current;
    const isCurrentLookup = () => isMounted() && lookupId === rememberedOrgLookupRef.current;
    setOrgSlug(storedOrg.slug);
    setOrgName(storedOrg.name);
    setIsResolvingOrgName(!storedOrg.name);
    setOpenedFromRememberedOrg(storedOrg.signedIn);
    setError(null);
    setStage("credentials");
    try {
      const result = await lookupOrganization(storedOrg.slug);
      if (!isCurrentLookup()) return;
      setOrgName(result.organization.name);
      setOrgSlug(result.organization.slug);
      await saveLastOrg({ ...result.organization, signedIn: storedOrg.signedIn });
    } catch (organizationError) {
      if (!isCurrentLookup()) return;
      const nextError = getInlineErrorMessageOrToast(pushToast, {
        error: organizationError,
        fallbackMessage: "We couldn't find that organization. Check the domain and try again.",
        preferInlineNetworkError: true,
      });
      setError(nextError);
      setChoosing(false);
      setStage("organization");
    } finally {
      if (isCurrentLookup()) setIsResolvingOrgName(false);
    }
  }

  async function forgetOrganization(slug: string) {
    const remaining = await forgetRememberedOrg(slug).catch(() =>
      remembered.filter((org) => org.slug !== slug),
    );
    setRemembered(remaining);
    if (remaining.length === 0) setChoosing(false);
  }

  useEffect(() => {
    if (!submitting && !orgLoading) {
      setSlowSubmission(false);
      return;
    }
    const timeout = setTimeout(() => setSlowSubmission(true), 15_000);
    return () => clearTimeout(timeout);
  }, [orgLoading, submitting]);

  useEffect(() => {
    if (!checkingRememberedOrg) return;
    const timeout = setTimeout(() => setSlowRememberedOrg(true), 1_000);
    return () => clearTimeout(timeout);
  }, [checkingRememberedOrg]);

  useEffect(() => {
    // Both this and the consent gate's own storage read start at mount, and
    // this one usually wins — which raised the keyboard a moment before the
    // consent sheet slid up over it. Wait for the decision instead of racing
    // it: this effect re-runs once consent resolves, and the focus below then
    // lands on a screen the user can actually act on.
    if (isConsentDecisionPending || accessToken) {
      return;
    }

    let active = true;

    void (async () => {
      const [storedOrg, rememberedOrgs] = await Promise.all([
        loadLastOrg().catch(() => null),
        loadRememberedOrgs().catch(() => []),
      ]);
      if (!active) return;
      setRemembered(rememberedOrgs);
      // An invite link's organization opens its sign-in even when the phone
      // knows others: that is where the link was going.
      if (rememberedOrgs.length >= 2 && storedOrg?.signedIn !== false) {
        setChoosing(true);
        setCheckingRememberedOrg(false);
        return;
      }
      if (!storedOrg) {
        setCheckingRememberedOrg(false);
        return;
      }

      setCheckingRememberedOrg(false);
      await openStoredOrganization(storedOrg, () => active);
    })();

    return () => {
      active = false;
    };
  }, [accessToken, isConsentDecisionPending]);

  // A successful sign-in ends when its replace unmounts this screen. Releasing
  // any earlier would let the launch route or the redirect below see the new
  // session and navigate a second time.
  useEffect(() => () => releaseSignInHandoffRef.current?.(), []);

  // No splash here: the only time the session is still restoring is launch, and
  // `StartupSplashGate` is already covering the screen with the app's one
  // splash instance. Rendering another would restart the brand animation.
  if (isLoading) {
    return null;
  }

  if (restoreError) {
    return (
      <NetworkConnectionRecoveryScreen
        isRetrying={restoringSession}
        onRetry={async () => {
          if (restoringSession) return;
          setRestoringSession(true);
          try {
            await retryRestore();
          } finally {
            setRestoringSession(false);
          }
        }}
        onSignInAgain={() => clearSessionAndSignIn()}
      />
    );
  }

  // During our own sign-in the session appears before bootstrap does, and this
  // screen navigates once bootstrap is warm; redirecting here too would land
  // the user twice.
  if (accessToken && !signInHandoffPending) {
    return <Redirect href={postLoginDestination} />;
  }

  /** Resolves true once the replace into the app is dispatched. */
  async function finishLogin(
    response: MobileAuthLoginResponse,
    session = response.session,
  ): Promise<boolean> {
    const releaseHandoff = beginSignInHandoff();
    releaseSignInHandoffRef.current = releaseHandoff;
    const bootstrapQueryKey = buildBootstrapQueryKey(session.accessToken);
    let handedOff = false;
    try {
      // Warmed beside the session handoff rather than after it, since the
      // token is already in hand. The tab tree can't draw its tab bar or pick
      // the Home screen without bootstrap, and the launch splash is long spent,
      // so the submit button's pending state covers this wait. `prefetchQuery`
      // never rejects: a failed bootstrap still lets the user through to the
      // tab gate's locked/error handling. Sent whatever the online flag says:
      // it can read offline after the device sleeps, and a paused warm-up
      // never settles, where the request's own timeout always does.
      //
      // The server sends the bootstrap with the sign-in when it can, so there is
      // nothing to warm and Home's queries start at once. Not after a second
      // factor: that session is a new one the sent bootstrap does not describe.
      const sentBootstrap = session === response.session ? response.bootstrap : undefined;
      if (sentBootstrap) {
        queryClient.setQueryData(bootstrapQueryKey, sentBootstrap);
        prefetchHomeQueries(session.accessToken, sentBootstrap);
      }
      const bootstrapWarmed = sentBootstrap
        ? Promise.resolve()
        : queryClient.prefetchQuery({
            queryKey: bootstrapQueryKey,
            queryFn: () => getBootstrap(session.accessToken),
            retry: false,
            networkMode: "always",
          });
      // After the warm-up starts, so the device write does not delay it.
      await saveLastOrg(response.organization);

      const stopSessionHandoff = authEntryRecorder.startPhase("session_handoff");
      const { error: sessionError } = await settleMobileAuthAction(
        getSupabaseClient().auth.setSession({
          access_token: session.accessToken,
          refresh_token: session.refreshToken,
        }),
      ).finally(stopSessionHandoff);

      if (sessionError) {
        authEntryRecorder.cancel("cold_sign_in");
        const nextError = getInlineErrorMessageOrToast(pushToast, {
          error: sessionError,
          fallbackMessage: "We couldn't sign you in. Try again in a moment.",
        });
        setError(nextError);
        return false;
      }

      await bootstrapWarmed;
      if (!sentBootstrap) {
        prefetchHomeQueries(session.accessToken, queryClient.getQueryData(bootstrapQueryKey));
      }
      router.replace(postLoginDestination);
      handedOff = true;
      requestAnimationFrame(() => {
        authEntryRecorder.markAuthenticatedNavigationReady("cold_sign_in");
      });
      return true;
    } finally {
      if (!handedOff) {
        // No session was stored, so nothing may keep a bootstrap fetched for it.
        queryClient.removeQueries({ queryKey: bootstrapQueryKey, exact: true });
        releaseHandoff();
      }
    }
  }

  async function handleOrganizationContinue() {
    if (orgLoading) return;

    const normalizedSlug = orgSlug.trim().toLowerCase();
    if (!normalizedSlug) {
      setError("Enter your organization to continue.");
      return;
    }

    setOrgLoading(true);
    setError(null);

    try {
      const result = await lookupOrganization(normalizedSlug);
      setOrgSlug(result.organization.slug);
      setOrgName(result.organization.name);
      setOpenedFromRememberedOrg(false);
      setStage("credentials");
    } catch (organizationError) {
      const nextError = getInlineErrorMessageOrToast(pushToast, {
        error: organizationError,
        fallbackMessage: "We couldn't find that organization. Check the domain and try again.",
        preferInlineNetworkError: true,
      });
      setError(nextError);
    } finally {
      setOrgLoading(false);
    }
  }

  async function handleLogin() {
    if (submitting || !orgSlug || !email || !password) return;

    // The sign-in answers for the organization now, so a late lookup result
    // must not pull the screen back to the organization step under it.
    rememberedOrgLookupRef.current += 1;
    setIsResolvingOrgName(false);
    setSubmitting(true);
    setError(null);
    authEntryRecorder.start("cold_sign_in");
    let handedOff = false;
    try {
      const response = await loginToOrganization({
        orgSlug: orgSlug.trim().toLowerCase(),
        email: email.trim(),
        password,
      });

      if (response.mfaRequired && response.mfa) {
        authEntryRecorder.cancel("cold_sign_in");
        setPendingMfaLogin(response as PendingMfaLogin);
        setMfaCode("");
        setPassword("");
        setStage("mfa");
        return;
      }

      handedOff = await finishLogin(response);
      // The server just accepted this password, so Face ID can stand in for it
      // at the first identity check. Best effort: not saving only means typing it.
      if (handedOff) {
        void rememberSignInPassword(
          getUserIdFromAccessToken(response.session.accessToken),
          password,
        );
      }
    } catch (loginError) {
      authEntryRecorder.cancel("cold_sign_in");
      // The JWT hook refuses terminated employees with a sentinel message
      // (ACCOUNT_DISABLED_CODE) — surface a friendly disabled-account message
      // instead of the generic invalid-credentials fallback.
      if (
        loginError instanceof ApiResponseError &&
        loginError.status === 403 &&
        loginError.payload &&
        typeof loginError.payload === "object" &&
        (loginError.payload as { code?: unknown }).code === ACCOUNT_DISABLED_CODE
      ) {
        setError(ACCOUNT_DISABLED_MESSAGE);
        pushToast({
          title: "Account disabled",
          message: ACCOUNT_DISABLED_MESSAGE,
          tone: "error",
        });
        setPassword("");
        return;
      }
      if (
        loginError instanceof ApiResponseError &&
        loginError.status === 403 &&
        loginError.payload &&
        typeof loginError.payload === "object" &&
        (loginError.payload as { code?: unknown }).code === ACCOUNT_SUSPENDED_CODE
      ) {
        const until = (loginError.payload as { suspendedUntil?: unknown }).suspendedUntil;
        const body = accessSuspendedBody(typeof until === "string" ? until : null);
        setError(body);
        pushToast({ title: ACCESS_SUSPENDED_TITLE, message: body, tone: "info" });
        setPassword("");
        return;
      }
      const nextError = getInlineErrorMessageOrToast(pushToast, {
        error: loginError,
        fallbackMessage: "We couldn't sign you in right now. Try again in a moment.",
      });
      setError(nextError);
    } finally {
      // After a handoff the button stays pending until the replace unmounts us.
      if (!handedOff) setSubmitting(false);
    }
  }

  async function handleMfaVerify(code: string) {
    if (submitting || !pendingMfaLogin || code.length !== CODE_LENGTH) return;

    setSubmitting(true);
    setError(null);
    let handedOff = false;
    try {
      const verifiedSession = await settleMobileAuthAction(
        verifyMobileTotpFactor({
          session: pendingMfaLogin.session,
          factorId: pendingMfaLogin.mfa.factorId,
          code,
        }),
      );

      // Audit only and never rejects, so the handoff does not wait on it.
      void recordMobileSignInCompleted(verifiedSession.accessToken);
      handedOff = await finishLogin(pendingMfaLogin, verifiedSession);
    } catch (mfaError) {
      const nextError = getInlineErrorMessageOrToast(pushToast, {
        error: mfaError,
        fallbackMessage: "We couldn't verify that code right now. Try again in a moment.",
      });
      setError(nextError);
      if (!isRetryableAuthRecoveryError(mfaError)) {
        setMfaCode("");
        setTimeout(() => mfaInputRef.current?.focus(), 0);
      }
    } finally {
      if (!handedOff) setSubmitting(false);
    }
  }

  function switchOrganization() {
    // A remembered-organization lookup still in flight must not land over
    // what the user types next.
    rememberedOrgLookupRef.current += 1;
    setIsResolvingOrgName(false);
    setChoosing(remembered.length >= 2);
    setStage("organization");
    setOpenedFromRememberedOrg(false);
    setError(null);
    setPendingMfaLogin(null);
    setMfaCode("");
    setEmail("");
    setPassword("");
    setOrgName(null);
  }

  // "Continue to" names the organization in full. Its domain is a last resort for
  // when no name is coming, and must never flash ahead of a name that is still
  // on its way, so the line stays blank while we're still finding out.
  // `styles.subtitle` reserves its height so nothing shifts.
  const orgSubtitle = orgName ? (
    <>
      Continue to{" "}
      <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.subtitleStrong}>
        {orgName}
      </Text>
      .
    </>
  ) : isResolvingOrgName ? null : (
    <>
      Continue to{" "}
      <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.subtitleStrong}>
        {orgSlug}
      </Text>
      .
    </>
  );

  // As the web reads it. Welcome back only for a phone that has signed in
  // before; the subtitle then names the organization instead.
  const credentialsTitle = openedFromRememberedOrg
    ? "Welcome back!"
    : orgName
      ? `Sign in to ${orgName}`
      : "Sign in";

  // The web's sign-in line, linking the same pages. Shown on both steps, as
  // the web shows it on both of its pages: a remembered phone signs in from
  // the credentials step without passing the organization step.
  const termsLine = (
    <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.termsText}>
      By continuing, you agree to DubGrid&apos;s{" "}
      <Text
        accessibilityRole="link"
        maxFontSizeMultiplier={MAX_FONT_SCALE}
        style={styles.termsLink}
        onPress={() => void openInAppBrowser(getLegalUrls().terms, mobileColors)}
      >
        Terms of Service
      </Text>{" "}
      and{" "}
      <Text
        accessibilityRole="link"
        maxFontSizeMultiplier={MAX_FONT_SCALE}
        style={styles.termsLink}
        onPress={() => void openInAppBrowser(getLegalUrls().privacy, mobileColors)}
      >
        Privacy Policy
      </Text>
      .
    </Text>
  );

  const backToOrganizations =
    remembered.length > 0 ? (
      <Button
        label="Back to your organizations"
        onPress={() => {
          setError(null);
          setChoosing(true);
        }}
        tone="link"
      />
    ) : null;

  // `__DEV__` is a Metro/RN global that isn't defined outside the app
  // runtime (e.g. under vitest), so guard the lookup rather than reference
  // it directly.
  const isDevBuild = typeof __DEV__ !== "undefined" && __DEV__;

  // Dev-only: long-press the wordmark to replay first run after a local
  // `db:reset`. Both the onboarding flag and the consent choice live in device
  // storage, which a DB reset has no way to reach, so a fresh database
  // otherwise lands on a device that has already seen and decided everything.
  async function handleDevResetFirstRun() {
    if (!isDevBuild) return;
    await Promise.all([markHasSeenOnboarding(false), clearStoredConsent()]);
    recheckConsentDecision();
    pushToast({
      title: "First run reset",
      message: "Showing onboarding and the privacy prompt again.",
      tone: "info",
    });
    router.replace("/(auth)/onboarding");
  }

  return (
    <AuthShell onBrandLongPress={isDevBuild ? () => void handleDevResetFirstRun() : undefined}>
      {/* Keyed so each stage mounts fresh: the stages share a shape, and a reused
          Done bar never attaches to the next stage's field. */}
      {checkingRememberedOrg ? (
        <View key="checking" style={styles.stage}>
          {slowRememberedOrg ? (
            <Text
              accessibilityLiveRegion="polite"
              maxFontSizeMultiplier={MAX_FONT_SCALE}
              style={styles.progressText}
            >
              Checking your organization
            </Text>
          ) : null}
        </View>
      ) : stage === "organization" && choosing ? (
        <View key="choosing" style={styles.stage}>
          <View style={styles.header}>
            <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.title}>
              Sign in
            </Text>
            <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.subtitle}>
              Choose your organization.
            </Text>
          </View>

          <OrganizationChoices
            organizations={remembered}
            onChoose={(org) => {
              setChoosing(false);
              void openStoredOrganization({ ...org, signedIn: true });
            }}
            onForget={(slug) => void forgetOrganization(slug)}
          />

          <View style={styles.actions}>
            <AuthActions>
              <Button
                label="Use another organization"
                onPress={() => {
                  setError(null);
                  setChoosing(false);
                }}
                tone="link"
              />
            </AuthActions>
            {termsLine}
          </View>
        </View>
      ) : stage === "organization" ? (
        <View key="organization" style={styles.stage}>
          <View style={styles.header}>
            <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.title}>
              Sign in
            </Text>
            <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.subtitle}>
              Your organization's domain is its short name in the app.
            </Text>
          </View>

          <View style={styles.fields}>
            <View style={styles.labeledField}>
              <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.fieldLabel}>
                Domain
              </Text>
              <AuthField
                accessibilityLabel="Domain"
                autoCapitalize="none"
                // Not a credential: without this iOS offers saved passwords here.
                autoComplete="off"
                autoCorrect={false}
                hasError={Boolean(error)}
                inputAccessoryViewID={orgDone.inputAccessoryViewID}
                placeholder="yourorg"
                ref={orgInputRef}
                returnKeyType="go"
                value={orgSlug}
                onChangeText={(value) => {
                  setOrgSlug(value.toLowerCase().replace(/[^a-z0-9-]/g, ""));
                  setError(null);
                }}
                onSubmitEditing={() => handleOrganizationContinue()}
              />
            </View>
            {orgDone.keyboardDoneAccessory}

            {error ? <InlineError message={error} /> : null}
          </View>

          <View style={styles.actions}>
            <AuthActions
              primaryAction={
                <Button
                  disabled={orgLoading || !orgSlug.trim()}
                  label="Continue"
                  loading={orgLoading}
                  onPress={() => handleOrganizationContinue()}
                />
              }
            >
              {/* The help takes the question's place: once it shows, asking
                  again would offer what is already on screen. */}
              {showOrgHelp ? null : (
                <Button
                  label="Need help with your domain?"
                  onPress={() => setShowOrgHelp(true)}
                  tone="link"
                />
              )}
              {showOrgHelp ? null : backToOrganizations}
            </AuthActions>
            {showOrgHelp ? (
              <>
                <DomainHelp onEmailMe={() => setEmailSheetOpen(true)} />
                {backToOrganizations ? <AuthActions>{backToOrganizations}</AuthActions> : null}
              </>
            ) : null}
            {orgLoading ? (
              <Text
                accessibilityLiveRegion="polite"
                maxFontSizeMultiplier={MAX_FONT_SCALE}
                style={styles.progressText}
              >
                {slowSubmission
                  ? "This is taking longer than usual. We’re still checking your organization."
                  : "Checking your organization"}
              </Text>
            ) : null}
            {termsLine}
          </View>
          <DomainEmailSheet visible={emailSheetOpen} onDismiss={() => setEmailSheetOpen(false)} />
        </View>
      ) : stage === "credentials" ? (
        <View key="credentials" style={styles.stage}>
          <View style={styles.header}>
            <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.title}>
              {credentialsTitle}
            </Text>
            <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.subtitle}>
              {openedFromRememberedOrg ? orgSubtitle : "Enter your email and password."}
            </Text>
          </View>

          <View style={styles.fields}>
            <AuthField
              accessibilityLabel="Email"
              // The account name a saved password is filed under (iOS
              // `username`, Android's username hint), so both offer it.
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect={false}
              blurOnSubmit={false}
              hasError={Boolean(error)}
              inputAccessoryViewID={emailDone.inputAccessoryViewID}
              keyboardType="email-address"
              placeholder="Email"
              ref={emailInputRef}
              returnKeyType="next"
              value={email}
              onChangeText={setEmail}
              onSubmitEditing={() => passwordInputRef.current?.focus()}
            />
            {emailDone.keyboardDoneAccessory}

            <AuthField
              accessibilityLabel="Password"
              autoCapitalize="none"
              autoComplete="current-password"
              autoCorrect={false}
              hasError={Boolean(error)}
              inputAccessoryViewID={passwordDone.inputAccessoryViewID}
              placeholder="Password"
              ref={passwordInputRef}
              returnKeyType="done"
              secureTextEntry={!showPassword}
              trailingAccessory={
                <View style={styles.eyeButton}>
                  <Button
                    accessibilityLabel={showPassword ? "Hide password" : "Show password"}
                    icon={showPassword ? "eye-off-outline" : "eye-outline"}
                    iconOnly
                    onPress={() => setShowPassword((current) => !current)}
                    tone="ghost"
                  />
                </View>
              }
              value={password}
              onChangeText={setPassword}
              onSubmitEditing={() => handleLogin()}
            />
            {passwordDone.keyboardDoneAccessory}

            {error ? <InlineError message={error} /> : null}
          </View>

          <View style={styles.actions}>
            <AuthActions
              primaryAction={
                <Button
                  disabled={submitting || !isValidEmail(email) || !password}
                  label="Sign in"
                  loading={submitting}
                  onPress={() => handleLogin()}
                />
              }
            >
              <Button label="Switch organization" onPress={switchOrganization} tone="link" />
              <Button
                label="Forgot password?"
                tone="link"
                onPress={() => {
                  // Native now, rather than handing the user off to the
                  // web app in a browser sheet mid sign-in.
                  router.push({
                    pathname: "/(auth)/forgot-password",
                    params: { email },
                  });
                }}
              />
            </AuthActions>
            {submitting && slowSubmission ? (
              <Text
                accessibilityLiveRegion="polite"
                maxFontSizeMultiplier={MAX_FONT_SCALE}
                style={styles.progressText}
              >
                Signing in is taking longer than usual. We’re still working in the background.
              </Text>
            ) : null}
            {termsLine}
          </View>
        </View>
      ) : (
        <View key="mfa" style={styles.stage}>
          <View style={styles.header}>
            <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.title}>
              Two-factor authentication
            </Text>
            <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.subtitle}>
              Enter the 6-digit code from your authenticator app.
            </Text>
          </View>

          <View style={styles.fields}>
            <CodeBoxes
              accessibilityLabel="Verification code"
              hasError={Boolean(error)}
              inputAccessoryViewID={codeDone.inputAccessoryViewID}
              ref={mfaInputRef}
              value={mfaCode}
              onChangeCode={(code) => {
                if (submitting) return;
                setMfaCode(code);
                setError(null);
                // Verifies on the sixth digit, typed, pasted or autofilled.
                if (code.length === CODE_LENGTH) void handleMfaVerify(code);
              }}
            />
            {codeDone.keyboardDoneAccessory}

            {error ? <InlineError message={error} /> : null}
          </View>

          <View style={styles.actions}>
            <AuthActions
              primaryAction={
                // A whole code at rest means a connection failure kept it (a
                // wrong one clears), and with no sixth digit left to type this
                // sends it again.
                mfaCode.length === CODE_LENGTH && !submitting ? (
                  <Button label="Try again" onPress={() => handleMfaVerify(mfaCode)} />
                ) : undefined
              }
            >
              <Button
                label="Back to sign in"
                tone="link"
                onPress={() => {
                  setStage("credentials");
                  setPendingMfaLogin(null);
                  setMfaCode("");
                  setError(null);
                }}
              />
            </AuthActions>
            {submitting && slowSubmission ? (
              <Text
                accessibilityLiveRegion="polite"
                maxFontSizeMultiplier={MAX_FONT_SCALE}
                style={styles.progressText}
              >
                Verification is taking longer than usual. We’re still working in the background.
              </Text>
            ) : submitting ? (
              <Text
                accessibilityLiveRegion="polite"
                maxFontSizeMultiplier={MAX_FONT_SCALE}
                style={styles.progressText}
              >
                Checking your code
              </Text>
            ) : null}
          </View>
        </View>
      )}
    </AuthShell>
  );
}

const createStyles = (mobileColors: MobileColors) =>
  StyleSheet.create({
    stage: {
      gap: 24,
    },
    header: {
      gap: mobileSpace.sm,
    },
    title: {
      ...mobileText.display,
      color: mobileColors.textPrimary,
    },
    subtitle: {
      ...mobileText.body,
      color: mobileColors.textMuted,
      // Holds one line's height while the organization's name is still being
      // resolved, so the header doesn't jump when the copy lands.
      minHeight: mobileText.body.lineHeight,
    },
    subtitleStrong: {
      color: mobileColors.textPrimary,
      fontFamily: mobileTypography.fontFamily.bold,
    },
    fields: {
      gap: 12,
    },
    // Centres the round toggle inside the field's trailing edge. The button
    // brings its own 44pt target, so this only handles the inset.
    eyeButton: {
      alignItems: "center",
      justifyContent: "center",
      paddingRight: mobileSpace.xs,
      alignSelf: "center",
    },
    actions: {
      gap: 16,
    },
    labeledField: {
      gap: mobileSpace.sm,
    },
    fieldLabel: {
      ...mobileTextWeighted("meta", "semibold"),
      color: mobileColors.textMuted,
      paddingHorizontal: mobileSpace.lg,
    },
    termsText: {
      ...mobileText.caption,
      color: mobileColors.textMuted,
      textAlign: "center",
    },
    termsLink: {
      ...mobileTextWeighted("caption", "semibold"),
      color: mobileColors.brand,
    },
    progressText: {
      ...mobileText.body,
      color: mobileColors.textMuted,
      textAlign: "center",
      lineHeight: 20,
    },
  });
