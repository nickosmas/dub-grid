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
  useWindowDimensions,
} from "react-native";
import BottomSheet, {
  BottomSheetScrollView,
  BottomSheetView,
} from "@expo/ui/community/bottom-sheet";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useMobileColors, useSheetColors } from "../providers/ThemeModeProvider";
import { mobileSpace } from "../theme/tokens";
import { AppText } from "./AppText";
import { ChromeIconButton } from "./ChromeIconButton";
import { ICON_CONTROL_SIZE } from "./icon-control-style";
import { liftSheetActions, type ButtonProps, type LiftedActions } from "./sheet-bar-actions";
import {
  isFoldingPhone,
  isSheetMeasurement,
  sheetOpenSize,
  type SheetSizes,
} from "./sheet-open-size";
import { BarAction } from "./SheetBarAction";
import {
  BottomSheetModal as DrawnBottomSheetModal,
  InsideSheetContext,
  MeasuringSheetContext,
  SheetHeader as DrawnSheetHeader,
  type BottomSheetModalProps,
} from "./BottomSheetModalDrawn";
import { AppIcon } from "./AppIcon";
import { TAP_CLOSES_KEYBOARD } from "./keyboard-dismiss";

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
/** The narrowest regular-width screen, an iPad mini held tall. */
const WIDE_SHEET_MIN_WIDTH = 744;
/** iOS 26 floats a sheet that isn't full height above the screen's foot. */
const IOS_FLOATING_SHEETS = IS_IOS && Number.parseInt(String(Platform.Version), 10) >= 26;
/** How far the iPhone Duo's floating sheet stands in from each side (measured on iOS 27). */
const DUO_SHEET_INSET = 8;

type SheetClose = {
  onClose: () => void;
  disabled: boolean;
  label: string;
  /** The footer's primary action, drawn in the bar's trailing slot. */
  primary?: ButtonProps;
  /** A second action that isn't a cancel, such as Clear all. */
  secondary?: ButtonProps;
  /**
   * Swipe, scrim and back are off for unsaved changes, so Android, whose
   * sheets otherwise have no close button, needs one to leave by.
   */
  needsCloseButton: boolean;
  /** A gate is answered with its own buttons, so it draws no close button. */
  gate: boolean;
};

/** Set inside a native sheet, so its header draws the platform's own bar. */
const SheetCloseContext = createContext<SheetClose | null>(null);

/**
 * The platform's own sheet: SwiftUI's sheet on iOS (the grabber, detents,
 * Liquid Glass on iOS 26) and Material 3's ModalBottomSheet on Android,
 * closed by a swipe down or the scrim. On iOS a gate (consent, terms) is the
 * native sheet too, with no grabber or close button and its answers kept at
 * its foot. The app lock, which must hide what is behind it, keeps the drawn
 * sheet, whose cover backdrop a native sheet can't give, and so do Android's
 * gates.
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
  const scrollBodyMaxHeight =
    keyboardHeight > 0
      ? Math.max(MIN_SCROLL_BODY, windowHeight - keyboardHeight - SHEET_CHROME_ALLOWANCE)
      : windowHeight * SCROLL_BODY_MAX_SHARE;
  // The native sheet reports every dismissal, including one the caller made by
  // hiding it; only a dismissal while it should be showing is the person's.
  const visibleRef = useRef(props.visible);
  visibleRef.current = props.visible;
  const [sizes, setSizes] = useState<SheetSizes>({ header: 0, content: 0, footer: 0 });
  const measure = (part: keyof SheetSizes, size: { width: number; height: number }) => {
    if (!isSheetMeasurement({ wide, windowWidth, width: size.width })) return;
    const rounded = Math.ceil(size.height);
    setSizes((current) => (current[part] === rounded ? current : { ...current, [part]: rounded }));
  };
  const androidResizableRef = useRef<boolean | null>(null);
  const [measureTimedOut, setMeasureTimedOut] = useState(false);

  const gate = props.presentationKind === "gate";
  if (props.backdrop === "cover" || (gate && !IS_IOS)) {
    return <DrawnBottomSheetModal {...props} />;
  }

  const {
    visible,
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

  const lifted: LiftedActions = gate ? { rest: footer } : liftSheetActions(footer);
  const barFooter = lifted.primary ? lifted.rest : footer;
  const { overflows, resizable, snapPoints } = sheetOpenSize({
    isIos: IS_IOS,
    floating: IOS_FLOATING_SHEETS,
    sizes,
    hasBarFooter: Boolean(barFooter),
    bottomInset,
    topInset,
    windowHeight,
    scrollable,
    expandable,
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
  // A detent sheet's content only lays out once it is presented, so its first
  // open guessed a height and corrected it mid-presentation, and iOS restarted
  // the slide: it showed, vanished and showed again. The first open lays out a
  // hidden copy first and presents at the measured height. A wide screen's
  // form sheet has a width only the sheet knows, so it keeps the guess.
  const measuringFirst =
    visible && IS_IOS && resizable && !wide && sizes.content === 0 && !measureTimedOut;

  const closeValue: SheetClose = {
    onClose: lifted.onCancel ? () => void lifted.onCancel?.(undefined as never) : onDismiss,
    disabled: dismissDisabled,
    label: props.accessibilityLabel ?? "Close",
    primary: lifted.primary,
    secondary: lifted.secondary,
    needsCloseButton: hasUnsavedChanges,
    gate,
  };
  const headerContent = header ?? (IS_IOS || lifted.primary ? <SheetHeader title="" /> : null);
  // With nothing below it, the list runs on under the home indicator, as a
  // system sheet's does, rather than stopping on a hard line above the
  // system's bottom inset. The iOS keyboard covers the indicator and the sheet
  // already stops above it, so the list then ends there too.
  const underIndicator = barFooter || (IS_IOS && keyboardHeight > 0) ? 0 : bottomInset;
  const bodyPadding = [
    styles.body,
    !barFooter && { paddingBottom: underIndicator + mobileSpace.lg },
  ];

  return (
    <>
      {measuringFirst ? (
        <MeasureFirst onTimeout={() => setMeasureTimedOut(true)} width={pageWidth}>
          <InsideSheetContext.Provider value>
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
              {barFooter ? (
                <View
                  onLayout={(event) => measure("footer", event.nativeEvent.layout)}
                  style={styles.footer}
                >
                  {barFooter}
                </View>
              ) : null}
            </SheetCloseContext.Provider>
          </InsideSheetContext.Provider>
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
        // and the close button and Cancel ask instead, as `FullPageSheet` does.
        enablePanDownToClose={!dismissDisabled && !hasUnsavedChanges}
        index={visible && !measuringFirst ? 0 : -1}
        onClose={() => {
          if (visibleRef.current) onDismiss();
        }}
        snapPoints={snapPoints}
      >
        <InsideSheetContext.Provider value>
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
                  onContentSizeChange={(width, height) =>
                    measure("content", {
                      width,
                      height: height + (barFooter ? 0 : bottomInset - underIndicator),
                    })
                  }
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
              {barFooter ? (
                <View
                  onLayout={(event) => measure("footer", event.nativeEvent.layout)}
                  style={[
                    styles.footer,
                    styles.measured,
                    { borderTopColor: mobileColors.borderSubtle },
                    // iOS adds the home indicator's inset under a gate's
                    // detent; its footer runs into that inset so the buttons
                    // sit as far from the sheet's foot as from its sides.
                    gate && { paddingBottom: mobileSpace.xl, marginBottom: -bottomInset },
                  ]}
                >
                  {barFooter}
                </View>
              ) : null}
              {overlay}
            </BottomSheetView>
          </SheetCloseContext.Provider>
        </InsideSheetContext.Provider>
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
  onTimeout,
  children,
}: {
  width: number;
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
      style={[styles.measureFirst, { width }]}
    >
      <MeasuringSheetContext.Provider value>{children}</MeasuringSheetContext.Provider>
    </View>
  );
}

type SheetHeaderProps = ComponentProps<typeof DrawnSheetHeader>;

const SUBTITLE_IN_BAR_MAX = 32;
/**
 * A sheet's title in the platform's own form. iOS puts it in a bar under the
 * grabber: the close button on the leading edge, the title centered with its
 * subtitle under it, and the sheet's action as a tinted glass capsule on the
 * trailing edge (Human Interface Guidelines, Sheets). Material 3 sets the
 * title left-aligned under the drag handle with the action as a text button
 * at the end, and no close button, since a swipe, the scrim and Back close the
 * sheet, except while unsaved changes turn those off. Outside a native sheet
 * (the app lock) it is the drawn header.
 */
export function SheetHeader(props: SheetHeaderProps) {
  const close = useContext(SheetCloseContext);
  if (!close) return <DrawnSheetHeader {...props} />;
  if (IS_IOS) return <IosSheetBar subtitle={props.subtitle} title={props.title} />;
  return (
    <View style={styles.materialHeader}>
      {close.needsCloseButton ? <MaterialCloseButton close={close} /> : null}
      <View style={styles.materialTitles}>
        {props.title ? (
          <AppText allowFontScaling={false} numberOfLines={2} variant="screenTitle">
            {props.title}
          </AppText>
        ) : null}
        {props.subtitle ? (
          <AppText tone="secondary" variant="body">
            {props.subtitle}
          </AppText>
        ) : null}
      </View>
      {close.secondary ? <BarAction action={close.secondary} kind="secondary" /> : null}
      {close.primary ? (
        <BarAction action={close.primary} kind="primary" title={props.title} />
      ) : null}
    </View>
  );
}

function MaterialCloseButton({ close }: { close: SheetClose }) {
  const mobileColors = useMobileColors();
  return (
    <ChromeIconButton
      accessibilityLabel={close.label}
      disabled={close.disabled}
      onPress={close.onClose}
    >
      <AppIcon
        color={close.disabled ? mobileColors.textSubtle : mobileColors.textPrimary}
        name="close"
        size={22}
      />
    </ChromeIconButton>
  );
}

function IosSheetBar({ title, subtitle }: { title?: string; subtitle?: string }) {
  const mobileColors = useMobileColors();
  const close = useContext(SheetCloseContext);
  // Both sides take the wider one's width, so the title sits on the sheet's
  // centre line however long the action's label is.
  const [sideWidths, setSideWidths] = useState({ leading: 0, trailing: 0 });
  const sideWidth = Math.max(sideWidths.leading, sideWidths.trailing);
  // A short caption, such as a count, sits under the title in the bar; a
  // sentence reads at full width under it instead.
  const subtitleFitsBar = (subtitle?.length ?? 0) <= SUBTITLE_IN_BAR_MAX;
  const measure = (side: "leading" | "trailing") => (event: LayoutChangeEvent) => {
    const width = Math.ceil(event.nativeEvent.layout.width);
    setSideWidths((current) => (current[side] === width ? current : { ...current, [side]: width }));
  };

  return (
    <View style={styles.iosHeader}>
      <View style={styles.iosBar}>
        <View style={[styles.iosSide, styles.iosLeading, { minWidth: sideWidth }]}>
          <View onLayout={measure("leading")} style={styles.iosSideContent}>
            {close?.secondary ? (
              <BarAction action={close.secondary} kind="secondary" />
            ) : close && !close.gate ? (
              <ChromeIconButton
                accessibilityLabel={close.label}
                onPress={close.disabled ? () => undefined : close.onClose}
              >
                <AppIcon
                  color={close.disabled ? mobileColors.textSubtle : mobileColors.textPrimary}
                  name="close"
                  size={22}
                />
              </ChromeIconButton>
            ) : null}
          </View>
        </View>
        <View style={styles.iosTitles}>
          {title ? (
            <AppText
              accessibilityRole="header"
              align="center"
              allowFontScaling={false}
              numberOfLines={2}
              variant="cardTitle"
            >
              {title}
            </AppText>
          ) : null}
          {subtitle && subtitleFitsBar ? (
            <AppText align="center" numberOfLines={2} tone="secondary" variant="meta">
              {subtitle}
            </AppText>
          ) : null}
        </View>
        <View style={[styles.iosSide, styles.iosTrailing, { minWidth: sideWidth }]}>
          <View onLayout={measure("trailing")} style={styles.iosSideContent}>
            {close?.primary ? (
              <BarAction action={close.primary} kind="primary" title={title} />
            ) : null}
          </View>
        </View>
      </View>
      {subtitle && !subtitleFitsBar ? (
        <AppText align="center" tone="secondary" variant="body">
          {subtitle}
        </AppText>
      ) : null}
    </View>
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
  // Equal leading and trailing columns keep the title on the sheet's centre
  // line whatever the two sides hold.
  iosHeader: {
    gap: mobileSpace.sm,
    paddingHorizontal: mobileSpace.lg,
    paddingBottom: mobileSpace.md,
  },
  iosBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: mobileSpace.sm,
    minHeight: ICON_CONTROL_SIZE + mobileSpace.sm,
  },
  iosSide: {
    flexDirection: "row",
  },
  iosSideContent: {
    flexDirection: "row",
  },
  iosLeading: {
    justifyContent: "flex-start",
  },
  iosTrailing: {
    justifyContent: "flex-end",
  },
  iosTitles: {
    flex: 1,
    alignItems: "center",
  },
  materialHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: mobileSpace.sm,
    paddingHorizontal: mobileSpace.xl,
    paddingBottom: mobileSpace.md,
  },
  materialTitles: {
    flex: 1,
    gap: mobileSpace.xs,
  },
  body: {
    paddingHorizontal: mobileSpace.xl,
    paddingBottom: mobileSpace.lg,
    gap: mobileSpace.lg,
  },
  footer: {
    gap: mobileSpace.md,
    borderTopWidth: 1,
    paddingHorizontal: mobileSpace.xl,
    paddingTop: mobileSpace.md,
  },
});
