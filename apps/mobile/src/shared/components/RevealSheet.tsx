import { useEffect, useState } from "react";
import { ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { mobileSpace } from "../theme/tokens";
import { BottomSheetModal } from "./BottomSheetModal";
import { RevealProgressContext, type RevealSheetProps } from "./reveal-sheet";

const REVEAL_MS = 320;
const BODY_MAX_SHARE = 0.5;

/**
 * A sheet that opens at its header and footer and grows upwards into its body.
 * Material's sheet has no resting height of its own, so on Android the body
 * opens inside a sheet sized to its content; iOS has its own detents.
 */
export function RevealSheet({
  visible,
  onDismiss,
  open,
  header,
  body,
  footer,
  accessibilityLabel,
}: RevealSheetProps) {
  const { height: windowHeight } = useWindowDimensions();
  const [bodyHeight, setBodyHeight] = useState(0);
  const height = Math.min(bodyHeight, windowHeight * BODY_MAX_SHARE);
  const progress = useSharedValue(open ? 1 : 0);
  useEffect(() => {
    progress.value = withTiming(open ? 1 : 0, { duration: REVEAL_MS });
  }, [open, progress]);
  const bodyStyle = useAnimatedStyle(() => ({ height: height * progress.value }), [height]);

  return (
    <BottomSheetModal
      accessibilityLabel={accessibilityLabel}
      footer={footer}
      header={
        <RevealProgressContext.Provider value={progress}>
          <View style={styles.header}>{header}</View>
        </RevealProgressContext.Provider>
      }
      visible={visible}
      onDismiss={onDismiss}
    >
      {body ? (
        <Animated.View
          accessibilityElementsHidden={!open}
          importantForAccessibility={open ? "auto" : "no-hide-descendants"}
          style={[styles.body, bodyStyle]}
        >
          <ScrollView
            nestedScrollEnabled
            style={{ height }}
            onContentSizeChange={(_width, next) => setBodyHeight(Math.ceil(next))}
          >
            {body}
          </ScrollView>
        </Animated.View>
      ) : null}
    </BottomSheetModal>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: mobileSpace.xl },
  // The body pads its own rows, so it runs to the sheet's edges.
  body: { marginHorizontal: -mobileSpace.xl, overflow: "hidden" },
});
