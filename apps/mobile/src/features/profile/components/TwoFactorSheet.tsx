import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Factor } from "@supabase/supabase-js";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { formatClientErrorMessage } from "@dubgrid/client-errors";
import * as Clipboard from "expo-clipboard";
import { StyleSheet, View } from "react-native";
import { AppIcon } from "../../../shared/components/AppIcon";
import { AppText } from "../../../shared/components/AppText";
import { BottomSheetModal, SheetHeader } from "../../../shared/components/BottomSheetModal";
import { Button } from "../../../shared/components/Button";
import { ChromeIconButton } from "../../../shared/components/ChromeIconButton";
import { ConfirmationModal } from "../../../shared/components/ConfirmationModal";
import { InlineError } from "../../../shared/components/InlineError";
import { Text } from "../../../shared/components/Text";
import { useUnsavedChangesGuard } from "../../../shared/hooks/useUnsavedChangesGuard";
import {
  getProfile,
  requireMobileCredentialAssurance,
  updateProfileMfaStatus,
} from "../../../shared/lib/api";
import {
  enrollMobileMfa,
  MfaRequestTimeoutError,
  removeMobileMfa,
  withMfaDeadline,
} from "../../../shared/lib/mfa-lifecycle";
import { mobileQueryKeys } from "../../../shared/lib/mobile-query-keys";
import { getSupabaseClient } from "../../../shared/lib/supabase";
import { useSheetColors } from "../../../shared/providers/ThemeModeProvider";
import { useToast } from "../../../shared/providers/ToastProvider";
import { mobileMonospaceFamily } from "../../../shared/theme/monospace";
import {
  mobileRadii,
  mobileSheetCard,
  mobileSheetText,
  mobileSpace,
  mobileText,
  type MobileColors,
} from "../../../shared/theme/tokens";
import { useAccessToken } from "../../auth/hooks/useAccessToken";
import { useMobileStepUpAction } from "../hooks/useMobileStepUpAction";
import { ProfileTextInput } from "./ProfilePrimitives";

const MOBILE_TOTP_FRIENDLY_NAME = "Mobile App Authenticator";

function isVerifiedTotpFactor(factor: Factor): boolean {
  return factor.factor_type === "totp" && factor.status === "verified";
}

function isStaleMobileTotpFactor(factor: Factor): boolean {
  return (
    factor.factor_type === "totp" &&
    factor.status === "unverified" &&
    factor.friendly_name === MOBILE_TOTP_FRIENDLY_NAME
  );
}

/** The key in fours, the way authenticator apps show one. */
function formatKey(secret: string): string {
  return secret.replace(/(.{4})(?=.)/g, "$1 ");
}

/**
 * Turns two-factor on or off. Setting it up is two steps: the key to add to
 * an authenticator app, and the code that app then shows.
 */
export function TwoFactorSheet({
  visible,
  onDismiss,
}: {
  visible: boolean;
  onDismiss: () => void;
}) {
  const mobileColors = useSheetColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const accessToken = useAccessToken();
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const stepUp = useMobileStepUpAction();
  const [isEnrolling, setIsEnrolling] = useState(false);
  const [mfaLoading, setMfaLoading] = useState(false);
  const [mfaSecret, setMfaSecret] = useState<string | null>(null);
  const [mfaFactorId, setMfaFactorId] = useState<string | null>(null);
  const [mfaVerifyCode, setMfaVerifyCode] = useState("");
  const [isConfirmingDisable, setIsConfirmingDisable] = useState(false);
  // A change went out and its answer was lost: only the server knows now.
  const [needsReconciliation, setNeedsReconciliation] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const tokenRef = useRef(accessToken);
  useEffect(() => {
    tokenRef.current = accessToken;
  }, [accessToken]);
  const mountedRef = useRef(true);
  const verifyingRef = useRef(false);

  const profileQuery = useQuery({
    queryKey: mobileQueryKeys.profile(accessToken),
    queryFn: ({ signal }) => getProfile(accessToken!, signal),
    enabled: Boolean(accessToken),
  });
  const mfaEnabled = Boolean(profileQuery.data?.user.mfaEnabled);
  // Held while a change runs and as the sheet closes, so it leaves as it was.
  const [shownEnabled, setShownEnabled] = useState(mfaEnabled);
  if (visible && !mfaLoading && shownEnabled !== mfaEnabled) setShownEnabled(mfaEnabled);

  // Setup left halfway leaves an unverified factor on the account, so every
  // way out removes it. A ref, so the cleanup reads the latest id.
  const pendingFactorIdRef = useRef<string | null>(null);
  function removePendingFactor() {
    const factorId = pendingFactorIdRef.current;
    if (!factorId || !tokenRef.current || verifyingRef.current) return;
    pendingFactorIdRef.current = null;
    // Best effort: starting again clears any that stayed behind.
    void removeMobileMfa(tokenRef.current, factorId, true).catch(() => {});
  }
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      removePendingFactor();
    };
  }, []);

  function resetMfaEnrollment() {
    pendingFactorIdRef.current = null;
    setIsEnrolling(false);
    setMfaSecret(null);
    setMfaFactorId(null);
    setMfaVerifyCode("");
    setActionError(null);
  }

  // Reset as it opens, so the sheet doesn't change under the closing slide.
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) {
      setIsEnrolling(false);
      setMfaSecret(null);
      setMfaFactorId(null);
      setMfaVerifyCode("");
      setActionError(null);
    }
  }

  // Mid-setup is real progress to lose: the key is already in their
  // authenticator app, and coming back starts with a new one.
  const guard = useUnsavedChangesGuard({
    isDirty: isEnrolling && !needsReconciliation,
    disabled: mfaLoading,
    title: "Cancel two-factor setup?",
    body: "You'll start again with a new key.",
    confirmLabel: "Cancel setup",
    cancelLabel: "Keep going",
    onDiscard: removePendingFactor,
    onClose: onDismiss,
  });

  async function reconcileStatus(token = tokenRef.current) {
    setNeedsReconciliation(true);
    if (!token) throw new Error("Sign in again to refresh two-factor status.");
    tokenRef.current = token;
    const result = await updateProfileMfaStatus(token);
    // Update both the current render and the promoted-session query key.
    const profile = profileQuery.data;
    if (profile) {
      for (const keyToken of new Set([accessToken, token])) {
        queryClient.setQueryData(mobileQueryKeys.profile(keyToken), {
          ...profile,
          user: result.user,
        });
      }
    }
    setNeedsReconciliation(false);
  }

  async function retryStatus() {
    setMfaLoading(true);
    setActionError(null);
    try {
      const { data, error } = await withMfaDeadline(getSupabaseClient().auth.getSession());
      if (error) throw error;
      await reconcileStatus(data.session?.access_token ?? tokenRef.current);
      resetMfaEnrollment();
    } catch (error) {
      setActionError(
        formatClientErrorMessage(error, "Couldn't check your two-factor settings. Try again."),
      );
    } finally {
      setMfaLoading(false);
    }
  }

  async function startMfaEnrollment() {
    if (mfaLoading || !accessToken) return;
    setMfaLoading(true);
    setActionError(null);
    try {
      await stepUp.run(async (actionAccessToken) => {
        // No cleanup or provider mutation begins until the same canonical
        // five-minute assurance preflight used by credential changes passes.
        await requireMobileCredentialAssurance(actionAccessToken);
        tokenRef.current = actionAccessToken;

        const { data: factorsData, error: listError } = await withMfaDeadline(
          getSupabaseClient().auth.mfa.listFactors(),
        );
        if (listError) throw listError;

        const existingVerifiedTotp = factorsData.all.find(isVerifiedTotpFactor);
        if (existingVerifiedTotp) {
          await reconcileStatus(actionAccessToken);
          return;
        }

        const staleFactors = factorsData.all.filter(isStaleMobileTotpFactor);
        for (const factor of staleFactors) {
          await removeMobileMfa(actionAccessToken, factor.id, true);
        }

        const data = await enrollMobileMfa(actionAccessToken);
        if (!mountedRef.current) {
          await removeMobileMfa(actionAccessToken, data.id, true);
          return;
        }

        setMfaSecret(data.totp.secret);
        pendingFactorIdRef.current = data.id;
        setMfaFactorId(data.id);
        setIsEnrolling(true);
      });
    } catch (error) {
      setActionError(
        formatClientErrorMessage(error, "Couldn't set up two-factor authentication. Try again."),
      );
    } finally {
      setMfaLoading(false);
    }
  }

  async function verifyMfaEnrollment() {
    if (!mfaFactorId || mfaVerifyCode.length !== 6 || mfaLoading) return;
    setMfaLoading(true);
    setActionError(null);
    verifyingRef.current = true;
    let verified = false;
    try {
      const { data: verifiedSession, error } = await withMfaDeadline(
        getSupabaseClient().auth.mfa.challengeAndVerify({
          factorId: mfaFactorId,
          code: mfaVerifyCode,
        }),
      );
      if (error) throw error;
      pendingFactorIdRef.current = null;
      verified = true;
      if (!verifiedSession?.access_token) {
        throw new Error("Couldn't turn on two-factor authentication. Try again.");
      }

      // Verifying TOTP promotes the current Supabase session to AAL2. The
      // accessToken captured by this render is still the password-only AAL1
      // token, which the mobile API must reject once a verified factor exists.
      // Use the promoted token returned by verification; AuthSessionProvider
      // receives the same session update and refetches this profile under its
      // new token key.
      await reconcileStatus(verifiedSession.access_token);
      pushToast({
        tone: "success",
        title: "Two-factor is on",
        message: "Signing in now asks for a code from your authenticator app.",
      });
      onDismiss();
    } catch (error) {
      if (verified || error instanceof MfaRequestTimeoutError) {
        pendingFactorIdRef.current = null;
        setNeedsReconciliation(true);
      }
      setActionError(formatClientErrorMessage(error, "Couldn't verify this code. Try again."));
    } finally {
      verifyingRef.current = false;
      if (!mountedRef.current && pendingFactorIdRef.current && tokenRef.current) {
        void removeMobileMfa(tokenRef.current, pendingFactorIdRef.current, true).catch(() => {});
      }
      setMfaLoading(false);
    }
  }

  async function disableMfa() {
    if (mfaLoading) return;
    setMfaLoading(true);
    setActionError(null);
    let removing = false;
    try {
      await stepUp.run(async (actionAccessToken) => {
        // The challenge installs the promoted session before this callback is
        // retried. Once removal begins, any failure reconciles instead of
        // replaying an outcome-unknown provider mutation.
        await requireMobileCredentialAssurance(actionAccessToken);
        tokenRef.current = actionAccessToken;
        const { data: factorsData, error: listError } = await withMfaDeadline(
          getSupabaseClient().auth.mfa.listFactors(),
        );
        if (listError) throw listError;

        const verifiedTotp = factorsData.totp.filter((factor) => factor.status === "verified");
        if (!verifiedTotp.length) {
          await reconcileStatus(actionAccessToken);
          return;
        }
        removing = true;
        for (const factor of verifiedTotp) {
          await removeMobileMfa(actionAccessToken, factor.id);
        }

        await reconcileStatus(actionAccessToken);
        pushToast({
          tone: "success",
          title: "Two-factor is off",
          message: "Signing in now needs only your password.",
        });
        onDismiss();
      });
    } catch (error) {
      // Provider removal may have completed even if its response was lost.
      // Reconcile before allowing another attempt; never replay automatically.
      if (removing) setNeedsReconciliation(true);
      setActionError(formatClientErrorMessage(error, "Couldn't turn off two-factor."));
    } finally {
      setMfaLoading(false);
    }
  }

  async function copyKey() {
    if (!mfaSecret) return;
    await Clipboard.setStringAsync(mfaSecret);
    pushToast({ tone: "success", message: "Key copied" });
  }

  let title = "Two-factor authentication";
  let footer: ReactNode;
  if (needsReconciliation) {
    footer = (
      <Button
        disabled={mfaLoading}
        label="Check again"
        loading={mfaLoading}
        onPress={retryStatus}
      />
    );
  } else if (isEnrolling) {
    title = "Set up two-factor";
    footer = (
      <Button
        disabled={mfaLoading || mfaVerifyCode.length !== 6}
        label="Turn on two-factor"
        loading={mfaLoading}
        onPress={verifyMfaEnrollment}
      />
    );
  } else if (shownEnabled) {
    footer = (
      <Button
        disabled={mfaLoading}
        label="Turn off two-factor"
        loading={mfaLoading}
        onPress={() => setIsConfirmingDisable(true)}
        tone="danger"
      />
    );
  } else {
    footer = (
      <Button
        disabled={mfaLoading}
        label="Set up two-factor"
        loading={mfaLoading}
        onPress={startMfaEnrollment}
      />
    );
  }

  return (
    <>
      <BottomSheetModal
        debugName="Two-factor authentication"
        dismissDisabled={mfaLoading}
        footer={footer}
        hasUnsavedChanges={guard.isDirty}
        header={<SheetHeader title={title} />}
        onDismiss={guard.requestClose}
        visible={visible && !stepUp.active}
      >
        <View style={styles.body}>
          <AppText style={mobileSheetText} tone="secondary" variant="body">
            {needsReconciliation
              ? "Your last change may not have saved."
              : isEnrolling
                ? "Add this key to your authenticator app, then enter the 6-digit code it shows."
                : "A sign-in code protects your account if your password is stolen."}
          </AppText>
          {isEnrolling && mfaSecret && !needsReconciliation ? (
            <>
              <View style={styles.key}>
                <Text accessibilityLabel={`Key, ${mfaSecret}`} selectable style={styles.keyText}>
                  {formatKey(mfaSecret)}
                </Text>
                <ChromeIconButton accessibilityLabel="Copy key" onPress={copyKey}>
                  <AppIcon color={mobileColors.textPrimary} name="copy" size={20} />
                </ChromeIconButton>
              </View>
              <ProfileTextInput
                accessibilityLabel="6-digit verification code"
                autoComplete="one-time-code"
                error={actionError}
                inputMode="numeric"
                keyboardType="number-pad"
                label="Verification code"
                maxLength={6}
                value={mfaVerifyCode}
                onChangeText={(text) => {
                  setMfaVerifyCode(text.replace(/\D/g, "").slice(0, 6));
                  setActionError(null);
                }}
              />
            </>
          ) : null}
          {actionError && (!isEnrolling || needsReconciliation) ? (
            <View accessibilityRole="alert">
              <InlineError message={actionError} />
            </View>
          ) : null}
        </View>
      </BottomSheetModal>
      <ConfirmationModal
        body="Signing in will need only your password."
        confirmLabel="Turn off"
        confirmTone="danger"
        loading={mfaLoading}
        onCancel={() => setIsConfirmingDisable(false)}
        onConfirm={async () => {
          setIsConfirmingDisable(false);
          await disableMfa();
        }}
        title="Turn off two-factor?"
        visible={isConfirmingDisable}
      />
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
    key: {
      ...mobileSheetCard(mobileColors),
      alignItems: "center",
      borderRadius: mobileRadii.card,
      flexDirection: "row",
      gap: mobileSpace.sm,
      paddingLeft: mobileSpace.lg,
      paddingRight: mobileSpace.sm,
      paddingVertical: mobileSpace.sm,
    },
    keyText: {
      ...mobileText.body,
      color: mobileColors.textPrimary,
      flex: 1,
      fontFamily: mobileMonospaceFamily,
      letterSpacing: 0.5,
    },
  });
