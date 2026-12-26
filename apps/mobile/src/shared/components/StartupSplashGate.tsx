import { useEffect, useRef, useState, type PropsWithChildren } from "react";
import { StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";
import * as SplashScreen from "expo-splash-screen";
import { useBootstrap } from "../../features/auth/hooks/useBootstrap";
import { isManagementOnly } from "../../features/auth/hooks/employmentStatus";
import { authEntryRecorder } from "../../features/auth/lib/auth-entry-measurement";
import { prefetchHomeQueries } from "../../features/auth/lib/prefetch-home";
import { useHasSeenOnboarding } from "../../features/auth/hooks/useHasSeenOnboarding";
import { useNotificationsStepDecision } from "../../features/notifications/lib/notifications-step-decision";
import { useSessionState } from "../providers/AuthSessionProvider";
import { useAppLockState } from "../providers/AppLockProvider";
import { appLockUnsupported } from "../lib/app-lock";
import { getUserIdFromAccessToken } from "../lib/access-token";
import { fadeOut } from "../motion/entrance";
import { useMotionPreference } from "../motion/useMotionPreference";
import { useStartupHold } from "../lib/startup-hold";
import { mobileMotion } from "../theme/tokens";
import { AppSplashScreen } from "./AppSplashScreen";

const MAX_BOOTSTRAP_SPLASH_MS = 15_000;
/** Home mounts within a few frames of its data; a launch that opens elsewhere waits no longer. */
const HOME_CLAIM_MS = 400;
/** Past this Home shows a plain skeleton itself, rather than keep the launch image up. */
const HOME_HOLD_MS = 4_000;

/**
 * The app's one and only splash.
 *
 * It lives above the router and holds a single `<AppSplashScreen />` instance
 * from launch until the first screen the user can actually act on is ready.
 * Screens must never render their own: two instances in sequence read as the
 * splash showing twice, because the second one restarts the wordmark fade from
 * zero and re-randomizes the logo cell timings. The router renders *underneath*
 * this overlay rather than being replaced by it, so the index route can resolve
 * its destination and hand off while the splash still covers the seam.
 *
 * The completion latch is one-way. Nothing that happens later in the session —
 * a bootstrap refetch, a realtime invalidation, a sign-in on a fresh token —
 * can bring the splash back.
 */
export function StartupSplashGate({ children }: PropsWithChildren) {
  const { accessToken, isLoading: isSessionLoading } = useSessionState();
  const bootstrapQuery = useBootstrap(accessToken);
  const onboardingQuery = useHasSeenOnboarding();
  const { d } = useMotionPreference();
  const lockState = useAppLockState();
  const [bootstrapBudgetElapsed, setBootstrapBudgetElapsed] = useState(false);
  const userId = getUserIdFromAccessToken(accessToken);
  const notificationsStep = useNotificationsStepDecision(userId);

  // Owned here, not by a route: the native splash has to come down on every
  // launch, including deep links that mount a screen without passing through
  // the index route. `preventAutoHideAsync` in the root layout holds it open
  // forever otherwise, and the app looks frozen on its launch image.
  const hasHiddenNativeSplashRef = useRef(false);
  useEffect(() => {
    if (hasHiddenNativeSplashRef.current) {
      return;
    }

    hasHiddenNativeSplashRef.current = true;
    SplashScreen.hideAsync().catch(() => {});
  }, []);

  useEffect(() => {
    const timeout = setTimeout(() => {
      setBootstrapBudgetElapsed(true);
    }, MAX_BOOTSTRAP_SPLASH_MS);

    return () => {
      clearTimeout(timeout);
    };
  }, []);

  // Home's first queries start as soon as bootstrap names the role, beside
  // the splash rather than after the tab tree mounts.
  const hasPrefetchedHomeRef = useRef(false);
  const bootstrapData = bootstrapQuery.data;
  useEffect(() => {
    if (hasPrefetchedHomeRef.current || !accessToken || !bootstrapData) return;
    hasPrefetchedHomeRef.current = true;
    prefetchHomeQueries(accessToken, bootstrapData);
  }, [accessToken, bootstrapData]);

  // Bootstrap is part of startup, not part of the tab tree: the tab bar's
  // shape and the Home tab's choice of screen both depend on it, so releasing
  // before it lands pops tabs in and paints the wrong skeleton. Waiting here
  // means the tab tree mounts with it already cached.
  //
  // `isLoading` is false while the query is disabled (signed out) and false
  // again the moment it settles either way, so a bootstrap failure still lifts
  // the splash and lets the tab gate show its locked state.
  // No minimum time: the splash is the launch image held still, so it lifts
  // the moment the first screen is ready (owner, 2026-11-04).
  //
  // Turn on notifications comes before Home, so the splash also waits to know
  // whether it shows: found out after, it appeared over a Home on screen.
  const isStartupResolved =
    !isSessionLoading &&
    !(userId !== null && notificationsStep === undefined && !bootstrapBudgetElapsed) &&
    !onboardingQuery.isLoading &&
    // The app lock's setting must be known before a signed-in app shows.
    !(Boolean(accessToken) && !appLockUnsupported && lockState === "loading") &&
    !(
      Boolean(accessToken) &&
      bootstrapQuery.isLoading &&
      bootstrapQuery.fetchStatus !== "paused" &&
      !bootstrapBudgetElapsed
    );

  // Home's top is the day's colors or the calm page, and only its own reads
  // tell which, so the splash stays over it until it knows, rather than show a
  // holiday and swap it for a day off (owner, 2026-12-20).
  const homeHold = useStartupHold();
  const [homeWait, setHomeWait] = useState<"claim" | "hold" | "over">("claim");
  // A management-only user has no Home: they open on the Schedule.
  const opensHome =
    bootstrapData != null &&
    !(
      bootstrapData.effectiveRole === "user" &&
      isManagementOnly(
        bootstrapData.linkedEmployee?.focusAreaIds ?? [],
        bootstrapData.linkedEmployee?.departmentIds ?? [],
      )
    );
  // Under the notifications step Home isn't seen, so its look needn't hold the splash.
  const waitsForHome =
    isStartupResolved && Boolean(accessToken) && opensHome && notificationsStep !== true;
  useEffect(() => {
    if (!waitsForHome) return;
    const claim = setTimeout(() => setHomeWait("hold"), HOME_CLAIM_MS);
    const hold = setTimeout(() => setHomeWait("over"), HOME_HOLD_MS);
    return () => {
      clearTimeout(claim);
      clearTimeout(hold);
    };
  }, [waitsForHome]);
  const isHomeSettled =
    !waitsForHome ||
    homeHold === "settled" ||
    homeWait === "over" ||
    (homeWait === "hold" && homeHold === "unclaimed");
  const isFirstScreenReady = isStartupResolved && isHomeSettled;

  // Latched during render rather than synced in an effect: an effect would
  // leave the splash up for one extra frame after the app is ready, and this
  // assignment is monotonic, so a double render can't undo it.
  const hasCompletedRef = useRef(false);
  if (isFirstScreenReady) {
    hasCompletedRef.current = true;
  }

  useEffect(() => {
    if (isFirstScreenReady) {
      authEntryRecorder.markStartupGateReady();
    }
  }, [isFirstScreenReady]);

  return (
    <View style={styles.root}>
      {children}
      {hasCompletedRef.current ? null : (
        <Animated.View
          exiting={fadeOut(d(mobileMotion.duration.base))}
          pointerEvents="none"
          style={styles.overlay}
        >
          <AppSplashScreen />
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  overlay: {
    ...StyleSheet.absoluteFill,
    // Both, deliberately: iOS orders siblings by tree position and honours
    // zIndex, Android reorders them by elevation and ignores zIndex once any
    // sibling has one. The splash root paints an opaque background, which
    // Android elevation requires.
    zIndex: 24,
    elevation: 24,
  },
});
