import { useCallback, useEffect, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import Animated from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";
import { Button } from "../../../shared/components/Button";
import { GradientBackdrop } from "../../../shared/components/GradientBackdrop";
import { Text } from "../../../shared/components/Text";
import { getUserIdFromAccessToken } from "../../../shared/lib/access-token";
import { loadNotificationsAsk, saveNotificationsAsk } from "../../../shared/lib/session";
import { fadeIn, fadeOut } from "../../../shared/motion/entrance";
import { useMotionPreference } from "../../../shared/motion/useMotionPreference";
import { useSessionState } from "../../../shared/providers/AuthSessionProvider";
import { useIsDarkMode, useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import {
  mobileMotion,
  mobileSpace,
  mobileText,
  type MobileColors,
} from "../../../shared/theme/tokens";
import { useBootstrap } from "../../auth/hooks/useBootstrap";
import { getIsoDateInTimeZone } from "../../schedule/lib/schedule";
import { useTurnOnNotifications } from "../hooks/useTurnOnNotifications";
import { shouldOfferNotificationsStep } from "../lib/notifications-ask";
import { getPromptPermissionState } from "../lib/push-permission";
import { NotificationsLockScreen } from "./NotificationsLockScreen";

type Phase = "checking" | "shown" | "done";

/**
 * Turn on notifications, asked once per person per device right after their
 * first sign-in, over the signed-in app. It shows only while the OS can still
 * show its prompt; otherwise nothing appears at all. It names the
 * organization and shows what will arrive, then hands the decision to the OS
 * prompt; whichever way that goes, Home is next.
 */
export function NotificationsStep() {
  const { accessToken } = useSessionState();
  const bootstrap = useBootstrap(accessToken).data;
  const userId = getUserIdFromAccessToken(accessToken);
  const [checked, setChecked] = useState<{ userId: string; phase: Phase } | null>(null);
  const phase: Phase = checked && checked.userId === userId ? checked.phase : "checking";
  const hasBootstrap = Boolean(bootstrap);

  useEffect(() => {
    if (!userId || !hasBootstrap) return;
    let cancelled = false;
    void Promise.all([getPromptPermissionState(), loadNotificationsAsk()])
      .then(([permission, records]) =>
        shouldOfferNotificationsStep(permission, records[userId]) ? "shown" : "done",
      )
      .catch((): Phase => "done")
      .then((next) => {
        if (!cancelled) setChecked({ userId, phase: next });
      });
    return () => {
      cancelled = true;
    };
  }, [hasBootstrap, userId]);

  const finish = useCallback(() => {
    if (userId) setChecked({ userId, phase: "done" });
  }, [userId]);

  if (phase !== "shown" || !userId || !bootstrap) return null;

  return (
    <NotificationsStepScreen
      approvesRequests={bootstrap.permissions.canApproveShiftRequests}
      onDone={finish}
      orgId={bootstrap.currentOrg.id}
      orgName={bootstrap.currentOrg.name}
      timeZone={bootstrap.currentOrg.timezone ?? null}
      userId={userId}
    />
  );
}

function NotificationsStepScreen({
  userId,
  orgId,
  orgName,
  timeZone,
  approvesRequests,
  onDone,
}: {
  userId: string;
  orgId: string;
  orgName: string;
  timeZone: string | null;
  approvesRequests: boolean;
  onDone: () => void;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const { enabled: motionEnabled } = useMotionPreference();
  const turnOn = useTurnOnNotifications(orgId);
  const [busy, setBusy] = useState(false);
  const today = useMemo(
    () =>
      getIsoDateInTimeZone(
        new Date(),
        timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
      ),
    [timeZone],
  );

  const handleTurnOn = async () => {
    setBusy(true);
    const answer = await turnOn();
    await saveNotificationsAsk(userId, { answer }).catch(() => undefined);
    onDone();
  };

  const handleLater = async () => {
    await saveNotificationsAsk(userId, { answer: "later" }).catch(() => undefined);
    onDone();
  };

  return (
    <Animated.View
      accessibilityViewIsModal
      entering={motionEnabled ? fadeIn(mobileMotion.duration.base) : undefined}
      exiting={motionEnabled ? fadeOut(mobileMotion.duration.base) : undefined}
      style={[StyleSheet.absoluteFill, styles.root]}
    >
      <StatusBar style={isDark ? "light" : "dark"} />
      <GradientBackdrop height="100%" kind="aurora" />
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.content}>
          <View style={styles.copy}>
            <Text accessibilityRole="header" style={styles.title}>
              Turn on notifications
            </Text>
            <Text style={styles.body}>
              {`${orgName} posts your schedule in DubGrid. Hear the moment your shifts change or a request is answered.`}
            </Text>
          </View>
          <View style={styles.visual}>
            <NotificationsLockScreen approvesRequests={approvesRequests} today={today} />
          </View>
        </View>
        <View style={styles.footer}>
          <Text style={styles.note}>Choose which kinds any time in Profile.</Text>
          <View style={styles.actions}>
            <Button label="Turn on notifications" loading={busy} onPress={() => handleTurnOn()} />
            <Button disabled={busy} label="Not now" onPress={() => handleLater()} tone="link" />
          </View>
        </View>
      </SafeAreaView>
    </Animated.View>
  );
}

const createStyles = (mobileColors: MobileColors) =>
  StyleSheet.create({
    root: {
      zIndex: 10,
      backgroundColor: mobileColors.background,
    },
    safeArea: {
      flex: 1,
    },
    content: {
      flex: 1,
      minHeight: 0,
      alignItems: "center",
      paddingTop: mobileSpace["4xl"],
      paddingHorizontal: mobileSpace["2xl"],
      gap: mobileSpace.lg,
    },
    copy: {
      alignItems: "center",
      gap: mobileSpace.md,
      maxWidth: 360,
    },
    title: {
      ...mobileText.display,
      color: mobileColors.textPrimary,
      textAlign: "center",
    },
    body: {
      ...mobileText.body,
      color: mobileColors.textMuted,
      textAlign: "center",
    },
    visual: {
      flex: 1,
      minHeight: 0,
      alignSelf: "stretch",
      justifyContent: "center",
    },
    footer: {
      paddingHorizontal: mobileSpace["2xl"],
      paddingTop: mobileSpace.lg,
      paddingBottom: mobileSpace.lg,
    },
    note: {
      ...mobileText.meta,
      color: mobileColors.textSubtle,
      textAlign: "center",
      marginBottom: mobileSpace.md,
    },
    actions: {
      gap: mobileSpace.xs,
    },
  });
