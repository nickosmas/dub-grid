import { useCallback, useMemo, useRef, useState, type ReactNode } from "react";
import { router } from "expo-router";
import {
  Dimensions,
  StyleSheet,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, { useAnimatedScrollHandler, useSharedValue } from "react-native-reanimated";
import { Button } from "../../../shared/components/Button";
import { DubGridLockup, getLockupOpticalCenter } from "../../../shared/components/BrandMark";
import { GradientBackdrop } from "../../../shared/components/GradientBackdrop";
import { getSideColumnTopOffset } from "../../../shared/components/screen-layout";
import { hapticSelection } from "../../../shared/lib/haptics";
import { markHasSeenOnboarding } from "../../auth/hooks/useHasSeenOnboarding";
import { useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import { type MobileColors } from "../../../shared/theme/tokens";
import { OnboardingCard } from "../components/OnboardingCard";
import { OnboardingPagination } from "../components/OnboardingPagination";
import { CoverShiftsPreview } from "../components/previews/CoverShiftsPreview";
import { HomePhonePreview } from "../components/previews/HomePhonePreview";
import { TeamPreview } from "../components/previews/TeamPreview";

const LOCKUP_SIZE = 30;

// Three slides, then sign-in. Notifications are asked for after the first
// sign-in instead (`NotificationsStep`), where the app can name the
// organization and register the device at once.
const SLIDES: Array<{ visual: ReactNode; title: string; body: string }> = [
  {
    visual: <HomePhonePreview />,
    title: "Welcome to DubGrid",
    body: "Your schedule, shift requests and team updates in one place. Here's a quick look before you sign in.",
  },
  {
    visual: <CoverShiftsPreview />,
    title: "Cover shifts on the go",
    body: "Pick up open shifts, swap with teammates, or call off, with your manager's approval.",
  },
  {
    visual: <TeamPreview />,
    title: "Know who you work with",
    body: "See who's on with you, and whose shifts you could swap for.",
  },
];

const AnimatedScrollView = Animated.ScrollView;

export default function OnboardingScreen() {
  const mobileColors = useMobileColors();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const [pageWidth, setPageWidth] = useState(Dimensions.get("window").width);
  // Where the logo centres in the header row, so it can line up with the
  // camera; the Skip button beside it grows with the text size.
  const [brandCentre, setBrandCentre] = useState<number | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const scrollX = useSharedValue(0);
  const scrollRef = useRef<Animated.ScrollView>(null);
  const lastIndexRef = useRef(0);

  const scrollHandler = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollX.value = event.contentOffset.x;
    },
  });

  const handleMomentumScrollEnd = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const offsetX = event.nativeEvent.contentOffset.x;
      const nextIndex = Math.round(offsetX / pageWidth);
      if (nextIndex !== lastIndexRef.current) {
        lastIndexRef.current = nextIndex;
        hapticSelection();
      }
      setActiveIndex(nextIndex);
    },
    [pageWidth],
  );

  const completeOnboarding = useCallback(async () => {
    await markHasSeenOnboarding(true);
    router.replace("/(auth)/login");
  }, []);

  const handleFinish = useCallback(() => {
    void completeOnboarding();
  }, [completeOnboarding]);

  const goToSlide = useCallback(
    (index: number) => {
      scrollRef.current?.scrollTo({ x: index * pageWidth, animated: true });
      // Set here rather than left to `onMomentumScrollEnd`, which a
      // programmatic scroll does not reliably fire (Android, web): the footer
      // stayed on the old slide's button and Continue only ever went one page.
      lastIndexRef.current = index;
      setActiveIndex(index);
    },
    [pageWidth],
  );

  const handleAdvance = useCallback(() => {
    goToSlide(activeIndex + 1);
  }, [activeIndex, goToSlide]);

  const lastIndex = SLIDES.length - 1;
  const isLast = activeIndex >= lastIndex;

  return (
    <View style={styles.root}>
      {/* A brand halo behind the header, fading out before the copy starts.
          Outside the safe area on purpose: it is `position: absolute; top: 0`,
          and Yoga positions an absolute child from its parent's *padding* edge,
          so inside the SafeAreaView it started below the notch and left a flat
          band of background across the status bar. */}
      <GradientBackdrop height="100%" kind="aurora" />
      <SafeAreaView style={styles.safeArea}>
        <View
          style={[
            styles.headerRow,
            { marginTop: getSideColumnTopOffset(insets, brandCentre ?? undefined) },
          ]}
        >
          <View
            onLayout={({ nativeEvent: { layout } }) =>
              setBrandCentre(getLockupOpticalCenter(layout.y + layout.height / 2, LOCKUP_SIZE))
            }
            style={styles.brand}
          >
            <DubGridLockup color={mobileColors.textPrimary} fontSize={LOCKUP_SIZE} />
          </View>
          {/* Hidden rather than removed on the last slide, where the footer's
              own actions are the way on: unmounting it let the header row
              shrink and nudged the logo. */}
          <View
            accessibilityElementsHidden={isLast}
            importantForAccessibility={isLast ? "no-hide-descendants" : "auto"}
            pointerEvents={isLast ? "none" : "auto"}
            style={[styles.skipButton, isLast && styles.skipButtonHidden]}
          >
            <Button label="Skip" onPress={handleFinish} tone="link" />
          </View>
        </View>

        <View
          style={styles.scroller}
          onLayout={(event) => {
            const width = event.nativeEvent.layout.width;
            if (width > 0 && width !== pageWidth) {
              setPageWidth(width);
            }
          }}
        >
          <AnimatedScrollView
            ref={scrollRef}
            horizontal
            pagingEnabled
            scrollEventThrottle={16}
            showsHorizontalScrollIndicator={false}
            onScroll={scrollHandler}
            onMomentumScrollEnd={handleMomentumScrollEnd}
            decelerationRate="fast"
            testID="onboarding-pager"
          >
            {SLIDES.map((slide, index) => (
              <OnboardingCard
                key={slide.title}
                visual={slide.visual}
                title={slide.title}
                body={slide.body}
                width={pageWidth}
                index={index}
                scrollX={scrollX}
              />
            ))}
          </AnimatedScrollView>
        </View>

        <View style={styles.footer}>
          <OnboardingPagination count={SLIDES.length} pageWidth={pageWidth} scrollX={scrollX} />
          <Button
            label={isLast ? "Sign in" : "Continue"}
            onPress={isLast ? handleFinish : handleAdvance}
          />
        </View>
      </SafeAreaView>
    </View>
  );
}

const createStyles = (mobileColors: MobileColors) =>
  StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: mobileColors.background,
    },
    safeArea: {
      flex: 1,
    },
    headerRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      // Matches the footer/slide gutter so the logo shares their left edge.
      paddingHorizontal: 24,
      paddingTop: 8,
      paddingBottom: 4,
    },
    brand: {
      flexDirection: "row",
      alignItems: "center",
    },
    skipButton: {
      minWidth: 64,
      alignItems: "flex-end",
    },
    skipButtonHidden: {
      opacity: 0,
    },
    scroller: {
      flex: 1,
    },
    footer: {
      paddingHorizontal: 24,
      paddingBottom: 16,
      gap: 24,
      alignItems: "stretch",
    },
  });
