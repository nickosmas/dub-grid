import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { StyleSheet, View, useWindowDimensions } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useAnimatedScrollHandler, useSharedValue } from "react-native-reanimated";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { SvgXml } from "react-native-svg";
import { AppText } from "../../../shared/components/AppText";
import { getActionItems } from "../../../shared/components/action-button-layout";
import { DubGridLockup, getLockupOpticalCenter } from "../../../shared/components/BrandMark";
import {
  DayPageBackdrop,
  DayPageForm,
  DayPageHead,
  usePhoneDay,
} from "../../../shared/components/DayPage";
import { FitLines } from "../../../shared/components/FitLines";
import { InlineError } from "../../../shared/components/InlineError";
import { Pressable } from "../../../shared/components/Pressable";
import {
  getScreenBottomPadding,
  getSideColumnTopOffset,
} from "../../../shared/components/screen-layout";
import { useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import { dayPageMark } from "../../../shared/theme/day-page";
import {
  MAX_FONT_SCALE,
  mobileHomeGlass,
  mobileRadii,
  mobileSpace,
  mobileText,
} from "../../../shared/theme/tokens";
import { KEYBOARD_DISMISS_MODE } from "../../../shared/components/keyboard-dismiss";
import type { AmbientRect } from "../../dashboard/art/hero-ambient";

const LOCKUP_SIZE = 30;
// The logo's room at that size, which what falls turns faint behind.
const BRAND_WIDTH = 170;

// The day's drawing beside the title, and the header's height with or without it.
const DRAWING_WIDTH = 138;
const DRAWING_HEIGHT = 156;
const DRAWING_MAX_FONT_SCALE = 1.2;
const HEADER_HEIGHT = DRAWING_HEIGHT;
const STAGE_GAP = mobileSpace["2xl"];
// Where the column starts under the safe area, until it is measured.
const COLUMN_TOP = 56;

/**
 * Keeps the form readable on tablets without stretching the fields. The brand
 * header shares it so the two share a left edge.
 */
const MAX_COLUMN_WIDTH = 380;

/**
 * Breathing room left between the focused field and the top of the keyboard, so
 * a field that has just been scrolled into view isn't flush against it.
 */
const KEYBOARD_BOTTOM_OFFSET = mobileSpace["2xl"];

/**
 * The frame every public auth screen sits in: Home's own colors down the whole
 * page, the logo, the day's drawing, a keyboard-aware scroll, and a centred
 * max-width column.
 *
 * Shared so sign-in, forgot-password and reset-password read as one flow rather
 * than three screens that happen to be adjacent. The keyboard accessory is
 * owned by the caller, because each screen wires its own fields to it.
 */
export function AuthShell({
  children,
  footer,
  onBrandLongPress,
}: {
  children: ReactNode;
  /** Rendered outside the scroll view, e.g. the shared keyboard Done bar. */
  footer?: ReactNode;
  /** Dev-only escape hatch used by sign-in to reset first-run state. */
  onBrandLongPress?: () => void;
}) {
  const mobileColors = useMobileColors();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const day = usePhoneDay();
  // Where the logo centres in its row, so it can line up with the camera.
  const [brandCentre, setBrandCentre] = useState<number | null>(null);
  const [column, setColumn] = useState({ top: COLUMN_TOP, height: 0 });
  const [headerHeight, setHeaderHeight] = useState<number>(HEADER_HEIGHT);
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((event) => {
    scrollY.value = event.contentOffset.y;
  });

  const headerTop = insets.top + column.top;
  const formTop = headerTop + headerHeight + STAGE_GAP;
  const columnWidth = Math.min(MAX_COLUMN_WIDTH, width - mobileSpace["2xl"] * 2);
  const columnLeft = (width - columnWidth) / 2;
  const drawing = day.drawing;
  const words = useMemo<AmbientRect[]>(() => {
    const copy = columnWidth - (drawing ? DRAWING_WIDTH : 0);
    return [
      { x: columnLeft, y: insets.top, width: BRAND_WIDTH, height: column.top },
      { x: columnLeft, y: headerTop, width: copy, height: headerHeight },
      { x: 0, y: headerTop + headerHeight, width, height: STAGE_GAP + 60 },
    ];
  }, [column.top, columnLeft, columnWidth, drawing, headerHeight, headerTop, insets.top, width]);
  const focus = useMemo<AmbientRect | null>(
    () =>
      drawing
        ? {
            x: columnLeft + columnWidth - DRAWING_WIDTH,
            y: headerTop + headerHeight - DRAWING_HEIGHT,
            width: DRAWING_WIDTH,
            height: DRAWING_HEIGHT,
          }
        : null,
    [columnLeft, columnWidth, drawing, headerHeight, headerTop],
  );
  const page = useMemo(
    () => ({
      drawing,
      onHeaderLayout: (next: number) => setHeaderHeight(Math.max(next, HEADER_HEIGHT)),
    }),
    [drawing],
  );

  return (
    <View style={[styles.root, { backgroundColor: mobileColors.background }]}>
      {/* Outside the safe area on purpose: Yoga positions an absolute child from
          its parent's *padding* edge, so inside the `SafeAreaView` the colors
          would start below the notch. */}
      <DayPageBackdrop
        day={day}
        focus={focus}
        formFoot={headerTop + column.height}
        formTop={formTop}
        scrollY={scrollY}
        text={words}
      />
      <SafeAreaView style={styles.safeArea}>
        {/* One scroll view that knows about the keyboard, in place of a
            `KeyboardAvoidingView` wrapping a plain one. The old pairing stacked
            three bottom insets on iOS — the safe area, the full keyboard height
            the KAV measures from the screen bottom, and the padding below —
            and did nothing at all on Android, where `behavior` was undefined.
            Keyboard geometry now comes from the app-wide `<KeyboardProvider>`. */}
        <KeyboardAwareScrollView
          bottomOffset={KEYBOARD_BOTTOM_OFFSET}
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: getScreenBottomPadding("stack", insets.bottom) },
          ]}
          keyboardDismissMode={KEYBOARD_DISMISS_MODE}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          style={styles.keyboardArea}
          onScroll={onScroll}
        >
          {/* Constrained to the same column as the fields below, so the logo's
              left edge lines up with the copy on wide screens. It scrolls with
              them, staying on the color its white is read against. */}
          <View
            style={[
              styles.brandRow,
              { marginTop: getSideColumnTopOffset(insets, brandCentre ?? undefined) },
            ]}
          >
            <Pressable
              onLayout={({ nativeEvent: { layout } }) =>
                setBrandCentre(getLockupOpticalCenter(layout.y + layout.height / 2, LOCKUP_SIZE))
              }
              style={styles.brandHeader}
              onLongPress={onBrandLongPress}
            >
              <DubGridLockup color="#FFFFFF" fontSize={LOCKUP_SIZE} tones={dayPageMark(day.look)} />
            </Pressable>
          </View>
          <View
            style={styles.column}
            onLayout={({ nativeEvent: { layout } }) =>
              setColumn((current) =>
                current.top === layout.y && current.height === layout.height
                  ? current
                  : { top: layout.y, height: layout.height },
              )
            }
          >
            <AuthPageContext.Provider value={page}>
              <DayPageForm look={day.look}>{children}</DayPageForm>
            </AuthPageContext.Provider>
          </View>
        </KeyboardAwareScrollView>
        {footer}
      </SafeAreaView>
    </View>
  );
}

/** Set by the shell for the header, which holds the day's drawing and says where the form starts. */
const AuthPageContext = createContext<{
  drawing: string | null;
  onHeaderLayout: (height: number) => void;
}>({ drawing: null, onHeaderLayout: () => {} });

/**
 * Title and supporting line above a stage's fields, white on the day's color,
 * beside the day's drawing on a holiday. The drawing gives way to the words at
 * large text sizes. The same height with or without one, so nothing moves
 * between stages or days.
 */
export function AuthHeader({ title, subtitle }: { title: string; subtitle?: ReactNode }) {
  const { drawing, onHeaderLayout } = useContext(AuthPageContext);
  const { fontScale } = useWindowDimensions();
  const drawn = drawing !== null && fontScale <= DRAWING_MAX_FONT_SCALE;
  return (
    <DayPageHead>
      <View
        style={styles.header}
        onLayout={({ nativeEvent: { layout } }) => onHeaderLayout(layout.height)}
      >
        <View style={styles.headerCopy}>
          {/* Two lines at most: a long organization name shrinks to fit. */}
          {title ? (
            <FitLines
              accessibilityRole="header"
              maxFontSizeMultiplier={MAX_FONT_SCALE}
              maxLines={2}
              style={styles.title}
            >
              {title}
            </FitLines>
          ) : null}
          {/* Holds its line while an organization's name is still on its way. */}
          <AppText accessibilityLiveRegion="polite" style={styles.subtitle} tone="muted">
            {subtitle}
          </AppText>
        </View>
        {drawn ? (
          <View
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            pointerEvents="none"
            style={styles.drawing}
          >
            <SvgXml height="100%" width="100%" xml={drawing} />
          </View>
        ) : null}
      </View>
    </DayPageHead>
  );
}

/**
 * A message or a list of rules under the fields, on the fields' own fill: over
 * the day's color its words would be lost on some days.
 */
export function AuthNote({ children }: { children: ReactNode }) {
  const mobileColors = useMobileColors();
  return (
    <View
      style={[
        styles.note,
        {
          backgroundColor: mobileColors.inputBackgroundOnHalo,
          borderColor: mobileColors.inputEdgeOnHalo,
        },
      ]}
    >
      {children}
    </View>
  );
}

/** What a slow step is doing, under its button. */
export function AuthProgress({ children }: { children: ReactNode }) {
  return (
    <AppText accessibilityLiveRegion="polite" align="center" tone="secondary">
      {children}
    </AppText>
  );
}

/** Inline validation message under a field or a whole stage. */
export function AuthError({ message }: { message: string }) {
  return (
    <AuthNote>
      <InlineError message={message} />
    </AuthNote>
  );
}

/** One stage of a flow: header, then fields, then actions. */
export function AuthStage({ children }: { children: ReactNode }) {
  return <View style={styles.stage}>{children}</View>;
}

export function AuthFields({ children }: { children: ReactNode }) {
  return <View style={styles.fields}>{children}</View>;
}

export function AuthActions({
  children,
  primaryAction,
}: {
  children?: ReactNode;
  primaryAction?: ReactNode;
}) {
  const primaryItems = getActionItems(primaryAction, "primary");
  const secondaryItems = getActionItems(children, "secondary");

  return (
    <View style={styles.actionGroup}>
      {primaryItems.map(({ key, node }) => (
        <View key={key}>{node}</View>
      ))}
      {secondaryItems.length > 0 ? (
        <View style={styles.secondaryActions}>
          {secondaryItems.map(({ key, node }) => (
            <View key={key} style={styles.secondaryAction}>
              {node}
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
  },
  brandRow: {
    alignSelf: "stretch",
    alignItems: "center",
    paddingTop: mobileSpace.sm,
    paddingBottom: mobileSpace.md,
  },
  brandHeader: {
    width: "100%",
    maxWidth: MAX_COLUMN_WIDTH,
    flexDirection: "row",
    alignItems: "center",
  },
  keyboardArea: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    // Deliberately top-aligned, not centred: a vertically centred form jumps
    // as the keyboard opens and as stages change height.
    justifyContent: "flex-start",
    alignItems: "center",
    paddingHorizontal: mobileSpace["2xl"],
  },
  column: {
    width: "100%",
    maxWidth: MAX_COLUMN_WIDTH,
  },
  stage: {
    gap: STAGE_GAP,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: mobileSpace.sm,
    minHeight: HEADER_HEIGHT,
  },
  headerCopy: {
    flex: 1,
    gap: mobileSpace.sm,
  },
  title: {
    ...mobileHomeGlass.type.greeting,
    color: mobileHomeGlass.text,
  },
  subtitle: {
    minHeight: mobileText.body.lineHeight,
  },
  drawing: {
    alignSelf: "flex-end",
    width: DRAWING_WIDTH,
    height: DRAWING_HEIGHT,
  },
  note: {
    paddingHorizontal: mobileSpace.lg,
    paddingVertical: mobileSpace.md,
    borderRadius: mobileRadii.control,
    borderWidth: 1,
  },
  fields: {
    gap: mobileSpace.md,
  },
  actionGroup: {
    alignSelf: "stretch",
    gap: mobileSpace.sm,
  },
  // Text links share a centred line under the primary action, and take a
  // line each when they don't fit one.
  secondaryActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    columnGap: mobileSpace.sm,
  },
  secondaryAction: {
    maxWidth: "100%",
  },
});
