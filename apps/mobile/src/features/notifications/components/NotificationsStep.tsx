import { useCallback, useMemo, useState } from "react";
import { StyleSheet, View, useWindowDimensions } from "react-native";
import Animated from "react-native-reanimated";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { Button } from "../../../shared/components/Button";
import {
  AppColors,
  DayPageBackdrop,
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
import { useIsDarkMode, useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import {
  mobileHomeGlass,
  mobileMotion,
  mobileSpace,
  mobileText,
  type MobileColors,
} from "../../../shared/theme/tokens";
import {
  DAY_PAGE_FORM_GUTTER,
  dayPageColorAt,
  dayPageHeight,
  dayPageWash,
} from "../../../shared/theme/day-page";
import type { AmbientRect } from "../../dashboard/art/hero-ambient";
import {
  PreviewGroundContext,
  type PreviewGround,
} from "../../onboarding/components/previews/preview-ground";
import { useBootstrap } from "../../auth/hooks/useBootstrap";
import { getIsoDateInTimeZone } from "../../schedule/lib/schedule";
import { useTurnOnNotifications } from "../hooks/useTurnOnNotifications";
import {
  settleNotificationsStep,
  useNotificationsStepDecision,
} from "../lib/notifications-step-decision";
import { NotificationsLockScreen } from "./NotificationsLockScreen";

// Until it is measured: the title and three lines under it.
const COPY_BOTTOM = 150;

// The pane past the fold touches every edge but the left one.
const SPLIT_EDGES = ["top", "right", "bottom"] as const;

/**
 * Turn on notifications, asked once per person per device right after their
 * first sign-in, before Home. It shows only while the OS can still show its
 * prompt; otherwise nothing appears at all. It names the organization and
 * shows what will arrive, then hands the decision to the OS prompt; whichever
 * way that goes, Home is next.
 *
 * It is decided before the app opens (`notifications-step-decision`), so it
 * arrives as the page, over a Home that was never on screen.
 */
export function NotificationsStep() {
  const { accessToken } = useSessionState();
  const bootstrap = useBootstrap(accessToken).data;
  const userId = getUserIdFromAccessToken(accessToken);
  const decision = useNotificationsStepDecision(userId);
  // Decided only after the app opened (a path that skipped the sign-in and
  // the splash), it fades in rather than cut over a Home already drawn.
  const [arrivedDecided] = useState(() => decision !== undefined);

  const finish = useCallback(() => {
    if (userId) settleNotificationsStep(userId);
  }, [userId]);

  if (decision !== true || !userId || !bootstrap) return null;

  return (
    <NotificationsStepScreen
      approvesRequests={bootstrap.permissions.canApproveShiftRequests}
      fadesIn={!arrivedDecided}
      onDone={finish}
      orgId={bootstrap.currentOrg.id}
      timeZone={bootstrap.currentOrg.timezone ?? null}
      userId={userId}
    />
  );
}

function NotificationsStepScreen({
  userId,
  orgId,
  timeZone,
  approvesRequests,
  fadesIn,
  onDone,
}: {
  userId: string;
  orgId: string;
  timeZone: string | null;
  approvesRequests: boolean;
  fadesIn: boolean;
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
      ...(footerTop === null ? [] : [{ x: 0, y: footerTop, width, height }]),
    ],
    [copyBottom, footerTop, height, insets.top, width],
  );
  const isDark = useIsDarkMode();
  // The phone's foot fades into the page's own colors, where it stands.
  const ground = useMemo<PreviewGround | null>(() => {
    if (isSplit || slotHeight === null) return null;
    const page = dayPageHeight(previewTop, height);
    const wash = dayPageWash(day.look, isDark, previewTop, page);
    return (above) => dayPageColorAt(wash, Math.min(1, (previewTop + slotHeight - above) / page));
  }, [day.look, height, isDark, isSplit, previewTop, slotHeight]);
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
        Hear the moment your shifts change or a request is answered.
      </Text>
    </>
  );

  // The lock screen and the answer, on the page's own ground beside the color when opened out.
  const pane = (
    <>
      <View style={[styles.content, isSplit && styles.onPane]}>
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
            <PreviewGroundContext.Provider value={ground}>
              <NotificationsLockScreen
                approvesRequests={approvesRequests}
                heldWide={isSplit}
                today={today}
              />
            </PreviewGroundContext.Provider>
          </AppColors>
        </View>
      </View>
      <View
        style={[styles.footer, isSplit && styles.footerOnPane]}
        onLayout={({ nativeEvent: { layout } }) => setFooterTop(layout.y)}
      >
        <DayPageForm look={day.look}>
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
      entering={motionEnabled && fadesIn ? fadeIn(mobileMotion.duration.base) : undefined}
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
          // Opened out, the lock screen and the answer stand on the page beside
          // the color, level with the words on the other half, with no card
          // (owner, 2026-12-22).
          <View style={[styles.pane, { marginTop: Math.max(0, side.copyTop - insets.top) }]}>
            {pane}
          </View>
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
    onPane: {
      paddingTop: 0,
      paddingHorizontal: 0,
    },
    footerOnPane: {
      paddingHorizontal: 0,
      paddingBottom: 0,
    },
    pane: {
      flex: 1,
      marginLeft: DAY_PAGE_FORM_GUTTER,
      marginRight: mobileSpace["2xl"],
      marginBottom: mobileSpace["3xl"],
    },
    actions: {
      gap: mobileSpace.xs,
    },
  });
