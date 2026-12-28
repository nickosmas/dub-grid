import { useMemo, useState, type ReactNode } from "react";
import type { MobileProfileSession } from "@dubgrid/contracts";
import { useMutation, useQuery } from "@tanstack/react-query";
import { StyleSheet, View } from "react-native";
import { Text } from "../../../shared/components/Text";
import { AppText } from "../../../shared/components/AppText";
import { BottomSheetModal, SheetHeader } from "../../../shared/components/BottomSheetModal";
import { Button } from "../../../shared/components/Button";
import { ConfirmationModal } from "../../../shared/components/ConfirmationModal";
import { EmptyStateCard } from "../../../shared/components/EmptyStateCard";
import { PressableRow } from "../../../shared/components/PressableRow";
import { useModalHandoff } from "../../../shared/hooks/useModalHandoff";
import { mobileQueryKeys } from "../../../shared/lib/mobile-query-keys";
import {
  getProfileSessions,
  requireMobileCredentialAssurance,
  revokeProfileSession,
  signOutMobileSessions,
} from "../../../shared/lib/api";
import {
  disablePushForCurrentDevice,
  handleExpiredMobileSession,
} from "../../../shared/lib/auth-reset";
import { pushClientFriendlyErrorToast } from "../../../shared/lib/errors";
import { Collapsible } from "../../../shared/motion/Collapsible";
import { DisclosureChevron } from "../../../shared/motion/DisclosureChevron";
import { useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import { useToast } from "../../../shared/providers/ToastProvider";
import {
  mobileSheetText,
  mobileSpace,
  mobileText,
  mobileTextWeighted,
  type MobileColors,
} from "../../../shared/theme/tokens";
import { useAccessToken } from "../../auth/hooks/useAccessToken";
import { IS_NATIVE_LIST } from "../../../shared/lib/native-list";
import { ProfileList } from "./ProfilePrimitives";
import { SessionDetails } from "./SessionDetails";
import { SignOutScopes, type SignOutScope } from "./SignOutScopes";
import { useMobileStepUpAction } from "../hooks/useMobileStepUpAction";
import {
  formatSessionDeviceLabel,
  formatSessionClient,
  formatSessionLastActive,
  formatSessionPlatform,
  sessionPlatformIcon,
} from "./session-format";
import { AppIcon } from "../../../shared/components/AppIcon";

type SessionConfirmation =
  { kind: "scope"; scope: SignOutScope } | { kind: "revoke"; session: MobileProfileSession };

type Step =
  { kind: "list" } | { kind: "device"; session: MobileProfileSession } | { kind: "signOut" };

const LIST: Step = { kind: "list" };

/**
 * Every device signed in to this account. One sheet with steps, since a sheet
 * never opens another: the list, then one device or the ways to sign several out.
 */
export function DevicesSheet({ visible, onDismiss }: { visible: boolean; onDismiss: () => void }) {
  const accessToken = useAccessToken();
  const { pushToast } = useToast();
  const handoff = useModalHandoff();
  const stepUp = useMobileStepUpAction();
  const [step, setStep] = useState<Step>(LIST);
  const [pendingConfirmation, setPendingConfirmation] = useState<SessionConfirmation | null>(null);
  const [sessionScopeLoading, setSessionScopeLoading] = useState<SignOutScope | null>(null);
  // Reset as it opens, so the sheet doesn't change under the closing slide.
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) setStep(LIST);
  }

  const sessionsQuery = useQuery({
    queryKey: mobileQueryKeys.profileSessions(accessToken),
    queryFn: ({ signal }) => getProfileSessions(accessToken!, signal),
    // Asked as it opens, so the list is current.
    enabled: Boolean(accessToken) && visible,
  });
  const revokeMutation = useMutation({
    mutationFn: ({
      actionAccessToken,
      refreshTokenHash,
    }: {
      actionAccessToken: string;
      refreshTokenHash: string;
    }) => revokeProfileSession(actionAccessToken, refreshTokenHash),
    onSuccess: async () => {
      await sessionsQuery.refetch();
      pushToast({
        tone: "success",
        title: "Device signed out",
        message: "It has to sign in again to use the app.",
      });
    },
    onError: (error) => {
      pushClientFriendlyErrorToast(pushToast, {
        error,
        title: "Couldn't sign out that device",
        fallbackMessage: "Try again.",
      });
    },
  });
  const active = sessionsQuery.data?.active ?? [];
  const stale = sessionsQuery.data?.stale ?? [];
  const hasOtherActiveSession = active.some((session) => !session.isCurrent);

  async function handleSessionAction(scope: SignOutScope) {
    if (sessionScopeLoading) {
      return;
    }

    setSessionScopeLoading(scope);
    try {
      const completed = await stepUp.run(async (actionAccessToken) => {
        // Fresh proof first, so a cancelled confirmation changes nothing.
        await requireMobileCredentialAssurance(actionAccessToken);
        if (scope === "global") {
          // This device is about to lose its session too, so stop its pushes
          // while the token is still valid.
          await disablePushForCurrentDevice();
        }
        await signOutMobileSessions(actionAccessToken, { scope });
      });
      if (!completed) return;

      if (scope === "global") {
        // Every session is already revoked; this only clears the device.
        await handleExpiredMobileSession();
      } else {
        await sessionsQuery.refetch();
      }
    } catch (error) {
      pushClientFriendlyErrorToast(pushToast, {
        error,
        title: "Couldn't sign out",
        fallbackMessage: "Try again.",
      });
    } finally {
      setSessionScopeLoading(null);
    }
  }

  async function confirmSessionAction(): Promise<void> {
    const action = pendingConfirmation;
    if (!action) return;

    if (action.kind === "scope") {
      setPendingConfirmation(null);
      // Signing out everywhere ends the session under whatever is still open,
      // so the sheet closes first, and only once the confirmation has left:
      // iOS drops one of two modals closed together.
      handoff(() => {
        if (action.scope === "global") onDismiss();
        else setStep(LIST);
        void handleSessionAction(action.scope);
      });
      return;
    }

    // Closed before the identity check: on a phone the confirmation is the
    // system alert, which would reopen the moment a cancelled check ended.
    setPendingConfirmation(null);
    try {
      const completed = await stepUp.run((actionAccessToken) =>
        revokeMutation.mutateAsync({
          actionAccessToken,
          refreshTokenHash: action.session.refreshTokenHash,
        }),
      );
      if (!completed) return;
      setStep(LIST);
    } catch {
      // The mutation owns its user-facing error. The device stays open for an
      // explicit retry or cancel.
    }
  }

  const isScopeConfirmation = pendingConfirmation?.kind === "scope";
  const isGlobalConfirmation = isScopeConfirmation && pendingConfirmation.scope === "global";
  const confirmationTitle = isGlobalConfirmation
    ? "Sign out all devices?"
    : isScopeConfirmation
      ? "Sign out other devices?"
      : pendingConfirmation?.kind === "revoke"
        ? `Sign out ${formatSessionDeviceLabel(pendingConfirmation.session)}?`
        : "Sign out this device?";
  const confirmationBody = isGlobalConfirmation
    ? "You'll need to sign in again here."
    : isScopeConfirmation
      ? undefined
      : "It will lose access right away.";

  const busy = revokeMutation.isPending || sessionScopeLoading != null;
  const session = step.kind === "device" ? step.session : null;
  let title = "Signed-in devices";
  let footer: ReactNode = null;
  if (session) {
    title = formatSessionDeviceLabel(session);
    // Signing this device out belongs to "All devices", which says so.
    footer = session.isCurrent ? null : (
      <Button
        label="Sign out"
        loading={revokeMutation.isPending}
        onPress={() => setPendingConfirmation({ kind: "revoke", session })}
        tone="danger"
      />
    );
  } else if (step.kind === "signOut") {
    title = "Sign out devices";
  } else {
    footer = (
      <Button
        label="Sign out devices"
        loading={sessionScopeLoading != null}
        onPress={() => setStep({ kind: "signOut" })}
        tone="neutral"
      />
    );
  }

  return (
    <>
      <BottomSheetModal
        debugName="Signed-in devices"
        dismissDisabled={busy}
        footer={footer}
        header={
          <SheetHeader
            onBack={step.kind === "list" || busy ? undefined : () => setStep(LIST)}
            subtitle={session?.isCurrent ? "This device" : undefined}
            title={title}
          />
        }
        onDismiss={onDismiss}
        scrollable
        visible={visible && !stepUp.active}
      >
        {session ? (
          <SessionDetails session={session} />
        ) : step.kind === "signOut" ? (
          <SignOutScopes
            hasOtherSessions={hasOtherActiveSession}
            onSelect={(scope) => setPendingConfirmation({ kind: "scope", scope })}
          />
        ) : (
          <DeviceList
            active={active}
            onOpen={(opened) => setStep({ kind: "device", session: opened })}
            stale={stale}
          />
        )}
      </BottomSheetModal>
      <ConfirmationModal
        body={confirmationBody}
        iconName="signOut"
        confirmLabel="Sign out"
        confirmTone="danger"
        loading={busy}
        onCancel={() => setPendingConfirmation(null)}
        onConfirm={confirmSessionAction}
        title={confirmationTitle}
        visible={pendingConfirmation != null}
      />
      {stepUp.sheet}
    </>
  );
}

function DeviceList({
  active,
  stale,
  onOpen,
}: {
  active: MobileProfileSession[];
  stale: MobileProfileSession[];
  onOpen: (session: MobileProfileSession) => void;
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const [isStaleOpen, setStaleOpen] = useState(false);

  return (
    <View style={styles.list}>
      <AppText style={mobileSheetText} tone="secondary" variant="body">
        If you don't recognize a device, sign it out and change your password.
      </AppText>
      {active.length === 0 ? (
        <EmptyStateCard compact title="No devices signed in" />
      ) : (
        <ProfileList>
          {active.map((session, index) => (
            <SessionRow
              key={session.id}
              isLast={index === active.length - 1}
              session={session}
              onPress={() => onOpen(session)}
            />
          ))}
        </ProfileList>
      )}
      {stale.length > 0 ? (
        <ProfileList>
          {/* A disclosure row as the system's lists draw one: the
              chevron points on while closed and turns down open. */}
          <PressableRow
            accessibilityLabel={`Inactive devices (${stale.length})`}
            style={[
              styles.disclosureRow,
              isStaleOpen && !IS_NATIVE_LIST && styles.sessionRowDivider,
            ]}
            onPress={() => setStaleOpen((open) => !open)}
          >
            <Text style={styles.disclosureLabel}>Inactive devices ({stale.length})</Text>
            <DisclosureChevron
              closed={IS_NATIVE_LIST ? "forward" : "down"}
              color={mobileColors.textSubtle}
              open={isStaleOpen}
              size={IS_NATIVE_LIST ? 17 : 20}
            />
            {isStaleOpen && IS_NATIVE_LIST ? <View style={styles.insetDivider} /> : null}
          </PressableRow>
          <Collapsible open={isStaleOpen}>
            {stale.map((session, index) => (
              <SessionRow
                key={session.id}
                isLast={index === stale.length - 1}
                session={session}
                onPress={() => onOpen(session)}
              />
            ))}
          </Collapsible>
        </ProfileList>
      ) : null}
    </View>
  );
}

function SessionRow({
  session,
  isLast,
  onPress,
}: {
  session: MobileProfileSession;
  isLast: boolean;
  onPress: () => void;
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const label = formatSessionDeviceLabel(session);

  return (
    <PressableRow
      style={[styles.sessionRow, !isLast && !IS_NATIVE_LIST && styles.sessionRowDivider]}
      onPress={onPress}
    >
      {IS_NATIVE_LIST ? (
        // The device's glyph alone, in the list's ink, as Settings marks a row.
        <View style={styles.sessionGlyph}>
          <AppIcon
            color={mobileColors.textSecondary}
            name={sessionPlatformIcon(session.platform)}
            size={24}
          />
        </View>
      ) : (
        <View style={styles.sessionIcon}>
          <Text fit="fixed" style={styles.sessionIconText}>
            {formatSessionPlatform(session.platform)}
          </Text>
        </View>
      )}
      <View style={styles.sessionCopy}>
        <View style={styles.sessionTitleRow}>
          <Text style={styles.sessionTitle}>{label}</Text>
          {session.isCurrent ? (
            <View style={styles.sessionCurrentBadge}>
              <Text fit="compact" style={styles.sessionCurrentBadgeText}>
                This device
              </Text>
            </View>
          ) : null}
        </View>
        <Text style={styles.sessionBody}>
          {formatSessionClient(session)} · {formatSessionLastActive(session.lastActiveAt)}
        </Text>
      </View>
      {!isLast && IS_NATIVE_LIST ? <View style={styles.sessionInsetDivider} /> : null}
    </PressableRow>
  );
}

const createStyles = (mobileColors: MobileColors) =>
  StyleSheet.create({
    list: {
      gap: mobileSpace.md,
    },
    sessionRow: {
      alignItems: "center",
      flexDirection: "row",
      gap: 12,
      minHeight: 70,
      paddingHorizontal: 16,
      paddingVertical: 12,
    },
    sessionRowDivider: {
      borderBottomColor: mobileColors.borderSubtle,
      borderBottomWidth: StyleSheet.hairlineWidth,
    },
    sessionIcon: {
      alignItems: "center",
      backgroundColor: mobileColors.surfaceSecondary,
      borderColor: mobileColors.borderSubtle,
      borderRadius: 18,
      borderWidth: 1,
      height: 36,
      justifyContent: "center",
      width: 36,
    },
    sessionGlyph: {
      alignItems: "center",
      width: 28,
    },
    // Inset to the text, past the 28pt glyph.
    sessionInsetDivider: {
      backgroundColor: mobileColors.borderSubtle,
      bottom: 0,
      height: StyleSheet.hairlineWidth,
      left: 16 + 28 + 12,
      position: "absolute",
      right: 0,
    },
    insetDivider: {
      backgroundColor: mobileColors.borderSubtle,
      bottom: 0,
      height: StyleSheet.hairlineWidth,
      left: 16,
      position: "absolute",
      right: 0,
    },
    sessionIconText: {
      ...mobileText.micro,
      color: mobileColors.textSecondary,
    },
    sessionCopy: {
      flex: 1,
      gap: mobileSpace.xs,
      minWidth: 0,
    },
    sessionTitleRow: {
      alignItems: "center",
      flexDirection: "row",
      gap: 8,
      minWidth: 0,
    },
    sessionTitle: {
      ...mobileTextWeighted("rowTitle", "medium"),
      color: mobileColors.textPrimary,
      flexShrink: 1,
      minWidth: 0,
    },
    // A tinted capsule on the phones, without an outline, at a size to read.
    sessionCurrentBadge: {
      backgroundColor: IS_NATIVE_LIST ? mobileColors.brandSoft : mobileColors.brand,
      borderRadius: 999,
      paddingHorizontal: mobileSpace.sm,
      paddingVertical: mobileSpace.xs,
    },
    sessionCurrentBadgeText: IS_NATIVE_LIST
      ? { ...mobileTextWeighted("meta", "semibold"), color: mobileColors.controlSecondaryFg }
      : { ...mobileTextWeighted("meta", "bold"), color: mobileColors.textInverse },
    sessionBody: {
      ...mobileText.body,
      color: mobileColors.textMuted,
    },
    disclosureRow: {
      alignItems: "center",
      flexDirection: "row",
      gap: mobileSpace.md,
      justifyContent: "space-between",
      minHeight: 52,
      paddingHorizontal: 16,
      paddingVertical: 12,
    },
    disclosureLabel: {
      ...(IS_NATIVE_LIST ? mobileText.rowTitle : mobileTextWeighted("cardTitle", "medium")),
      color: mobileColors.textPrimary,
    },
  });
