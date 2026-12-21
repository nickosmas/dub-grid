import { useMemo, useState, type ReactNode } from "react";
import { ActivityIndicator, StyleSheet, View, useWindowDimensions } from "react-native";
import type { MobileScheduleEntry } from "@dubgrid/contracts";
import type { HolidayArt, HolidayLook } from "@dubgrid/domain";
import { getScheduleMonthStartDate } from "@dubgrid/schedule-core";
import { SafeAreaInsetsContext, useSafeAreaInsets } from "react-native-safe-area-context";
import { DropdownPicker } from "../../../shared/components/DropdownPicker";
import { SegmentedControl } from "../../../shared/components/SegmentedControl";
import { Text } from "../../../shared/components/Text";
import { getScreenGutter } from "../../../shared/components/screen-layout";
import { TransparentPaneContext } from "../../../shared/layout/TransparentPaneContext";
import { WashInkProvider } from "../../../shared/layout/WashInk";
import { useSplitLayout } from "../../../shared/layout/SplitView";
import { HeaderAbovePanesContext } from "../../../shared/layout/DetailPaneContext";
import { useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import { hapticSelection } from "../../../shared/lib/haptics";
import { useHeroAmbient } from "../../dashboard/components/HeroAmbient";
import {
  mobileHomeGlass,
  mobileSpace,
  mobileText,
  type MobileColors,
} from "../../../shared/theme/tokens";

export type HomeSpan = "week" | "month";

// Open, the Duo puts its status bar in the side column and leaves no top
// inset, so the title would sit in the screen's rounded corner.
const CORNER_CLEARANCE = mobileSpace["2xl"];

// The day pane's cards stand this far in from its gutter (`HomeDayPane`).
const DETAIL_CARD_INSET = mobileSpace.md;

// The span menu's label at its widest choice ("Month" and its chevrons).
const SPAN_LABEL_MIN_WIDTH = 72;

// Week's header: the date line, its gap and the one-line greeting.
const GREETING_HEIGHT =
  mobileHomeGlass.type.date.lineHeight + (mobileHomeGlass.type.greeting.lineHeight ?? 36);

const SPAN_OPTIONS = [
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
] as const satisfies ReadonlyArray<{ value: HomeSpan; label: string }>;

// Kept for the session, as Home's My schedule | Team is.
let lastHomeSpan: HomeSpan = "week";

/** Home's Week | Month on an open iPhone Duo, remembered while the app runs. */
export function useHomeSpan(): [HomeSpan, (next: HomeSpan) => void] {
  const [span, setSpan] = useState<HomeSpan>(lastHomeSpan);
  return [
    span,
    (next) => {
      lastHomeSpan = next;
      setSpan(next);
    },
  ];
}

/** The month Home's Month shows, the scroll the arrows ask for, and its entries for the hours. */
export function useHomeMonth(startDate: string) {
  const [visibleMonth, setVisibleMonth] = useState(() => getScheduleMonthStartDate(startDate));
  const [request, setRequest] = useState<{ month: string; nonce: number } | null>(null);
  const [entries, setEntries] = useState<MobileScheduleEntry[]>([]);
  const goToMonth = (month: string) => {
    setVisibleMonth(month);
    setRequest({ month, nonce: Date.now() });
  };
  // A month the person stepped to ticks; one the screen moved to on its own doesn't.
  const stepToMonth = (month: string) => {
    hapticSelection();
    goToMonth(month);
  };
  return { visibleMonth, setVisibleMonth, request, entries, setEntries, goToMonth, stepToMonth };
}

/** Week | Month as a menu button; `onTint` on Home's brand-blue top. */
export function HomeSpanMenu({
  span,
  onTint = false,
}: {
  span: { value: HomeSpan; onChange: (next: HomeSpan) => void };
  onTint?: boolean;
}) {
  return (
    <DropdownPicker
      accessibilityLabel="View"
      onTint={onTint}
      options={SPAN_OPTIONS}
      // Fits "Month" as well as "Week", so the menu keeps one size.
      labelMinWidth={SPAN_LABEL_MIN_WIDTH}
      size="large"
      value={span.value}
      onChange={span.onChange}
    />
  );
}

/** The first of the month `months` from `monthStart`. */
export function addMonthsToIso(monthStart: string, months: number): string {
  const [year, month] = monthStart.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1 + months, 1)).toISOString().slice(0, 10);
}

/**
 * Home on an open iPhone Duo: one header across the whole width, the week or
 * month named on the left with its dates and hours under it, My schedule |
 * Team and Week | Month on the right, and the view under it. The arrows and
 * Today stand in the side column. With `greeting` instead of a title, the
 * header is Home's blue top (owner, 2026-12-01): today and the greeting on
 * the left, the switches drawn for the blue, over the wash `background`.
 * My schedule | Team is DubGrid's own control on both headers, so it looks
 * the same in Week, Team and Month.
 */
export function DuoHomeLayout({
  background,
  look = null,
  holiday = null,
  title,
  greeting,
  titleYear,
  meta,
  loading = false,
  tall,
  dayPane = false,
  view,
  span,
  children,
}: {
  background?: ReactNode;
  /** The holiday look `background` wears, which moves where its ink turns. */
  look?: HolidayLook | null;
  /** The day whose pieces fall across the header, over `background`. */
  holiday?: { art: HolidayArt | null; night: boolean } | null;
  title?: string;
  /** Home's blue top: the date and greeting in the title's place. */
  greeting?: ReactNode;
  /** Month's year after its name, lighter, as in Calendar. */
  titleYear?: string;
  meta: string | null;
  loading?: boolean;
  /** Held tall: the switches narrow. */
  tall: boolean;
  /**
   * My schedule: the switches span Week's day pane cards, and keep that place
   * in Month so switching spans changes only their colors.
   */
  dayPane?: boolean;
  /** My schedule | Team, for someone who has both. */
  view?: {
    value: "mine" | "team";
    options: ReadonlyArray<{ value: "mine" | "team"; label: string }>;
    onChange: (next: "mine" | "team") => void;
  };
  /** Week | Month, for My schedule. */
  span?: { value: HomeSpan; onChange: (next: HomeSpan) => void };
  children: ReactNode;
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const insets = useSafeAreaInsets();
  const gutter = getScreenGutter();
  const bodyInsets = useMemo(() => ({ ...insets, top: 0 }), [insets]);
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  // Over the day pane the switches span exactly its cards' width, edge to
  // edge, so the header and the cards under it line up (owner, 2026-12-01):
  // partly folded, that is the half past the fold.
  const split = useSplitLayout();
  const switchesWidth =
    split && dayPane
      ? windowWidth - split.listWidth - insets.right - 2 * gutter - 2 * DETAIL_CARD_INSET
      : null;

  const ambient = useHeroAmbient(
    background == null ? null : (holiday?.art ?? null),
    holiday?.night ?? false,
  );

  return (
    // The wash runs the window's height, so text on it follows where it sits.
    <WashInkProvider height={background == null ? 0 : windowHeight} look={look}>
      <View style={[styles.page, background == null && styles.plainPage]}>
        {background ? (
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            {background}
          </View>
        ) : null}
        <View
          ref={ambient.rootRef}
          style={[
            styles.header,
            {
              paddingTop: Math.max(insets.top + mobileSpace.sm, CORNER_CLEARANCE),
              paddingLeft: insets.left + gutter,
              paddingRight: insets.right + gutter,
            },
          ]}
          onLayout={ambient.onRootLayout}
        >
          {ambient.layer}
          {greeting ? (
            <View style={styles.heading} onLayout={ambient.track.greeting}>
              {greeting}
            </View>
          ) : (
            <View style={styles.heading}>
              <Text accessibilityRole="header" fit="fixed" numberOfLines={1} style={styles.title}>
                {title}
                {titleYear ? (
                  <Text fit="fixed" style={styles.titleYear}>
                    {` ${titleYear}`}
                  </Text>
                ) : null}
              </Text>
              <View style={styles.metaRow}>
                {meta ? (
                  <Text fit="fixed" numberOfLines={1} style={styles.meta}>
                    {meta}
                  </Text>
                ) : null}
                {loading ? (
                  <ActivityIndicator
                    accessibilityLabel="Loading"
                    color={mobileColors.textSecondary}
                    size="small"
                  />
                ) : null}
              </View>
            </View>
          )}
          <View
            style={[
              styles.switches,
              dayPane && styles.switchesOverCards,
              switchesWidth != null && { width: switchesWidth },
            ]}
            onLayout={ambient.track.switch}
          >
            {view ? (
              // Gives way to the room over the pane; its labels keep their size.
              <View
                style={[
                  styles.viewSwitch,
                  switchesWidth != null ? styles.viewSwitchFill : { width: tall ? 220 : 280 },
                ]}
              >
                <SegmentedControl
                  accessibilityLabel="Home view"
                  fixedLabels
                  options={view.options}
                  stretch
                  // Month's plain header keeps the switch quiet: no brand blue.
                  track={greeting ? "tint" : "plain"}
                  value={view.value}
                  onChange={view.onChange}
                />
              </View>
            ) : null}
            {span ? <HomeSpanMenu onTint={greeting != null} span={span} /> : null}
          </View>
        </View>
        <SafeAreaInsetsContext.Provider value={bodyInsets}>
          <TransparentPaneContext.Provider value={background != null}>
            <HeaderAbovePanesContext.Provider value={true}>
              <View style={styles.body}>{children}</View>
            </HeaderAbovePanesContext.Provider>
          </TransparentPaneContext.Provider>
        </SafeAreaInsetsContext.Provider>
      </View>
    </WashInkProvider>
  );
}

const createStyles = (mobileColors: MobileColors) =>
  StyleSheet.create({
    page: {
      flex: 1,
      backgroundColor: mobileColors.background,
    },
    // Month sits on a plain page, as Calendar's does.
    plainPage: {
      backgroundColor: mobileColors.surface,
    },
    header: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: mobileSpace.md,
      paddingBottom: mobileSpace.md,
    },
    heading: {
      flex: 1,
      minWidth: 0,
    },
    title: {
      ...mobileText.display,
      color: mobileColors.textPrimary,
    },
    // The theme's lightest ink, as Calendar's year is.
    titleYear: {
      color: mobileColors.placeholderText,
    },
    metaRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: mobileSpace.sm,
    },
    meta: {
      ...mobileText.body,
      color: mobileColors.textSecondary,
    },
    viewSwitch: {
      flexShrink: 1,
      minWidth: 0,
    },
    // Takes the row's width beside the Week | Month menu.
    viewSwitchFill: {
      flexGrow: 1,
    },
    // The day pane's cards stand in from the gutter; so does the row's end.
    switchesOverCards: {
      marginRight: DETAIL_CARD_INSET,
    },
    // As tall as Week's date and greeting and centred in that height, so the
    // switches sit in the same place under Month's shorter title.
    switches: {
      flexDirection: "row",
      alignItems: "center",
      alignSelf: "flex-start",
      minHeight: GREETING_HEIGHT,
      gap: mobileSpace.sm,
    },
    body: {
      flex: 1,
      minHeight: 0,
    },
  });
