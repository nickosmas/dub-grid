import { useTransparentPane } from "../layout/TransparentPaneContext";
import { useWashInkTick } from "../layout/WashInk";
import {
  useDetailBarClearance,
  useInDetailPane,
  usePaneTopInset,
  useHeaderAbovePanes,
} from "../layout/DetailPaneContext";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type MutableRefObject,
  type PropsWithChildren,
  type ReactNode,
  type RefObject,
} from "react";
import {
  FlatList,
  Keyboard,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Platform,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { Text } from "./Text";
import {
  KeyboardAwareScrollView,
  type KeyboardAwareScrollViewRef,
} from "react-native-keyboard-controller";
import { Pressable } from "./Pressable";
import { SectionHeading } from "./SectionHeading";
import { SafeAreaListener, useSafeAreaInsets } from "react-native-safe-area-context";
import { useNativeTabBarPresence } from "../navigation/NativeTabBarPresence";
import { useWindowInsets } from "../navigation/useHasSideColumn";
import { useIsDarkMode, useMobileColors } from "../providers/ThemeModeProvider";
import {
  MAX_FONT_SCALE,
  mobileElevation,
  mobileRadii,
  mobileSpace,
  mobileSpacing,
  mobileText,
  type MobileColors,
} from "../theme/tokens";

/**
 * Room left between the cursor of a focused field and the top of the keyboard:
 * enough for the field's own foot and a line of error under it.
 */
const KEYBOARD_BOTTOM_OFFSET = 56;

/** Card header icon frame. Also the min height of the title and accessory
 * columns beside it, so a one-line title centres against the icon. */
export const CARD_ICON_FRAME_SIZE = 32;

/**
 * The card surface itself — fill, radius, padding, edge and shadow.
 *
 * Lives outside `createStyles` because the skeleton that stands in for a card
 * has to be the *same* surface, not a copy of its numbers. A copy drifts the
 * first time a padding changes and the placeholder silently stops matching
 * what replaces it.
 */
export function getCardSurfaceStyle(mobileColors: MobileColors, isDark: boolean): ViewStyle {
  return {
    backgroundColor: mobileColors.surface,
    borderRadius: mobileRadii.card,
    // 16, not the 20 the page gutter uses: text inside a card already sits a
    // gutter in from the screen edge, and 40pt of combined inset on the iOS
    // gutter pushed every row's text past where a grouped list would start.
    padding: mobileSpace.lg,
    gap: mobileSpace.md,
    // Light mode carries depth with the shadow alone; a border on top of it
    // reads as an outline sticker. Dark mode keeps the hairline, because a
    // shadow against a near-black page is invisible and the edge is the only
    // thing separating the card from the page.
    borderWidth: isDark ? 1 : 0,
    borderColor: mobileColors.borderSubtle,
    ...mobileElevation("card", isDark),
  };
}

/** Still used by callers with their own icon-bearing tiles (e.g. the dashboard hero card's metric tiles). */
export type CardIconTone = "brand" | "warning" | "danger" | "success";
import {
  DEFAULT_SCREEN_BOTTOM_PADDING_MODE,
  getFooterBottomPadding,
  getScreenBottomPadding,
  getScreenGutter,
  getScreenSidePadding,
  getSideColumnTopOffset,
  PANE_TITLE_ROW_CENTRE,
  type ScreenBottomPaddingMode,
  hasSideColumn,
} from "./screen-layout";
import { KEYBOARD_DISMISS_MODE } from "./keyboard-dismiss";
import { ScreenVisibleBottomContext } from "./ScreenVisibleBottom";
import { FOLD_FADE_MS } from "../layout/fold-timing";
import { hapticWhereControlIsSilent } from "../lib/haptics";

/** How long a native header takes to lay out its large title after mount. */
/** Less than any open large title, more than one frame of any scroll. */
const REST_JUMP_MIN = 40;
const HEADER_SETTLE_MS = 300;

export type ScreenScrollHandle = ScrollView;
export type { ScreenBottomPaddingMode } from "./screen-layout";
type ScreenScrollViewProps = ComponentProps<typeof ScrollView>;

/**
 * A virtualized body. With `list` set, the screen renders a `FlatList` in
 * place of its scroll view: `children` become the list header (search,
 * filters, counts), each `data` item mounts only while it is near the
 * viewport, and `footer`-style trailing content goes in `listFooter`. Sticky
 * header, pull-to-refresh, bottom padding and the scroll handle all behave as
 * they do for the plain scroll view. There is no keyboard tracking in this
 * mode; a list screen's only field is its search bar at the top.
 */
export interface ScreenList<T> {
  data: ReadonlyArray<T>;
  renderItem: (item: T, index: number) => ReactNode;
  keyExtractor: (item: T, index: number) => string;
  /** Rendered after the last item (a Load more button, say). */
  listFooter?: ReactNode;
  /** Rendered between items; the list itself adds no divider. */
  itemSeparator?: ReactNode;
  onEndReached?: () => void;
  onEndReachedThreshold?: number;
  /**
   * Space between the header and the first row. Defaults to the page's
   * section gap; a screen whose header ends in a row of its own (a count and
   * an action) reads better with the compact `mobileSpace.md`.
   */
  headerGap?: number;
}

export function Screen<T = never>({
  stickyHeader,
  stickyHeaderShellStyle,
  stickyHeaderTopPadding,
  stickyHeaderBackground,
  pageBackground,
  renderOverlay,
  footer,
  scrollViewRef,
  children,
  refreshing = false,
  onRefresh,
  refreshTint: refreshTintOverride,
  onScroll,
  onScrollBeginDrag,
  scrollEventThrottle,
  adjustsForKeyboard = true,
  bottomPaddingMode = DEFAULT_SCREEN_BOTTOM_PADDING_MODE,
  opensOnCard = false,
  scrollEnabled = true,
  list,
}: PropsWithChildren<{
  list?: ScreenList<T>;
  // No `title`/`subtitle` here on purpose. A page's title is the native header's
  // (`createTopLevelStackOptions` / `createDetailStackOptions` on its route), or
  // it belongs to a `stickyHeader` the screen builds itself. These props used to
  // exist and were silently discarded, so a screen could pass `title="People"`,
  // render nothing, and give no hint about where the real title comes from.
  stickyHeader?: ReactNode;
  stickyHeaderShellStyle?: StyleProp<ViewStyle>;
  stickyHeaderTopPadding?: number;
  /**
   * Painted inside the sticky header's clipped shell, behind its content.
   * Pair it with `pageBackground`: render the same wash at the same height
   * and the header paints exactly the slice of it behind the header.
   */
  stickyHeaderBackground?: ReactNode;
  /**
   * A layer fixed behind everything, status bar to bottom edge: the scroll
   * view and the sticky header shell both go transparent over it. For a page
   * whose ground carries meaning (the dashboard's status wash).
   */
  pageBackground?: ReactNode;
  renderOverlay?: (options: { stickyHeaderHeight: number }) => ReactNode;
  /**
   * A non-scrolling region pinned below the content, in normal flow rather
   * than absolutely positioned — mirrors `BottomSheetModal`'s `footer`. Put a
   * full-page form's primary action row here instead of as the last scrolled
   * child, so Save/Cancel never requires scrolling to reach.
   */
  footer?: ReactNode;
  scrollViewRef?: RefObject<ScreenScrollHandle | null>;
  refreshing?: boolean;
  onRefresh?: () => void;
  /** The pull-to-refresh spinner's color, over a page background of its own. */
  refreshTint?: string;
  onScroll?: ScreenScrollViewProps["onScroll"];
  onScrollBeginDrag?: ScreenScrollViewProps["onScrollBeginDrag"];
  scrollEventThrottle?: number;
  /**
   * Set false on a screen whose only input sits at the *top* — a search field
   * above a list. Keyboard insetting exists to lift fields off the keyboard,
   * and a field at the top never needed lifting, so all it does there is cost:
   * see the note on the scroll view's `enabled` below.
   */
  adjustsForKeyboard?: boolean;
  /** The page opens on a card, which stands a clear step under the page's title. */
  opensOnCard?: boolean;
  bottomPaddingMode?: ScreenBottomPaddingMode;
  /**
   * Set false for a **skeleton**, and essentially nothing else.
   *
   * A placeholder standing in for content should not scroll, and there is
   * nothing to pull-to-refresh while the thing is still loading. Full-page
   * error and empty states deliberately do *not* use this: `contentContainerStyle`'s
   * `flexGrow: 1` already gives a `fillScreen` child real space to claim.
   *
   * The `ScrollView` and everything inside it stay mounted either way. It
   * used to be swapped for a plain `View`, and on iOS that cost every screen
   * whose data arrived after it appeared its large title: UIKit binds the
   * title's collapse to the scroll view present when the screen appears, and
   * one mounted later is never tracked, so the title sat expanded for the
   * life of the screen (Alerts, every time). The pull-to-refresh control used
   * to come and go with this flag, which remounted the page's children each
   * time loading toggled (see `refreshControl` below). Now only scrolling,
   * bouncing and the pull switch off; the sticky header sits exactly as it
   * does once loaded, so nothing shifts when the content resolves.
   */
  scrollEnabled?: boolean;
}>) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  // Inside a split view with one background behind both panes, the page
  // keeps no ground of its own so that background shows through.
  const transparentPane = useTransparentPane();
  // On Home's blue wash each scroll moves text across it, so text that
  // follows the wash measures itself again.
  const washTick = useWashInkTick();
  const handleScroll: ScreenScrollViewProps["onScroll"] = washTick
    ? (event) => {
        washTick.value += 1;
        onScroll?.(event);
      }
    : onScroll;
  // Content that grows or shrinks (a week loading in) moves what sits below it
  // without a scroll, and without that text laying itself out again.
  const handleContentSizeChange = washTick
    ? () => {
        washTick.value += 1;
      }
    : undefined;
  const hasPageBackground = pageBackground != null || transparentPane;
  const styles = useMemo(
    () => createStyles(mobileColors, isDark, hasPageBackground, transparentPane),
    [mobileColors, isDark, hasPageBackground, transparentPane],
  );
  const insets = useSafeAreaInsets();
  // A split view's list pane doesn't touch the side column, but its top row
  // still lines up with the camera in it.
  const windowInsets = useWindowInsets();
  const inDetailPane = useInDetailPane();
  const paneTopInset = usePaneTopInset();
  const nativeTabBarVisible = useNativeTabBarPresence();
  // On an iPhone Duo the tab bar stands in the side column, so a tabbed page
  // keeps no room for one at its foot, and a full-page state centers truly.
  const bottomMode =
    bottomPaddingMode === "tabbed" && hasSideColumn(windowInsets) ? "stack" : bottomPaddingMode;
  const resolvedBottomPadding = getScreenBottomPadding(bottomMode, insets.bottom);
  const resolvedFooterBottomPadding = getFooterBottomPadding(
    bottomPaddingMode,
    insets.bottom,
    nativeTabBarVisible,
    hasSideColumn(windowInsets),
  );
  const internalScrollViewRef = useRef<KeyboardAwareScrollViewRef>(null);
  const internalListRef = useRef<FlatList<T>>(null);
  const [stickyHeaderHeight, setStickyHeaderHeight] = useState(0);
  // A page with its own background and no pinned header (Home's glass top)
  // has no native bar either: it clears the status bar itself, as a pinned
  // header does, so offset 0 is the page's top for scroll-to-top.
  const ownsTopInset = pageBackground != null && !stickyHeader && !inDetailPane;
  const usesIosNativeInsets =
    Platform.OS === "ios" && !stickyHeader && !inDetailPane && !ownsTopInset;
  // The height left between the native header and tab bar. Content only fills
  // that much, so a page that fits springs back when dragged, as a short page
  // does in any iOS app. Filling the whole scroll view left the header and tab
  // bar insets UIKit adds on top as room to scroll, and the page stayed where
  // it was let go. The header's tallest height is the one that counts: the
  // safe area shrinks as a large title folds away. Where iOS gives the safe
  // area only the folded bar's height while the large title is open, the
  // content's own top in the window says how tall the header really is (see
  // `measureContentTop`): sized to the folded bar, a short page scrolled by
  // the title's height and stayed tucked under the bar once let go.
  const [visibleHeight, setVisibleHeight] = useState<number | null>(null);
  const [nativeBottomInset, setNativeBottomInset] = useState(0);
  const [footerHeight, setFooterHeight] = useState(0);
  const tallestHeaderRef = useRef(0);
  const safeFrameRef = useRef<{ height: number; bottom: number } | null>(null);
  const updateVisibleHeight = useCallback(() => {
    const safeFrame = safeFrameRef.current;
    if (safeFrame === null) return;
    const next = Math.max(safeFrame.height - tallestHeaderRef.current - safeFrame.bottom, 0);
    setVisibleHeight((current) => (current === next ? current : next));
  }, []);
  const insetListener = usesIosNativeInsets ? (
    <SafeAreaListener
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      onChange={({ insets: viewInsets, frame }) => {
        setNativeBottomInset((current) =>
          current === viewInsets.bottom ? current : viewInsets.bottom,
        );
        tallestHeaderRef.current = Math.max(tallestHeaderRef.current, viewInsets.top);
        safeFrameRef.current = { height: frame.height, bottom: viewInsets.bottom };
        updateVisibleHeight();
      }}
    />
  ) : null;
  const overlay = renderOverlay?.({ stickyHeaderHeight });
  const useNativeContentInsets = !stickyHeader && !inDetailPane && !ownsTopInset;
  // A page background needs the root to paint it behind the scroll view;
  // such a page (Home) has no native large title to keep collapsing.
  // iOS's native large-title collapse only tracks a scroll view that is a
  // shallow child of the screen, not one nested inside an extra wrapping
  // `View`, so a page with a large title never gets that wrapper: a footer
  // stacks after the scroll view, as the screen's own native container lays
  // out its children in a flex column, and an overlay floats over both. Only
  // a sticky header or a page background needs the root, and neither page
  // has a large title.
  const shouldExposeNativeScrollRoot = !stickyHeader && pageBackground == null;
  // A sticky header only exists on a route that hides the native header (the
  // dashboard and the schedule), so nothing above it clears the status bar on
  // its behalf: the shell pads itself by the safe-area inset.
  const topRowPadding = Math.max(
    Math.max(insets.top, 8) + getSideColumnTopOffset(windowInsets) - paneTopInset,
    0,
  );
  // A detail pane opens on its title, which centres on the camera like the
  // list's top row beside it.
  const barClearance = useDetailBarClearance();
  const headerAbovePanes = useHeaderAbovePanes();
  // Under a native bar the pane's page starts below it and scrolls up under it.
  const paneTopPadding = headerAbovePanes
    ? 0
    : barClearance > 0
      ? // Clear of the soft edge iOS fades below the bar's own height.
        barClearance + mobileSpace.xl
      : Math.max(insets.top, 8) + getSideColumnTopOffset(windowInsets, PANE_TITLE_ROW_CENTRE);
  const resolvedStickyHeaderTopPadding = stickyHeaderTopPadding ?? topRowPadding;
  const scrollHandle = useMemo<ScreenScrollHandle>(
    () =>
      ({
        scrollTo: (options?: { x?: number; y?: number; animated?: boolean } | number) => {
          const target = typeof options === "number" ? { y: options } : (options ?? {});
          if (internalListRef.current) {
            internalListRef.current.scrollToOffset({
              offset: target.y ?? 0,
              animated: target.animated ?? true,
            });
            return;
          }
          internalScrollViewRef.current?.scrollTo(target);
        },
      }) as unknown as ScreenScrollHandle,
    [],
  );

  useEffect(() => {
    if (scrollViewRef) {
      (scrollViewRef as MutableRefObject<ScreenScrollHandle | null>).current = scrollHandle;
    }
  }, [scrollViewRef, scrollHandle]);
  // `KeyboardAwareScrollView` wraps a real `ScrollView` and forwards every prop
  // below, ref included, so this is the same scroll view it always was plus
  // keyboard tracking. `enabled` turns that tracking off in place rather than
  // swapping in a plain `ScrollView`, which would remount the list — and its
  // scroll position with it — if the flag ever changed.
  //
  // This replaces `automaticallyAdjustKeyboardInsets`, which is iOS-only: on
  // Android nothing but the manifest's `adjustResize` ever moved a form field
  // off the keyboard, so a field low on a long screen simply sat behind it.
  //
  // It stays opt-out for the same reason that prop was. On a `headerLargeTitle`
  // screen, insetting for the keyboard makes UIKit re-evaluate the large title,
  // which collapses, and the whole page visibly jumps the instant the keyboard
  // opens. A screen whose only field is a search bar at the top never needed
  // lifting, so it turns this off and simply does not move on focus.
  const sideInsetPadding = getScreenSidePadding(insets);
  const guttedSidePadding = getScreenSidePadding(insets, getScreenGutter());
  const contentBottomPadding = footer ? mobileSpace.lg : resolvedBottomPadding;
  const contentContainerStyle = {
    ...sideInsetPadding,
    ...(inDetailPane ? { paddingTop: paneTopPadding } : null),
    ...(ownsTopInset ? { paddingTop: topRowPadding } : null),
    paddingBottom: contentBottomPadding,
    ...(usesIosNativeInsets && visibleHeight !== null
      ? {
          // A footer takes its own height, clearance included, off the foot.
          minHeight: footer
            ? Math.max(visibleHeight + nativeBottomInset - footerHeight, 0)
            : visibleHeight,
        }
      : { flexGrow: 1 }),
  };
  // Mounted for the life of the screen once it can refresh, never only while
  // `scrollEnabled`: on iOS the control is the scroll view's first child, so
  // adding or removing it remounts the whole page under it (a sheet presented
  // from that page was torn down and presented again). The lock on the scroll
  // view stops the pull on iOS; Android's swipe layout needs `enabled`.
  // A page that draws its own top is Home's blue wash, where brand blue vanishes.
  const refreshTint =
    refreshTintOverride ?? (ownsTopInset ? mobileColors.textInverse : mobileColors.brand);
  const refreshControl = onRefresh ? (
    <RefreshControl
      // iOS keeps the tint the control first drew with; a new color remounts it.
      key={refreshTint}
      enabled={scrollEnabled}
      refreshing={refreshing}
      onRefresh={() => {
        hapticWhereControlIsSilent("light");
        onRefresh();
      }}
      tintColor={refreshTint}
      colors={[mobileColors.brand]}
      // A page that draws under the status bar would hide the spinner there.
      progressViewOffset={ownsTopInset ? insets.top : undefined}
    />
  ) : undefined;
  const contentStyle = [
    styles.content,
    stickyHeader
      ? styles.contentWithStickyHeader
      : opensOnCard
        ? styles.contentOpensOnCard
        : styles.contentDefault,
  ];
  // Where the page stops being visible: the scroll view's foot, less what
  // covers it. On iOS the safe area already takes in the tab bar, so the
  // content padding's breathing room above it would count it twice.
  const scrollFrame = useScrollViewFrame();
  const bottomCover =
    footer || Platform.OS !== "ios"
      ? contentBottomPadding
      : (usesIosNativeInsets ? nativeBottomInset : insets.bottom) + mobileSpace["2xl"];
  const visibleBottom =
    scrollFrame.frame === null
      ? null
      : scrollFrame.frame.y + scrollFrame.frame.height - bottomCover;
  const contentRef = useRef<View>(null);
  // Read, not a reason to measure again: the spinner is still folding away
  // when it turns false.
  const refreshingRef = useRef(refreshing);
  refreshingRef.current = refreshing;
  const scrollFrameY = scrollFrame.frame?.y ?? null;
  // At rest the content starts under the whole header, large title open.
  // Measured whenever the content lays out, once the header settles, when the
  // frame moves (a fold), and as a drag begins, since the header may lay out
  // after the content does; never during a pull to refresh, whose spinner
  // holds the content lower. A page scrolled down measures less, which the
  // tallest height ignores. Measuring too much only leaves a short page a
  // little shorter; too little is what left it tucked under the bar.
  const measureContentTop = useCallback(() => {
    if (!usesIosNativeInsets || scrollFrameY === null || refreshingRef.current) return;
    contentRef.current?.measureInWindow((_x, y) => {
      const header = y - scrollFrameY;
      if (header <= tallestHeaderRef.current) return;
      tallestHeaderRef.current = header;
      updateVisibleHeight();
    });
  }, [usesIosNativeInsets, scrollFrameY, updateVisibleHeight]);
  useEffect(() => {
    measureContentTop();
    const settled = setTimeout(measureContentTop, HEADER_SETTLE_MS);
    return () => clearTimeout(settled);
  }, [measureContentTop]);
  // Where the page sits at rest: its first offset, then wherever the reader
  // leaves it. iOS also reports the end of its own animated moves, which
  // aren't a resting place.
  const restOffsetRef = useRef<number | null>(null);
  const lastOffsetRef = useRef<number | null>(null);
  const userScrollingRef = useRef(false);
  const handleScrollBeginDrag: ScreenScrollViewProps["onScrollBeginDrag"] = (event) => {
    userScrollingRef.current = true;
    measureContentTop();
    onScrollBeginDrag?.(event);
  };
  const handleScrollEndDrag: ScreenScrollViewProps["onScrollEndDrag"] = (event) => {
    restOffsetRef.current = event.nativeEvent.contentOffset?.y ?? null;
    // A drag let go without a fling sends no momentum events.
    const velocity = event.nativeEvent.velocity?.y ?? 0;
    if (velocity === 0) userScrollingRef.current = false;
  };
  const handleMomentumScrollEnd: ScreenScrollViewProps["onMomentumScrollEnd"] = (event) => {
    if (!userScrollingRef.current) return;
    userScrollingRef.current = false;
    restOffsetRef.current = event.nativeEvent.contentOffset?.y ?? null;
  };
  // A new frame (the iPhone Duo folding) moves the top, so rest is found again.
  const handleFrameLayout = (event: LayoutChangeEvent) => {
    restOffsetRef.current = null;
    lastOffsetRef.current = null;
    scrollFrame.onLayout(event);
  };
  // Content changing in place under an open large title (a new day's
  // requests on coming back to the app) can move a resting page with no
  // finger on it: past its top, leaving a gap until touched, or all the way
  // to 0, under the header. Neither is a place the reader chose, so the page
  // goes back to where it rested.
  const handleScrollAtRest: ScreenScrollViewProps["onScroll"] = (event) => {
    const y = event.nativeEvent.contentOffset?.y;
    if (usesIosNativeInsets && y !== undefined) {
      const last = lastOffsetRef.current;
      lastOffsetRef.current = y;
      restOffsetRef.current ??= y;
      const rest = restOffsetRef.current;
      const atTop = rest < -REST_JUMP_MIN && last !== null && Math.abs(last - rest) <= 1;
      const pushedPastTop = y < rest - 1;
      const thrownUnderHeader = y >= -1;
      if (
        atTop &&
        (pushedPastTop || thrownUnderHeader) &&
        !userScrollingRef.current &&
        !refreshingRef.current &&
        !Keyboard.isVisible()
      ) {
        lastOffsetRef.current = rest;
        // Rest is above 0, inside the header's inset, which only
        // `scrollToOverflowEnabled` lets React Native's scrollTo reach.
        requestAnimationFrame(() => scrollHandle.scrollTo({ y: rest, animated: false }));
      }
    }
    handleScroll?.(event);
  };
  const content = (
    <View ref={contentRef} collapsable={false} onLayout={measureContentTop} style={contentStyle}>
      <ScreenVisibleBottomContext.Provider value={visibleBottom}>
        {children}
      </ScreenVisibleBottomContext.Provider>
    </View>
  );
  const scrollView = list ? (
    <FlatList
      ref={internalListRef}
      data={list.data as T[]}
      renderItem={({ item, index }) => <>{list.renderItem(item, index)}</>}
      keyExtractor={list.keyExtractor}
      // Android lists default to detaching views outside the visible rect,
      // and a native sheet's host in the header is a zero-height view at the
      // top edge, so the sheet never opened there (F-237).
      removeClippedSubviews={false}
      ListHeaderComponent={content}
      // With rows, the first one sits one section gap below the header, the
      // distance the page content keeps between its own sections. Without
      // rows the header is the whole page, and a `fillScreen` empty or error
      // state inside it needs the same room to centre in that the plain scroll
      // view's content gets from `flexGrow: 1`.
      ListHeaderComponentStyle={
        list.data.length === 0
          ? styles.emptyListHeader
          : { paddingBottom: list.headerGap ?? mobileSpacing.sectionGap }
      }
      ListFooterComponent={list.listFooter == null ? null : <>{list.listFooter}</>}
      ItemSeparatorComponent={list.itemSeparator == null ? null : () => <>{list.itemSeparator}</>}
      onEndReached={list.onEndReached}
      onEndReachedThreshold={list.onEndReachedThreshold ?? 0.5}
      onLayout={handleFrameLayout}
      automaticallyAdjustContentInsets={useNativeContentInsets}
      automaticallyAdjustsScrollIndicatorInsets={useNativeContentInsets}
      contentContainerStyle={contentContainerStyle}
      contentInsetAdjustmentBehavior={useNativeContentInsets ? "automatic" : "never"}
      scrollEnabled={scrollEnabled}
      bounces={scrollEnabled}
      alwaysBounceHorizontal={false}
      directionalLockEnabled={Platform.OS === "ios"}
      keyboardDismissMode={KEYBOARD_DISMISS_MODE}
      keyboardShouldPersistTaps="handled"
      onScroll={handleScrollAtRest}
      onScrollEndDrag={handleScrollEndDrag}
      onMomentumScrollEnd={handleMomentumScrollEnd}
      scrollToOverflowEnabled={usesIosNativeInsets}
      onContentSizeChange={handleContentSizeChange}
      onScrollBeginDrag={handleScrollBeginDrag}
      refreshControl={refreshControl}
      scrollEventThrottle={washTick ? 16 : scrollEventThrottle}
      showsVerticalScrollIndicator={false}
      showsHorizontalScrollIndicator={false}
      style={styles.scrollView}
    />
  ) : (
    <KeyboardAwareScrollView
      ref={internalScrollViewRef}
      enabled={adjustsForKeyboard}
      // Breathing room between the focused field and the keyboard, so a field
      // scrolled into view isn't flush against its top edge.
      bottomOffset={KEYBOARD_BOTTOM_OFFSET}
      // As the keyboard closes, the page stays where the reader's finger left
      // it. Otherwise it returns to where it was before the keyboard opened,
      // which after a drag is a jump.
      disableScrollOnKeyboardHide
      onLayout={handleFrameLayout}
      automaticallyAdjustContentInsets={useNativeContentInsets}
      automaticallyAdjustsScrollIndicatorInsets={useNativeContentInsets}
      // paddingBottom: a footer takes over clearing whatever floats at the
      // bottom (the floating tab bar, in `tabbed` mode), so content just
      // needs a small gap above the footer's divider. flexGrow makes the
      // container at least viewport-tall, so a `flex: 1` child (a `fillScreen`
      // empty or error state) has real space to claim; without it, centring a
      // full-page state only worked by swapping the ScrollView for a View,
      // which lost the iOS large-title collapse and pull-to-refresh.
      contentContainerStyle={contentContainerStyle}
      contentInsetAdjustmentBehavior={useNativeContentInsets ? "automatic" : "never"}
      scrollEnabled={scrollEnabled}
      bounces={scrollEnabled}
      // UIKit will otherwise let a mostly-vertical drag briefly rubber-band on
      // the horizontal axis. That exposes the navigation controller behind the
      // page as a white corner at the top-right of a light screen.
      alwaysBounceHorizontal={false}
      directionalLockEnabled={Platform.OS === "ios"}
      keyboardDismissMode={KEYBOARD_DISMISS_MODE}
      keyboardShouldPersistTaps="handled"
      onScroll={handleScrollAtRest}
      onScrollEndDrag={handleScrollEndDrag}
      onMomentumScrollEnd={handleMomentumScrollEnd}
      scrollToOverflowEnabled={usesIosNativeInsets}
      onContentSizeChange={handleContentSizeChange}
      onScrollBeginDrag={handleScrollBeginDrag}
      // Mounted for the life of the screen once it can refresh, never only
      // while `scrollEnabled`. On iOS the control is the scroll view's first
      // child, so adding or removing it moves the content container to a
      // different child slot and React remounts the whole page under it: a
      // sheet presented from that page was torn down and presented again
      // (UIKit refused the second present when the first was still leaving,
      // which read as a dead button). The lock on the scroll view already
      // stops the pull on iOS; Android's swipe layout owns the gesture and
      // needs `enabled` to stand down.
      refreshControl={refreshControl}
      scrollEventThrottle={washTick ? 16 : scrollEventThrottle}
      showsVerticalScrollIndicator={false}
      showsHorizontalScrollIndicator={false}
      style={styles.scrollView}
    >
      {content}
    </KeyboardAwareScrollView>
  );
  const overlayLayer = (
    <View pointerEvents="box-none" style={styles.overlayLayer}>
      <ScreenVisibleBottomContext.Provider value={visibleBottom}>
        {overlay}
      </ScreenVisibleBottomContext.Provider>
    </View>
  );
  // The full clearance moves here from content once a footer is present —
  // this is a plain flex-column sibling of the `flex: 1` scroll view/content,
  // no absolute positioning needed, so it's pinned to the bottom for free.
  const footerBar = footer ? (
    <View
      onLayout={(event) => setFooterHeight(event.nativeEvent.layout.height)}
      style={[styles.footer, guttedSidePadding, { paddingBottom: resolvedFooterBottomPadding }]}
    >
      {/* Stops short of the iPhone Duo's side column, as the page does. */}
      <View style={[styles.footerRule, { right: insets.right }]} />
      {footer}
    </View>
  ) : null;

  if (shouldExposeNativeScrollRoot) {
    return (
      <>
        {scrollView}
        {insetListener}
        {footerBar}
        {overlay == null ? null : overlayLayer}
      </>
    );
  }

  return (
    <View style={styles.root}>
      {pageBackground}
      {stickyHeader ? (
        // The shadow lives on this outer wrapper, not the clipped shell
        // below: `overflow: "hidden"` on the same view as a shadow clips the
        // shadow itself on iOS (`clipsToBounds` cuts anything drawn outside
        // the view's own bounds, which is exactly where a shadow is drawn).
        // Android's `elevation` isn't affected the same way, which is why
        // this was invisible on iOS but fine on Android before the split.
        <View
          style={styles.stickyHeaderShadow}
          onLayout={(event) => setStickyHeaderHeight(event.nativeEvent.layout.height)}
        >
          <View
            style={[
              styles.stickyHeaderShell,
              guttedSidePadding,
              stickyHeaderShellStyle,
              { paddingTop: resolvedStickyHeaderTopPadding },
            ]}
          >
            {stickyHeaderBackground}
            {stickyHeader}
          </View>
        </View>
      ) : null}
      {scrollView}
      {insetListener}
      {footerBar}
      {overlay == null ? null : overlayLayer}
    </View>
  );
}

export function Card({
  title,
  body,
  detail,
  headerAccessory,
  onSeeAll,
}: {
  title: string;
  body?: string;
  detail?: ReactNode;
  headerAccessory?: ReactNode;
  /**
   * Opens the full version of what the card previews, through the title
   * (`SectionHeading`), rather than a button under the list.
   */
  onSeeAll?: () => void;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark, false), [mobileColors, isDark]);

  return (
    <View style={styles.cardGroup}>
      {/* The header sits on the page background, above the white surface —
          a section heading over its content rather than inside it. */}
      <SectionHeading
        accessory={
          headerAccessory ? (
            <View style={styles.cardHeaderAccessory}>{headerAccessory}</View>
          ) : undefined
        }
        onOpen={onSeeAll}
        title={title}
        titleStyle={styles.cardTitle}
      />
      <View style={styles.card}>
        {body ? (
          <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.cardBody}>
            {body}
          </Text>
        ) : null}
        {detail}
      </View>
    </View>
  );
}

const createStyles = (
  mobileColors: MobileColors,
  isDark: boolean,
  hasPageBackground: boolean,
  transparentPane = false,
) =>
  StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: transparentPane ? "transparent" : mobileColors.background,
    },
    // Transparent over a page background, so the wash behind shows through;
    // the root above still carries the theme's ground under it.
    scrollView: {
      flex: 1,
      backgroundColor: hasPageBackground ? "transparent" : mobileColors.background,
    },
    content: {
      paddingHorizontal: getScreenGutter(),
      gap: mobileSpacing.sectionGap,
    },
    contentDefault: {
      paddingTop: 0,
    },
    contentOpensOnCard: {
      paddingTop: mobileSpace.sm,
    },
    contentWithStickyHeader: {
      paddingTop: mobileSpacing.sectionGap,
    },
    emptyListHeader: {
      flexGrow: 1,
    },
    footer: {
      backgroundColor: mobileColors.background,
      paddingHorizontal: getScreenGutter(),
      paddingTop: mobileSpace.md,
    },
    footerRule: {
      backgroundColor: mobileColors.borderSubtle,
      height: 1,
      left: 0,
      position: "absolute",
      top: 0,
    },
    // Carries only the shadow and stacking; see the JSX for why this can't
    // share a view with `stickyHeaderShell`'s `overflow: "hidden"` on iOS.
    // No shadow over a page background: the wash runs through the header,
    // and a shadow band under the shell read as a hard seam in it. None on
    // iOS either, whose bars sit flush with the grouped page at rest.
    // It sits in the page's flow above the scroll view rather than floating
    // over it, so the page's top is right under the header from the first
    // frame. Floating needed a content inset that only landed once the header
    // had measured, and the page drew under the header until then.
    stickyHeaderShadow: {
      zIndex: 10,
      ...(hasPageBackground || Platform.OS === "ios" ? null : mobileElevation("header", isDark)),
    },
    stickyHeaderShell: {
      // `overflow: hidden` clips whatever the header draws to the shell's own
      // bounds.
      overflow: "hidden",
      // Match native-stack headers and the page ground. This shell is visible
      // behind an interactive back swipe from a child route; using `surface`
      // here made that strip flash white while the destination was revealed.
      // Over a page background the shell keeps this ground and paints
      // `stickyHeaderBackground` on top of it, so the header shows the same
      // ground-plus-wash the page shows behind it while staying opaque. In a
      // split with one background behind both panes it shows that instead.
      backgroundColor: transparentPane ? "transparent" : mobileColors.background,
      paddingHorizontal: getScreenGutter(),
      paddingTop: mobileSpace.sm,
      paddingBottom: mobileSpace.lg,
      // No divider. The bar separates from the content scrolling under it by
      // shadow alone (`stickyHeaderShadow`, above), which is what the `header`
      // level exists for, and why it is heavier than the `raised` lift it
      // replaced, which only ever had to stop a bordered bar looking pasted
      // on. Its `elevation` also clears the `card`-level tiles beneath it on
      // Android, where that number doubles as draw order and this shell is
      // the earlier sibling, so it loses ties. The shell gets its
      // shadow from the `stickyHeaderShadow` wrapper instead; putting it here
      // too would just be clipped by this view's own `overflow: "hidden"`.
    },
    overlayLayer: {
      ...StyleSheet.absoluteFill,
      zIndex: 20,
      elevation: 20,
    },
    cardGroup: {
      gap: mobileSpace.sm,
    },
    card: getCardSurfaceStyle(mobileColors, isDark),
    cardHeaderAccessory: {
      justifyContent: "center",
    },
    // `title`, one step under the screen's own heading: at `screenTitle` a
    // dashboard of six cards read as six page titles down one scroll.
    cardTitle: {
      ...mobileText.title,
      color: mobileColors.textPrimary,
    },
    cardBody: {
      ...mobileText.body,
      color: mobileColors.textMuted,
    },
  });

type Measurable = Pick<View, "measureInWindow">;

/**
 * The scroll view's frame in the window, measured on layout and again once a
 * change of window size (an iPhone Duo folding or turning) has settled, since
 * a pane can move without its own frame changing.
 */
function useScrollViewFrame(): {
  frame: { y: number; height: number } | null;
  onLayout: (event: LayoutChangeEvent) => void;
} {
  const targetRef = useRef<Measurable | null>(null);
  const [frame, setFrame] = useState<{ y: number; height: number } | null>(null);
  const { width, height } = useWindowDimensions();
  const measure = useCallback(() => {
    targetRef.current?.measureInWindow((_x, y, _width, measuredHeight) =>
      setFrame((current) =>
        current?.y === y && current.height === measuredHeight
          ? current
          : { y, height: measuredHeight },
      ),
    );
  }, []);
  const onLayout = useCallback(
    (event: LayoutChangeEvent) => {
      targetRef.current = event.currentTarget as unknown as Measurable;
      measure();
    },
    [measure],
  );
  useEffect(() => {
    const settled = setTimeout(measure, FOLD_FADE_MS + 50);
    return () => clearTimeout(settled);
  }, [width, height, measure]);
  return { frame, onLayout };
}
