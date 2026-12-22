import { useCallback, useEffect, useMemo, useState } from "react";
import { StyleSheet, View, useWindowDimensions } from "react-native";
import Animated from "react-native-reanimated";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { AppText } from "../../../shared/components/AppText";
import { Button } from "../../../shared/components/Button";
import {
  AppColors,
  DayPageBackdrop,
  DayPageCard,
  DayPageForm,
  DayPageSide,
  useDayPageFold,
  useDayPageSideRects,
  usePhoneDay,
} from "../../../shared/components/DayPage";
import { getSideColumnTopOffset } from "../../../shared/components/screen-layout";
import { Text } from "../../../shared/components/Text";
import { getUserIdFromAccessToken } from "../../../shared/lib/access-token";
import { loadNotificationsAsk, saveNotificationsAsk } from "../../../shared/lib/session";
import { fadeIn, fadeOut } from "../../../shared/motion/entrance";
import { useMotionPreference } from "../../../shared/motion/useMotionPreference";
import { useSessionState } from "../../../shared/providers/AuthSessionProvider";
import { useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import {
  mobileHomeGlass,
  mobileMotion,
  mobileSpace,
  mobileText,
  type MobileColors,
} from "../../../shared/theme/tokens";
import { DAY_PAGE_FORM_GUTTER } from "../../../shared/theme/day-page";
import type { AmbientRect } from "../../dashboard/art/hero-ambient";
import { useBootstrap } from "../../auth/hooks/useBootstrap";
import { getIsoDateInTimeZone } from "../../schedule/lib/schedule";
import { useTurnOnNotifications } from "../hooks/useTurnOnNotifications";
import { shouldOfferNotificationsStep } from "../lib/notifications-ask";
import { getPromptPermissionState } from "../lib/push-permission";
import { NotificationsLockScreen } from "./NotificationsLockScreen";

// Until it is measured: the title and three lines under it.
const COPY_BOTTOM = 150;

// The pane past the fold touches every edge but the left one.
const SPLIT_EDGES = ["top", "right", "bottom"] as const;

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
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const { enabled: motionEnabled } = useMotionPreference();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const day = usePhoneDay();
  const [copyBottom, setCopyBottom] = useState(COPY_BOTTOM);
  const [footerTop, setFooterTop] = useState<number | null>(null);
  const [slotHeight, setSlotHeight] = useState<number | null>(null);
  // Opened out on an iPhone Duo: the words and the day's drawing on the left
  // half, the lock screen and the answer on the right.
  const fold = useDayPageFold();
  const isSplit = fold !== null;
  const side = useDayPageSideRects(fold, day.drawing);
  // The lock screen starts under the copy, as the light colors turn pale.
  const previewTop = insets.top + copyBottom + mobileSpace.lg;
  const words = useMemo<AmbientRect[]>(
    () => [
      { x: 0, y: insets.top, width, height: copyBottom },
      ...(footerTop === null ? [] : [{ x: 0, y: insets.top + footerTop, width, height }]),
    ],
    [copyBottom, footerTop, height, insets.top, width],
  );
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

  const copy = (
    <>
      <Text accessibilityRole="header" style={[styles.title, isSplit && styles.leading]}>
        Turn on notifications
      </Text>
      <Text style={[styles.body, isSplit && styles.leading]}>
        {`${orgName} posts your schedule in DubGrid. Hear the moment your shifts change or a request is answered.`}
      </Text>
    </>
  );

  // The lock screen and the answer: on a card beside the color when opened out.
  const pane = (
    <>
      <View style={[styles.content, isSplit && styles.onCard]}>
        {isSplit ? null : (
          <View
            style={styles.copy}
            onLayout={({ nativeEvent: { layout } }) => setCopyBottom(layout.y + layout.height)}
          >
            {copy}
          </View>
        )}
        <View
          style={styles.visual}
          onLayout={({ nativeEvent: { layout } }) => setSlotHeight(layout.height)}
        >
          <AppColors>
            <NotificationsLockScreen
              approvesRequests={approvesRequests}
              maxHeight={slotHeight}
              today={today}
            />
          </AppColors>
        </View>
      </View>
      <View
        style={[styles.footer, isSplit && styles.footerOnCard]}
        onLayout={({ nativeEvent: { layout } }) => setFooterTop(layout.y)}
      >
        <DayPageForm look={day.look}>
          <AppText align="center" style={styles.note} tone="muted" variant="meta">
            Choose which kinds any time in Profile.
          </AppText>
          <View style={styles.actions}>
            <Button label="Turn on notifications" loading={busy} onPress={() => handleTurnOn()} />
            <Button disabled={busy} label="Not now" onPress={() => handleLater()} tone="link" />
          </View>
        </DayPageForm>
      </View>
    </>
  );

  return (
    <Animated.View
      accessibilityViewIsModal
      entering={motionEnabled ? fadeIn(mobileMotion.duration.base) : undefined}
      exiting={motionEnabled ? fadeOut(mobileMotion.duration.base) : undefined}
      style={[StyleSheet.absoluteFill, styles.root]}
    >
      <DayPageBackdrop
        day={day}
        focus={side.focus}
        fold={fold}
        formFoot={isSplit ? height : previewTop}
        formTop={previewTop}
        text={isSplit ? side.text : words}
      />
      {isSplit ? (
        <DayPageSide
          drawing={day.drawing}
          fold={fold}
          rects={side}
          top={getSideColumnTopOffset(insets)}
        >
          {copy}
        </DayPageSide>
      ) : null}
      <SafeAreaView
        edges={isSplit ? SPLIT_EDGES : undefined}
        style={[styles.safeArea, isSplit && { marginLeft: fold }]}
      >
        {isSplit ? (
          // Opened out, the lock screen and the answer sit on a card beside the
          // color, level with the words on the other half.
          <DayPageCard
            look={day.look}
            style={[styles.paneCard, { marginTop: Math.max(0, side.copyTop - insets.top) }]}
          >
            {pane}
          </DayPageCard>
        ) : (
          pane
        )}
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
    leading: {
      textAlign: "left",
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
      color: mobileHomeGlass.text,
      textAlign: "center",
    },
    body: {
      ...mobileText.body,
      color: "rgba(255, 255, 255, 0.98)",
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
    onCard: {
      paddingTop: 0,
      paddingHorizontal: 0,
    },
    footerOnCard: {
      paddingHorizontal: 0,
      paddingBottom: 0,
    },
    paneCard: {
      flex: 1,
      marginLeft: DAY_PAGE_FORM_GUTTER,
      marginRight: mobileSpace["2xl"],
      marginBottom: mobileSpace["3xl"],
    },
    note: {
      marginBottom: mobileSpace.md,
    },
    actions: {
      gap: mobileSpace.xs,
    },
  });
