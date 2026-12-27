import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Modal, Platform, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { registerModalPresentation } from "../lib/modal-presentation";
import { useSheetColors } from "../providers/ThemeModeProvider";
import { mobileSpace, type MobileColors } from "../theme/tokens";
import { InsideSheetContext } from "./BottomSheetModal";
import { ButtonSizeContext } from "./Button";
import { SheetBar } from "./SheetBar";
import { AppLockOverlay } from "./AppLockSurface";
import { useAppLockSurface } from "../lib/app-lock";
import { useSideColumnPadding } from "./useSideColumnPadding";

// iOS presents a page sheet below the status bar; Android's full-screen
// modal covers it, so its bar pads past the inset.
const SHEET_COVERS_STATUS_BAR = Platform.OS !== "ios";

/**
 * A task that needs the whole page: the platform's card-style sheet.
 *
 * `BottomSheetModal` is for a short choice; a task that scrolls through
 * weeks and lists of teammates was squeezed into it and read as a popup that
 * had grown too big. This is the other surface: on iOS a `pageSheet` that
 * slides up over the tab bar, shows the page behind it receding, and
 * dismisses with the system's own downward swipe; on Android a full-screen
 * slide. It has a real header with a Close button, so the way out is always
 * on screen, and the same `onDismiss` funnel as the bottom sheet, so an
 * unsaved-changes guard can veto every exit the same way.
 *
 * The swipe is the system's, and UIKit decides whether it completes. While
 * the sheet is clean it may: the card leaves, `onRequestClose` fires, and the
 * caller drops `visible`. With unsaved changes the swipe is refused, so the
 * card bounces back and UIKit reports the attempt through the same
 * `onRequestClose`; the guard then raises its discard question inside the
 * still-presented card via `overlay`. Neither path re-presents the Modal:
 * remounting a live card here made UIKit refuse the replacement ("already
 * presenting") and the sheet vanished with its state still open.
 *
 * Registers as a task `sheet`, so it obeys the one-task-sheet rule and a
 * confirmation may still sit on top of it.
 *
 * Back sits at the left on a later step, the X at the right always closes the
 * whole task, and the actions are full-width buttons at the foot.
 */
export function FullPageSheet({
  visible,
  onDismiss,
  title,
  subtitle,
  dismissDisabled = false,
  hasUnsavedChanges = false,
  onBack,
  footer,
  overlay,
  children,
}: {
  visible: boolean;
  /** Every exit (Close, the swipe, Android back) comes through here. */
  onDismiss: () => void;
  title: string;
  subtitle?: string;
  /** A request in flight: Close disables and the swipe is refused. */
  dismissDisabled?: boolean;
  /**
   * The system swipe is refused while true, so the guard's discard question
   * can be raised over a card that is still on screen.
   */
  hasUnsavedChanges?: boolean;
  /** Returns to the step before; the X still closes the whole task. */
  onBack?: () => void;
  footer?: ReactNode;
  /**
   * Drawn over the whole card, header and footer included: a confirmation
   * raised from inside the sheet. It cannot be a Modal of its own, because
   * UIKit will not present a second controller while the page sheet is up.
   */
  overlay?: ReactNode;
  children: ReactNode;
}) {
  const mobileColors = useSheetColors();
  const insets = useSafeAreaInsets();
  const styles = useMemo(
    () => createStyles(mobileColors, insets.top, insets.bottom),
    [mobileColors, insets.top, insets.bottom],
  );

  const columnPadding = useSideColumnPadding();

  const titleRef = useRef(title);
  titleRef.current = title;
  useEffect(() => {
    if (!visible) return;
    return registerModalPresentation("sheet", titleRef.current);
  }, [visible]);

  const lockEngaged = useAppLockSurface().engaged;
  const handleDismiss = () => {
    if (dismissDisabled || lockEngaged) return;
    onDismiss();
  };

  const [scrollRoom, setScrollRoom] = useState({ content: 0, viewport: 0 });
  const scrollsUnderFooter = scrollRoom.content > scrollRoom.viewport + 1;

  return (
    <Modal
      allowSwipeDismissal={!dismissDisabled && !hasUnsavedChanges && !lockEngaged}
      animationType="slide"
      navigationBarTranslucent
      onRequestClose={handleDismiss}
      presentationStyle={SHEET_COVERS_STATUS_BAR ? "fullScreen" : "pageSheet"}
      statusBarTranslucent
      visible={visible}
    >
      <InsideSheetContext.Provider value>
        <View style={[styles.root, columnPadding]}>
          <SheetBar
            close={{ onClose: handleDismiss, disabled: dismissDisabled, label: "Close" }}
            style={styles.bar}
            subtitle={subtitle}
            title={title}
            onBack={onBack}
          />
          <ScrollView
            contentContainerStyle={[styles.body, footer ? styles.bodyWithFooter : null]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            style={styles.scroll}
            onContentSizeChange={(_width, content) =>
              setScrollRoom((current) => ({ ...current, content }))
            }
            onLayout={(event) => {
              const viewport = event.nativeEvent.layout.height;
              setScrollRoom((current) => ({ ...current, viewport }));
            }}
          >
            {children}
          </ScrollView>
          {footer ? (
            <View style={[styles.footer, !scrollsUnderFooter && { borderTopColor: "transparent" }]}>
              <ButtonSizeContext.Provider value="lg">{footer}</ButtonSizeContext.Provider>
            </View>
          ) : null}
          {overlay}
          <AppLockOverlay />
        </View>
      </InsideSheetContext.Provider>
    </Modal>
  );
}

const createStyles = (mobileColors: MobileColors, topInset: number, bottomInset: number) =>
  StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: mobileColors.background,
    },
    // A pageSheet already sits below the status bar; on Android the modal is
    // its own window and takes the inset itself.
    bar: {
      paddingTop: SHEET_COVERS_STATUS_BAR ? topInset + mobileSpace.sm : mobileSpace.md,
    },
    scroll: {
      flex: 1,
    },
    body: {
      paddingHorizontal: mobileSpace.xl,
      paddingBottom: mobileSpace["2xl"] + bottomInset,
      gap: mobileSpace.lg,
    },
    bodyWithFooter: {
      paddingBottom: mobileSpace.lg,
    },
    footer: {
      gap: mobileSpace.md,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: mobileColors.borderSubtle,
      paddingHorizontal: mobileSpace.xl,
      paddingTop: mobileSpace.md,
      paddingBottom: Math.max(bottomInset, mobileSpace.lg),
    },
  });
