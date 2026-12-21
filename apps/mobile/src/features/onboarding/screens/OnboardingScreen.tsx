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
  DayPageCard,
  DayPageForm,
  DayPageHead,
  DayPageSide,
  useDayPageFold,
  useDayPageSideRects,
  usePhoneDay,
} from "../../../shared/components/DayPage";
import { getSideColumnTopOffset } from "../../../shared/components/screen-layout";
import { hapticSelection } from "../../../shared/lib/haptics";
import { markHasSeenOnboarding } from "../../auth/hooks/useHasSeenOnboarding";
import { useIsDarkMode, useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import {
  DAY_PAGE_FORM_GUTTER,
  dayPageColorAt,
  dayPageMark,
  dayPageWash,
} from "../../../shared/theme/day-page";
import { mobileSpace, type MobileColors } from "../../../shared/theme/tokens";
import type { AmbientRect } from "../../dashboard/art/hero-ambient";
import { OnboardingCard, OnboardingSideCopy } from "../components/OnboardingCard";
import { OnboardingPagination } from "../components/OnboardingPagination";
import { CoverShiftsPreview } from "../components/previews/CoverShiftsPreview";
import { HomePhonePreview } from "../components/previews/HomePhonePreview";
import { TeamPreview } from "../components/previews/TeamPreview";
import { PreviewGroundContext, PreviewWidthContext } from "../components/previews/preview-ground";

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

// The pane past the fold touches every edge but the left one.
const SPLIT_EDGES = ["top", "right", "bottom"] as const;

const AnimatedScrollView = Animated.ScrollView;

export default function OnboardingScreen() {
  const mobileColors = useMobileColors();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const day = usePhoneDay();
  // Where the slides start and their copy ends: the previews sit under it, as
  // the light colors turn pale.
  const [slidesTop, setSlidesTop] = useState(HEADER_ROW_HEIGHT);
  const [copyBottom, setCopyBottom] = useState(COPY_BOTTOM);
  const [footerTop, setFooterTop] = useState<number | null>(null);
  // Opened out on an iPhone Duo: the words and the day's drawing on the left
  // half, the previews and their button on the right.
  const fold = useDayPageFold();
  const isSplit = fold !== null;
  const side = useDayPageSideRects(fold, day.drawing);
  const [sideCopyHeight, setSideCopyHeight] = useState(0);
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

  const lastIndex = SLIDES.length - 1;
  const isLast = activeIndex >= lastIndex;

  const previewsTop = insets.top + slidesTop + copyBottom + PREVIEW_GAP;
  // The phone on the first slide stops at the dots, fading into the page there.
  const isDark = useIsDarkMode();
  const { width, height } = useWindowDimensions();
  const down = (insets.top + (footerTop ?? height)) / height;
  // Opened out, the previews sit on a card and have no fade to match.
  const ground = isSplit
    ? null
    : dayPageColorAt(dayPageWash(day.look, isDark, previewsTop, height), down);
  const words = useMemo<AmbientRect[]>(
    () => [
      { x: 0, y: insets.top, width: pageWidth, height: slidesTop + copyBottom },
      ...(footerTop === null
        ? []
        : [
            // The previews, whose names sit on the page itself, then the footer.
            {
              x: PREVIEW_INSET,
              y: previewsTop,
              width: pageWidth - PREVIEW_INSET * 2,
              height: insets.top + footerTop - previewsTop,
            },
            { x: 0, y: insets.top + footerTop, width: pageWidth, height: FOOTER_REACH },
          ]),
    ],
    [copyBottom, footerTop, insets.top, pageWidth, previewsTop, slidesTop],
  );

  const brandTop = getSideColumnTopOffset(insets, brandCentre ?? undefined);
  const header = (
    <View style={[styles.headerRow, isSplit ? styles.headerRowSplit : { marginTop: brandTop }]}>
      <View
        onLayout={({ nativeEvent: { layout } }) =>
          setBrandCentre(getLockupOpticalCenter(layout.y + layout.height / 2, LOCKUP_SIZE))
        }
        style={styles.brand}
      >
        <DubGridLockup color="#FFFFFF" fontSize={LOCKUP_SIZE} tones={dayPageMark(day.look)} />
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
        <DayPageHead>
          <Button label="Skip" onPress={handleFinish} tone="link" />
        </DayPageHead>
      </View>
    </View>
  );

  // The slides and their button: on a card beside the color when opened out.
  const pane = (
    <>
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
              <PreviewWidthContext.Provider value={isSplit ? pageWidth : null}>
                {SLIDES.map((slide, index) => (
                  <OnboardingCard
                    key={slide.title}
                    visual={slide.visual}
                    title={slide.title}
                    body={slide.body}
                    width={pageWidth}
                    index={index}
                    scrollX={scrollX}
                    onCopyLayout={isSplit ? undefined : trackCopy}
                  />
                ))}
              </PreviewWidthContext.Provider>
            </PreviewGroundContext.Provider>
          </AnimatedScrollView>
        </View>
      </AppColors>
      <View
        style={[styles.footer, isSplit && styles.footerOnCard]}
        onLayout={({ nativeEvent: { layout } }) => setFooterTop(layout.y)}
      >
        <DayPageForm look={day.look}>
          <OnboardingPagination count={SLIDES.length} pageWidth={pageWidth} scrollX={scrollX} />
          <Button
            label={isLast ? "Sign in" : "Continue"}
            onPress={isLast ? handleFinish : handleAdvance}
          />
        </DayPageForm>
      </View>
    </>
  );

  return (
    <View style={styles.root}>
      {/* Outside the safe area on purpose: Yoga positions an absolute child from
          its parent's *padding* edge, so inside the SafeAreaView the colors
          would start below the notch. */}
      <DayPageBackdrop
        day={day}
        focus={side.focus}
        fold={fold}
        formFoot={isSplit ? height : previewsTop}
        formTop={previewsTop}
        text={isSplit ? side.text : words}
      />
      {isSplit ? (
        <DayPageSide brand={header} drawing={day.drawing} fold={fold} rects={side} top={brandTop}>
          <View style={{ height: sideCopyHeight }}>
            {SLIDES.map((slide, index) => (
              <OnboardingSideCopy
                key={slide.title}
                body={slide.body}
                index={index}
                isActive={index === activeIndex}
                scrollX={scrollX}
                title={slide.title}
                width={pageWidth}
                onHeight={(next) => setSideCopyHeight((current) => Math.max(current, next))}
              />
            ))}
          </View>
        </DayPageSide>
      ) : null}
      <SafeAreaView
        edges={isSplit ? SPLIT_EDGES : undefined}
        style={[styles.safeArea, isSplit && { marginLeft: fold }]}
      >
        {isSplit ? null : header}

        {isSplit ? (
          // Opened out, the slides and their button sit on a card beside the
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
    </View>
  );
}

const createStyles = (mobileColors: MobileColors) =>
  StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: mobileColors.background,
    },
    // The left half has its own gutters.
    headerRowSplit: {
      paddingHorizontal: 0,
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
    paneCard: {
      flex: 1,
      marginLeft: DAY_PAGE_FORM_GUTTER,
      marginRight: mobileSpace["2xl"],
      marginBottom: mobileSpace["3xl"],
    },
    footerOnCard: {
      paddingHorizontal: 0,
      paddingBottom: 0,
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
