import { useCallback, useMemo, useRef, useState, type ReactNode } from "react";
import { router } from "expo-router";
import {
  Dimensions,
  StyleSheet,
  View,
  useWindowDimensions,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, { useAnimatedScrollHandler, useSharedValue } from "react-native-reanimated";
import { Button } from "../../../shared/components/Button";
import { DubGridLockup, getLockupOpticalCenter } from "../../../shared/components/BrandMark";
import {
  AppColors,
  DayPageBackdrop,
  DayPageForm,
  DayPageHead,
  DayPageSide,
  dayPagePanePadding,
  useDayPageFold,
  useDayPageSideRects,
  usePhoneDay,
} from "../../../shared/components/DayPage";
import { Text } from "../../../shared/components/Text";
import { getSideColumnTopOffset } from "../../../shared/components/screen-layout";
import { hapticSelection } from "../../../shared/lib/haptics";
import { markHasSeenOnboarding } from "../../auth/hooks/useHasSeenOnboarding";
import { useIsDarkMode, useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import {
  dayPageColorAt,
  dayPageHeight,
  dayPageMark,
  dayPageWash,
} from "../../../shared/theme/day-page";
import { mobileHomeGlass, mobileText, type MobileColors } from "../../../shared/theme/tokens";
import type { AmbientRect } from "../../dashboard/art/hero-ambient";
import { OnboardingCard, PREVIEW_FOOT_GAP } from "../components/OnboardingCard";
import { OnboardingPagination, paginationClearing } from "../components/OnboardingPagination";
import { CoverShiftsPreview } from "../components/previews/CoverShiftsPreview";
import { HomePhonePreview } from "../components/previews/HomePhonePreview";
import { TeamPreview } from "../components/previews/TeamPreview";
import { PreviewGroundContext, type PreviewGround } from "../components/previews/preview-ground";

const LOCKUP_SIZE = 30;
// Until they are measured: the logo's row, and a slide's title and two lines.
const HEADER_ROW_HEIGHT = 56;
const COPY_BOTTOM = 140;
const PREVIEW_GAP = 20;
const PREVIEW_INSET = 40;
// Past the foot of any screen from where the dots and the button start.
const FOOTER_REACH = 400;

// Three slides, then sign-in. Notifications are asked for after the first
// sign-in instead (`NotificationsStep`), where the app can name the
// organization and register the device at once.
const SLIDES: Array<{ visual: ReactNode; title: string; body: string }> = [
  {
    visual: <HomePhonePreview />,
    title: "Welcome to DubGrid",
    body: "Your schedule, shift requests and team updates in one place.",
  },
  {
    visual: <CoverShiftsPreview />,
    title: "Cover shifts on the go",
    body: "Pick up open shifts, swap with teammates or call off, right from your phone.",
  },
  {
    visual: <TeamPreview />,
    title: "Know who you work with",
    body: "See who's on with you, and whose shifts you could swap for.",
  },
];

// Opened out, the right half pads itself clear of the side column.
const OPEN_EDGES = ["top", "bottom"] as const;

const AnimatedScrollView = Animated.ScrollView;

export default function OnboardingScreen() {
  const mobileColors = useMobileColors();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const day = usePhoneDay();
  // Where the slides start and their copy ends: the previews sit under it, as
  // the light colors turn pale.
  const [slidesTop, setSlidesTop] = useState<number | null>(null);
  const [copyBottom, setCopyBottom] = useState(COPY_BOTTOM);
  const [footerTop, setFooterTop] = useState<number | null>(null);
  // Opened out on an iPhone Duo, the page splits as sign-in does (owner,
  // 2026-12-22): the words on the day's color on the left half, and the slide's
  // open Duo, the dots and the button straight on the page on the right.
  const fold = useDayPageFold();
  const isOpen = fold !== null;
  const side = useDayPageSideRects(fold, day.drawing);
  const sidePadding = 0;
  const trackCopy = useCallback(
    (bottom: number) => setCopyBottom((current) => Math.max(current, Math.round(bottom))),
    [],
  );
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

  const dots = (
    <OnboardingPagination
      activeIndex={activeIndex}
      count={SLIDES.length}
      pageWidth={pageWidth}
      scrollX={scrollX}
    />
  );
  const lastIndex = SLIDES.length - 1;
  const isLast = activeIndex >= lastIndex;

  // Both are measured from the top of the screen: a SafeAreaView pads itself.
  const slidesStart = slidesTop ?? insets.top + HEADER_ROW_HEIGHT;
  const previewsTop = slidesStart + copyBottom + PREVIEW_GAP;
  // A phone stops above the dots, fading into the page there.
  const isDark = useIsDarkMode();
  const { width, height } = useWindowDimensions();
  const foot = (footerTop ?? height) - PREVIEW_FOOT_GAP;
  // Opened out, the Duo has no fade to match.
  const ground = useMemo<PreviewGround | null>(() => {
    if (isOpen) return null;
    const page = dayPageHeight(previewsTop, height);
    const wash = dayPageWash(day.look, isDark, previewsTop, page);
    return (above) => dayPageColorAt(wash, Math.min(1, (foot - above) / page));
  }, [day.look, foot, height, isDark, isOpen, previewsTop]);
  const words = useMemo<AmbientRect[]>(
    () => [
      {
        x: sidePadding,
        y: insets.top,
        width: pageWidth,
        height: slidesStart + copyBottom - insets.top,
      },
      ...(footerTop === null
        ? []
        : [
            // The previews, whose names sit on the page itself, then the footer.
            {
              x: sidePadding + PREVIEW_INSET,
              y: previewsTop,
              width: pageWidth - PREVIEW_INSET * 2,
              height: footerTop - previewsTop,
            },
            {
              x: sidePadding,
              y: footerTop,
              width: pageWidth,
              height: FOOTER_REACH,
            },
          ]),
    ],
    [copyBottom, footerTop, insets.top, pageWidth, previewsTop, sidePadding, slidesStart],
  );

  const clear = useMemo<AmbientRect[]>(() => {
    if (footerTop === null) return [];
    const pane = dayPagePanePadding(insets);
    const [left, right] =
      fold === null
        ? [insets.left, width - insets.right]
        : [fold + pane.paddingLeft, width - pane.paddingRight];
    return [paginationClearing(SLIDES.length, (left + right) / 2, footerTop)];
  }, [fold, footerTop, insets, width]);

  const brandTop = getSideColumnTopOffset(insets, brandCentre ?? undefined);
  const lockup = (
    <DubGridLockup color="#FFFFFF" fontSize={LOCKUP_SIZE} tones={dayPageMark(day.look)} />
  );
  const header = (
    <View style={[styles.headerRow, { marginTop: brandTop }, isOpen && styles.headerRowOpen]}>
      {isOpen ? null : (
        <View
          onLayout={({ nativeEvent: { layout } }) =>
            setBrandCentre(getLockupOpticalCenter(layout.y + layout.height / 2, LOCKUP_SIZE))
          }
          style={styles.brand}
        >
          {lockup}
        </View>
      )}
      {/* Hidden rather than removed on the last slide, where the footer's
              own actions are the way on: unmounting it let the header row
              shrink and nudged the logo. */}
      <View
        accessibilityElementsHidden={isLast}
        importantForAccessibility={isLast ? "no-hide-descendants" : "auto"}
        pointerEvents={isLast ? "none" : "auto"}
        style={[styles.skipButton, isLast && styles.skipButtonHidden]}
      >
        {isOpen ? (
          // Opened out, Skip stands on the page's own ground beside the color.
          <DayPageForm look={day.look}>
            <Button label="Skip" onPress={handleFinish} tone="link" />
          </DayPageForm>
        ) : (
          <DayPageHead>
            <Button label="Skip" onPress={handleFinish} tone="link" />
          </DayPageHead>
        )}
      </View>
    </View>
  );

  return (
    <View style={styles.root}>
      {/* Outside the safe area on purpose: Yoga positions an absolute child from
          its parent's *padding* edge, so inside the SafeAreaView the colors
          would start below the notch. */}
      <DayPageBackdrop
        clear={clear}
        day={day}
        focus={isOpen ? side.focus : null}
        fold={fold}
        formFoot={previewsTop}
        formTop={previewsTop}
        text={isOpen ? side.text : words}
      />
      {fold !== null ? (
        <DayPageSide
          brand={<View style={styles.brand}>{lockup}</View>}
          drawing={day.drawing}
          fold={fold}
          rects={side}
          top={brandTop}
        >
          <Text accessibilityRole="header" style={styles.sideTitle}>
            {SLIDES[activeIndex]?.title}
          </Text>
          <Text style={styles.sideBody}>{SLIDES[activeIndex]?.body}</Text>
        </DayPageSide>
      ) : null}
      <SafeAreaView
        edges={isOpen ? OPEN_EDGES : undefined}
        style={[
          styles.safeArea,
          fold !== null && [{ marginLeft: fold }, dayPagePanePadding(insets)],
        ]}
      >
        {header}
        {/* The previews are the app as it is, in its own colors. */}
        <AppColors>
          <View
            style={styles.scroller}
            onLayout={(event) => {
              const { width, y } = event.nativeEvent.layout;
              setSlidesTop(y);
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
              <PreviewGroundContext.Provider value={ground}>
                {SLIDES.map((slide, index) => (
                  <OnboardingCard
                    key={slide.title}
                    visual={slide.visual}
                    title={slide.title}
                    body={slide.body}
                    width={pageWidth}
                    index={index}
                    scrollX={scrollX}
                    wide={isOpen}
                    showsCopy={!isOpen}
                    onCopyLayout={trackCopy}
                  />
                ))}
              </PreviewGroundContext.Provider>
            </AnimatedScrollView>
          </View>
        </AppColors>
        <View
          style={styles.footer}
          onLayout={({ nativeEvent: { layout } }) => setFooterTop(layout.y)}
        >
          <DayPageForm look={day.look}>
            {dots}
            <Button
              label={isLast ? "Sign in" : "Continue"}
              onPress={isLast ? handleFinish : handleAdvance}
            />
          </DayPageForm>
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
    headerRowOpen: {
      justifyContent: "flex-end",
      paddingHorizontal: 0,
    },
    sideTitle: {
      ...mobileText.display,
      color: mobileHomeGlass.text,
    },
    sideBody: {
      ...mobileText.body,
      color: "rgba(255, 255, 255, 0.98)",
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
    // No wider than a phone's on an iPhone Duo held tall.
    footer: {
      width: "100%",
      maxWidth: 440,
      alignSelf: "center",
      paddingHorizontal: 24,
      paddingBottom: 16,
      gap: 24,
      alignItems: "stretch",
    },
  });
