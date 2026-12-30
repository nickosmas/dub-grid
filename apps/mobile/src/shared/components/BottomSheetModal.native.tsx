import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import {
  Keyboard,
  type LayoutChangeEvent,
  Platform,
  StyleSheet,
  View,
  type ViewStyle,
  useWindowDimensions,
} from "react-native";
import BottomSheet, {
  BottomSheetScrollView,
  BottomSheetView,
} from "@expo/ui/community/bottom-sheet";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useVisibleOutsideAppLock } from "../lib/app-lock";
import { useSheetColors } from "../providers/ThemeModeProvider";
import { mobileSpace } from "../theme/tokens";
import { ButtonSizeContext } from "./Button";
import {
  isFoldingPhone,
  isSheetMeasurement,
  reachesSideColumn,
  sheetOpenSize,
  WIDE_SHEET_MIN_WIDTH,
  type SheetSizes,
} from "./sheet-open-size";
import { SheetBar } from "./SheetBar";
import { SheetCloseContext, useSheetClose, type SheetClose } from "./sheet-close";
import {
  BottomSheetModal as DrawnBottomSheetModal,
  InsideSheetContext,
  MeasuringSheetContext,
  SheetHeader as DrawnSheetHeader,
  type BottomSheetModalProps,
} from "./BottomSheetModalDrawn";
import { TAP_CLOSES_KEYBOARD } from "./keyboard-dismiss";
import { DUO_SHEET_INSET, useSideColumnPadding } from "./useSideColumnPadding";

export * from "./BottomSheetModalDrawn";

/**
 * A sheet is only as tall as its content (owner, 2026-10-31), and opens tall
 * enough to show all of it; only content taller than the screen opens the
 * sheet full height and scrolls (owner, 2026-11-02).
 */
const SCROLL_BODY_MAX_SHARE = 0.62;

/**
 * Room the title row, the footer and the sheet's own insets take, so a body
 * sized to the space above the keyboard leaves the whole sheet in view. The
 * system lifts a fitted sheet onto the keyboard; it never resizes it.
 */
const SHEET_CHROME_ALLOWANCE = 300;
const MIN_SCROLL_BODY = 120;
/** The longest a first open waits for its hidden copy to be measured. */
const MEASURE_WAIT_MS = 300;

/** The keyboard's height while it is up, else 0. */
function useKeyboardHeight() {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const showEvent = IS_IOS ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvent = IS_IOS ? "keyboardWillHide" : "keyboardDidHide";
    const show = Keyboard.addListener(showEvent, (event) => setHeight(event.endCoordinates.height));
    const hide = Keyboard.addListener(hideEvent, () => setHeight(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return height;
}

const IS_IOS = Platform.OS === "ios";
/** iOS 26 floats a sheet that isn't full height above the screen's foot. */
const IOS_FLOATING_SHEETS = IS_IOS && Number.parseInt(String(Platform.Version), 10) >= 26;

/** Set inside a native sheet, so its header draws the shared bar. */
const NativeSheetContext = createContext(false);

function InsideNativeSheet({ children }: { children: ReactNode }) {
  return (
    <InsideSheetContext.Provider value>
      <NativeSheetContext.Provider value>{children}</NativeSheetContext.Provider>
    </InsideSheetContext.Provider>
  );
}

/**
 * The platform's own sheet: SwiftUI's sheet on iOS (the grabber, detents,
 * Liquid Glass on iOS 26) and Material 3's ModalBottomSheet on Android,
 * closed by a swipe down or the scrim. On iOS a gate (consent, terms) is the
 * native sheet too, with no grabber or close button and its answers kept at
 * its foot. A sheet with a cover backdrop, which a native sheet can't give,
 * keeps the drawn one, and so do Android's gates. The app lock covers an open
 * sheet from above (`AppLockWindow`).
 */
export function BottomSheetModal(props: BottomSheetModalProps) {
  const mobileColors = useSheetColors();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const wide = windowWidth >= WIDE_SHEET_MIN_WIDTH;
  // Closed or held tall, the Duo's sheet floats like a phone's, but it lays the
  // page out at the screen's width from its own leading edge: the trailing side
  // ran 16 points past the sheet, cutting off the bar's action. Its page is the
  // sheet's own width.
  const folding = isFoldingPhone({
    isIos: IS_IOS,
    isPad: Platform.OS === "ios" && Platform.isPad,
    windowWidth,
    windowHeight,
  });
  const duoFloating = folding && !wide;
  const pageWidth = duoFloating ? windowWidth - 2 * DUO_SHEET_INSET : windowWidth;
  const keyboardHeight = useKeyboardHeight();
  const { bottom: bottomInset, top: topInset } = useSafeAreaInsets();
  const sideColumnPadding = useSideColumnPadding();
  const [clearsColumn, setClearsColumn] = useState(false);
  const scrollBodyMaxHeight =
    keyboardHeight > 0
      ? Math.max(MIN_SCROLL_BODY, windowHeight - keyboardHeight - SHEET_CHROME_ALLOWANCE)
      : windowHeight * SCROLL_BODY_MAX_SHARE;
  // The native sheet reports every dismissal, including one the caller made by
  // hiding it; only a dismissal while it should be showing is the person's.
  const visible = useVisibleOutsideAppLock(props.visible);
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  const [sizes, setSizes] = useState<SheetSizes>({ header: 0, content: 0, footer: 0 });
  const measure = (part: keyof SheetSizes, size: { width: number; height: number }) => {
    if (!isSheetMeasurement({ wide, windowWidth, width: size.width })) return;
    const rounded = Math.ceil(size.height);
    setSizes((current) => (current[part] === rounded ? current : { ...current, [part]: rounded }));
  };
  const [scrollRoom, setScrollRoom] = useState({ content: 0, viewport: 0 });
  const scrollsUnderFooter =
    props.scrollable === true &&
    scrollRoom.viewport > 0 &&
    scrollRoom.content > scrollRoom.viewport + 1;
  const androidResizableRef = useRef<boolean | null>(null);
  const [measureTimedOut, setMeasureTimedOut] = useState(false);

  const gate = props.presentationKind === "gate";
  if (props.backdrop === "cover" || (gate && !IS_IOS)) {
    return <DrawnBottomSheetModal {...props} />;
  }

  const {
    onDismiss,
    dismissDisabled = false,
    hasUnsavedChanges = false,
    scrollable = false,
    expandable = false,
    header,
    footer,
    overlay,
    children,
  } = props;

  const { naturalHeight, overflows, resizable, snapPoints } = sheetOpenSize({
    isIos: IS_IOS,
    floating: IOS_FLOATING_SHEETS,
    sizes,
    hasFooter: Boolean(footer),
    bottomInset,
    topInset,
    windowHeight,
    scrollable,
    // Fully pulled up it would run under the side column, and it already shows
    // all it holds.
    expandable: expandable && !sideColumnPadding,
    grabber: !gate,
    footerBleed: gate ? bottomInset : 0,
    wide,
    folding,
    androidResizable: androidResizableRef.current,
  });
  // Android's sheet is either sized to its content or full screen, and
  // changing how it is sized remounts its content, so the choice holds while
  // it shows.
  if (!visible) androidResizableRef.current = null;
  else if (androidResizableRef.current === null) androidResizableRef.current = overflows;
  // Held while the sheet shows, so its content doesn't reflow each time the
  // keyboard comes and goes.
  const reaches =
    visible &&
    sideColumnPadding !== null &&
    reachesSideColumn({ sheetHeight: naturalHeight, windowHeight, keyboardHeight });
  if (reaches && !clearsColumn) setClearsColumn(true);
  else if (clearsColumn && !(visible && sideColumnPadding)) setClearsColumn(false);
  const columnPadding = clearsColumn ? sideColumnPadding : null;
  // A detent sheet's content only lays out once it is presented, so its first
  // open guessed a height and corrected it mid-presentation, and iOS restarted
  // the slide: it showed, vanished and showed again. The first open lays out a
  // hidden copy first and presents at the measured height. A wide screen's
  // form sheet has a width only the sheet knows, so it keeps the guess.
  const measuringFirst =
    visible && IS_IOS && resizable && !wide && sizes.content === 0 && !measureTimedOut;

  const closeValue: SheetClose | null = gate
    ? null
    : {
        onClose: onDismiss,
        disabled: dismissDisabled,
        label: "Close",
      };
  const headerContent = header ?? <SheetHeader title="" />;
  // With nothing below it, the list runs on under the home indicator, as a
  // system sheet's does, rather than stopping on a hard line above the
  // system's bottom inset. The iOS keyboard covers the indicator and the sheet
  // already stops above it, so the list then ends there too.
  const underIndicator = footer || (IS_IOS && keyboardHeight > 0) ? 0 : bottomInset;
  const bodyPadding = [
    styles.body,
    { paddingBottom: footer ? mobileSpace.sm : underIndicator + mobileSpace.lg },
  ];
  const footerContent = (
    <ButtonSizeContext.Provider value="lg">{footer}</ButtonSizeContext.Provider>
  );

  return (
    <>
      {measuringFirst ? (
        <MeasureFirst
          onTimeout={() => setMeasureTimedOut(true)}
          style={columnPadding}
          width={pageWidth}
        >
          <InsideNativeSheet>
            <SheetCloseContext.Provider value={closeValue}>
              <View onLayout={(event) => measure("header", event.nativeEvent.layout)}>
                {headerContent}
              </View>
              <View
                onLayout={(event) => measure("content", event.nativeEvent.layout)}
                style={bodyPadding}
              >
                {children}
              </View>
              {footer ? (
                <View
                  onLayout={(event) => measure("footer", event.nativeEvent.layout)}
                  style={styles.footer}
                >
                  {footerContent}
                </View>
              ) : null}
            </SheetCloseContext.Provider>
          </InsideNativeSheet>
        </MeasureFirst>
      ) : null}
      <BottomSheet
        // The grouped page colour, as a system sheet holding a list has: its
        // groups and cards are white on it, with no outline.
        backgroundStyle={{ backgroundColor: mobileColors.background }}
        // No grabber on a gate: nothing but its own buttons closes it.
        handleComponent={gate ? null : undefined}
        enableDynamicSizing={!resizable}
        // The native sheet closes itself on a swipe, scrim tap or Android back and
        // only then reports it, so a guard's Keep editing would leave `visible`
        // true with no sheet on screen. With unsaved changes those exits are off
        // and the close button asks instead, as `FullPageSheet` does.
        enablePanDownToClose={!dismissDisabled && !hasUnsavedChanges}
        index={visible && !measuringFirst ? 0 : -1}
        onClose={() => {
          if (visibleRef.current) onDismiss();
        }}
        snapPoints={snapPoints}
      >
        <InsideNativeSheet>
          <SheetCloseContext.Provider value={closeValue}>
            {/* A sheet sized to its content lays React Native out without a set
            width, so text in a row never wraps. SwiftUI fits a content-sized
            sheet's page to iOS 26's floating sheet, scaled from the screen's
            width and pinned to its leading edge, so the page is the screen's
            width: anything narrower left the difference as a wider right
            margin (measured on iOS 27). A detent sheet passes its own width on. */}
            <BottomSheetView
              style={[
                styles.sheet,
                gate && { paddingBottom: 0 },
                (duoFloating || (!wide && !resizable)) && { width: pageWidth },
                resizable && styles.sheetFill,
                columnPadding,
              ]}
            >
              <View
                {...TAP_CLOSES_KEYBOARD}
                onLayout={(event) => measure("header", event.nativeEvent.layout)}
                style={styles.measured}
              >
                {headerContent}
              </View>
              {scrollable ? (
                // No keyboard insets: the system already ends the sheet's page
                // above the keyboard, and adding them counted it twice, leaving
                // a keyboard's height of blank space to scroll into.
                <BottomSheetScrollView
                  contentContainerStyle={bodyPadding}
                  keyboardDismissMode="on-drag"
                  keyboardShouldPersistTaps="handled"
                  // The sheet's height always counts the indicator's room, so
                  // the keyboard coming and going never resizes it.
                  onContentSizeChange={(width, height) => {
                    setScrollRoom((current) => ({ ...current, content: height }));
                    measure("content", {
                      width,
                      height: height + (footer ? 0 : bottomInset - underIndicator),
                    });
                  }}
                  onLayout={(event: LayoutChangeEvent) => {
                    const { height } = event.nativeEvent.layout;
                    setScrollRoom((current) => ({ ...current, viewport: height }));
                  }}
                  style={[
                    resizable ? styles.scrollFill : { maxHeight: scrollBodyMaxHeight },
                    { marginBottom: -underIndicator },
                  ]}
                >
                  {children}
                </BottomSheetScrollView>
              ) : (
                <View
                  {...TAP_CLOSES_KEYBOARD}
                  onLayout={(event) => measure("content", event.nativeEvent.layout)}
                  style={[styles.body, styles.measured]}
                >
                  {children}
                </View>
              )}
              {footer ? (
                <View
                  onLayout={(event) => measure("footer", event.nativeEvent.layout)}
                  style={[
                    styles.footer,
                    styles.measured,
                    // The line only shows where a list runs on under the buttons.
                    {
                      borderTopColor: scrollsUnderFooter
                        ? mobileColors.borderSubtle
                        : "transparent",
                    },
                    // iOS adds the home indicator's inset under a gate's
                    // detent; its footer runs into that inset so the buttons
                    // sit as far from the sheet's foot as from its sides.
                    gate && { paddingBottom: mobileSpace.xl, marginBottom: -bottomInset },
                  ]}
                >
                  {footerContent}
                </View>
              ) : null}
              {overlay}
            </BottomSheetView>
          </SheetCloseContext.Provider>
        </InsideNativeSheet>
      </BottomSheet>
    </>
  );
}

/**
 * Lays a sheet's parts out off screen, hidden from touch and assistive tech,
 * so the sheet can open at their height. Gives up after a moment, so a sheet
 * whose parts never report a size still opens, at the guessed height.
 */
function MeasureFirst({
  width,
  style,
  onTimeout,
  children,
}: {
  width: number;
  style: ViewStyle | null;
  onTimeout: () => void;
  children: ReactNode;
}) {
  const onTimeoutRef = useRef(onTimeout);
  onTimeoutRef.current = onTimeout;
  useEffect(() => {
    const timer = setTimeout(() => onTimeoutRef.current(), MEASURE_WAIT_MS);
    return () => clearTimeout(timer);
  }, []);
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={[styles.measureFirst, { width }, style]}
    >
      <MeasuringSheetContext.Provider value>{children}</MeasuringSheetContext.Provider>
    </View>
  );
}

type SheetHeaderProps = ComponentProps<typeof DrawnSheetHeader>;

/** A sheet's title bar. Inside a drawn sheet (the app lock) it is the drawn header. */
export function SheetHeader(props: SheetHeaderProps) {
  const inNativeSheet = useContext(NativeSheetContext);
  const close = useSheetClose();
  if (!inNativeSheet) return <DrawnSheetHeader {...props} />;
  return (
    <SheetBar close={close} subtitle={props.subtitle} title={props.title} onBack={props.onBack} />
  );
}

const styles = StyleSheet.create({
  // iOS: the system grabber sits above the bar. Android: the drag handle
  // brings its own space. The system adds the home indicator's inset at the
  // bottom of a sheet sized to its content.
  sheet: {
    paddingTop: IS_IOS ? 0 : mobileSpace.xs,
    paddingBottom: mobileSpace.sm,
  },
  // Sized by a detent, the sheet is a set height and its list takes what the
  // title and footer leave.
  sheetFill: {
    flex: 1,
  },
  scrollFill: {
    flex: 1,
  },
  // A wide screen's sheet opens at a set height before its parts are
  // measured, and there they were squeezed to nothing: the title measured 0
  // and the sheet opened as a strip. Each part keeps its own height, which is
  // the height the sheet then takes.
  measured: {
    flexShrink: 0,
  },
  measureFirst: {
    position: "absolute",
    top: 0,
    left: 0,
    opacity: 0,
  },
  body: {
    paddingHorizontal: mobileSpace.xl,
    paddingBottom: mobileSpace.lg,
    gap: mobileSpace.lg,
  },
  footer: {
    gap: mobileSpace.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: mobileSpace.xl,
    paddingTop: mobileSpace.md,
  },
});
