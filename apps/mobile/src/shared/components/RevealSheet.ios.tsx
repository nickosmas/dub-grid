import { BottomSheet, Group, Host, RNHostView, VStack } from "@expo/ui/swift-ui";
import {
  background,
  presentationBackground,
  presentationDetents,
  presentationDragIndicator,
  type PresentationDetent,
} from "@expo/ui/swift-ui/modifiers";
import { useEffect, useRef, useState } from "react";
import { ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import { useSharedValue, withTiming } from "react-native-reanimated";
import { initialWindowMetrics, useSafeAreaInsets } from "react-native-safe-area-context";
import { useVisibleOutsideAppLock } from "../lib/app-lock";
import { useSheetColors } from "../providers/ThemeModeProvider";
import { mobileSpace } from "../theme/tokens";
import { InsideSheetContext } from "./BottomSheetModal";
import { ButtonSizeContext } from "./Button";
import { SheetCloseContext } from "./sheet-close";
import {
  RevealProgressContext,
  revealProgress,
  revealSheetDetents,
  type RevealSheetProps,
  type RevealSizes,
} from "./reveal-sheet";
import { IOS_GRABBER_SPACE } from "./sheet-open-size";

/** About as long as the system takes between two resting heights. */
const SETTLE_MS = 380;
/** A larger step than a finger makes in a frame: the sheet is settling itself. */
const SETTLE_STEP = 0.15;

/**
 * A sheet that opens at its header and footer and pulls up into its body, as
 * Maps' and Find My's cards do. The footer is a view of its own to SwiftUI,
 * which holds it to the sheet's foot as the sheet moves; laid out with the
 * rest by React Native, it dropped off the screen and slid back in. The body
 * keeps its full height, so the footer uncovers it rather than reflowing it.
 */
export function RevealSheet({
  visible: requested,
  onDismiss,
  open,
  onOpenChange,
  header,
  body,
  footer,
}: RevealSheetProps) {
  const visible = useVisibleOutsideAppLock(requested);
  const mobileColors = useSheetColors();
  const { width, height: windowHeight } = useWindowDimensions();
  const { top: topInset } = useSafeAreaInsets();
  // The window's own: a tab screen's insets count the tab bar, which a sheet covers.
  const bottomInset = initialWindowMetrics?.insets.bottom ?? 0;
  const [sizes, setSizes] = useState<RevealSizes>({ header: 0, body: 0, footer: 0 });
  const [openBodyHeight, setOpenBodyHeight] = useState(0);
  const [sheetWidth, setSheetWidth] = useState(width);
  const progress = useSharedValue(0);
  // What shows under the header at rest (the foot's gap, the home indicator),
  // which is not pulled up. It presents at rest, so the least room seen is that.
  const restRoom = useRef<number | null>(null);
  // The system reports a dismissal the caller made by hiding it as well.
  const visibleRef = useRef(visible);
  visibleRef.current = visible;

  // iOS lays parts out at nothing for a moment as it presents them.
  const measure = (part: keyof RevealSizes, value: number) => {
    const rounded = Math.ceil(value);
    if (rounded === 0) return;
    setSizes((current) => (current[part] === rounded ? current : { ...current, [part]: rounded }));
  };
  const shown = {
    header: sizes.header,
    body: body ? sizes.body : 0,
    footer: footer ? sizes.footer : 0,
  };
  const {
    snapPoints,
    bodyHeight: detentBodyHeight,
    rise,
  } = revealSheetDetents({
    sizes: shown,
    topInset,
    bottomInset,
    windowHeight,
  });
  const bodyHeight = Math.min(Math.max(detentBodyHeight, openBodyHeight), shown.body);
  const detents = snapPoints.map((point): PresentationDetent =>
    point === "full" ? "large" : { height: point },
  );
  const restsAtFull = snapPoints[0] === "full";
  const selection = detents[open && detents.length > 1 ? 1 : 0];

  // It presents at its measured height, never at a guess it then corrects.
  const [presented, setPresented] = useState(false);
  const measured = shown.header > 0 && (!footer || shown.footer > 0);
  useEffect(() => {
    if (!visible) restRoom.current = null;
    if (!visible) setPresented(false);
    else if (measured) setPresented(true);
  }, [visible, measured]);

  const followSheet = (sheetHeight: number) => {
    const room = sheetHeight - IOS_GRABBER_SPACE - shown.header;
    if (room < 0 || shown.header === 0) return;
    restRoom.current = Math.min(restRoom.current ?? room, room);
    if (room > openBodyHeight) setOpenBodyHeight(Math.floor(room));
    const pulled = room - restRoom.current;
    const next = revealProgress({ pulled, rise });
    progress.value =
      Math.abs(next - progress.value) > SETTLE_STEP
        ? withTiming(next, { duration: SETTLE_MS })
        : next;
  };

  const headerPart = (
    <View
      style={styles.header}
      onLayout={(event) => measure("header", event.nativeEvent.layout.height)}
    >
      {header}
    </View>
  );
  // With no actions, the foot is still a part of its own: laid out with the
  // header, the body showed its first row through the space under it at rest.
  const footerPart = footer ? (
    <View
      style={[styles.footer, { borderTopColor: mobileColors.borderSubtle }]}
      onLayout={(event) => measure("footer", event.nativeEvent.layout.height)}
    >
      <ButtonSizeContext.Provider value="lg">{footer}</ButtonSizeContext.Provider>
    </View>
  ) : (
    <View style={styles.footerSpace} />
  );

  return (
    <RevealProgressContext.Provider value={progress}>
      <InsideSheetContext.Provider value>
        <SheetCloseContext.Provider value={{ onClose: onDismiss, disabled: false, label: "Close" }}>
          {visible && !measured ? (
            <View
              accessibilityElementsHidden
              pointerEvents="none"
              style={[styles.measureFirst, { width }]}
            >
              {headerPart}
              {footerPart}
            </View>
          ) : null}
          <Host pointerEvents="none" style={[styles.host, { width }]}>
            <BottomSheet
              isPresented={presented}
              onDismiss={() => {
                if (visibleRef.current) onDismiss();
              }}
              onIsPresentedChange={setPresented}
            >
              <Group
                modifiers={[
                  presentationDetents(detents, {
                    selection,
                    onSelectionChange: (detent) =>
                      onOpenChange(detents.length > 1 && sameDetent(detent, detents[1])),
                  }),
                  presentationDragIndicator("visible"),
                  presentationBackground(mobileColors.background),
                ]}
              >
                <VStack spacing={0}>
                  <RNHostView>
                    <View
                      style={styles.sheet}
                      onLayout={(event) => {
                        const { width: layoutWidth, height } = event.nativeEvent.layout;
                        if (layoutWidth > 0) setSheetWidth(layoutWidth);
                        followSheet(height);
                      }}
                    >
                      {restsAtFull ? (
                        // Too tall to rest lower, at large text on a small phone,
                        // so all of it scrolls.
                        <ScrollView style={styles.fill}>
                          {headerPart}
                          {body}
                        </ScrollView>
                      ) : (
                        <>
                          {headerPart}
                          {body ? (
                            <ScrollView
                              accessibilityElementsHidden={!open}
                              style={[styles.body, { height: bodyHeight }]}
                              onContentSizeChange={(_width, height) => measure("body", height)}
                            >
                              {body}
                            </ScrollView>
                          ) : null}
                        </>
                      )}
                    </View>
                  </RNHostView>
                  {/* The fill runs on to the sheet's edge, so the body never shows
                    under the home indicator. */}
                  <Group modifiers={[background(mobileColors.background)]}>
                    <RNHostView matchContents={{ vertical: true }}>
                      {/* Without a width from the first layout, its buttons size to their labels. */}
                      <View style={{ width: sheetWidth }}>{footerPart}</View>
                    </RNHostView>
                  </Group>
                </VStack>
              </Group>
            </BottomSheet>
          </Host>
        </SheetCloseContext.Provider>
      </InsideSheetContext.Provider>
    </RevealProgressContext.Provider>
  );
}

function sameDetent(left: PresentationDetent, right: PresentationDetent | undefined): boolean {
  if (typeof left === "string" || typeof right === "string") return left === right;
  return "height" in left && right != null && "height" in right && left.height === right.height;
}

const styles = StyleSheet.create({
  host: { position: "absolute" },
  measureFirst: { position: "absolute", left: 0, top: 0, opacity: 0 },
  sheet: { flexGrow: 1, height: 0, paddingTop: IOS_GRABBER_SPACE },
  header: { flexShrink: 0, paddingHorizontal: mobileSpace.xl },
  fill: { flex: 1 },
  body: { flexGrow: 0, flexShrink: 0 },
  // The room revealSheetDetents leaves under a header with no footer.
  footerSpace: { height: mobileSpace.lg },
  footer: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: mobileSpace.xl,
    paddingTop: mobileSpace.md,
  },
});
