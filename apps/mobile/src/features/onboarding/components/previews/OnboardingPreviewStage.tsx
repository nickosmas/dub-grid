import { useContext, useState, type ReactNode } from "react";
import {
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
} from "react-native";
import { mobileSpace } from "../../../../shared/theme/tokens";
import { PreviewWidthContext } from "./preview-ground";

// How far a card's shadow reaches past it. iOS blurs a shadow to about twice
// its radius, so the hero card (28pt radius, 14pt down) still shows some
// 40pt above itself and the open-shift card (12pt, 4pt down) some 20pt. The
// scroll view clips to its frame whatever `overflow` says, so the frame is
// grown by this much above and the content padded by it on both ends, and
// the shadow lands inside the frame instead of ending on a hard line.
export const SHADOW_BLEED = mobileSpace["5xl"];

/**
 * The cards are set back to this, so they read as a picture of the app rather
 * than buttons to press.
 */
export const PREVIEW_STAGE_SCALE = 0.9;

/**
 * How far the stage shrinks its content: to `PREVIEW_STAGE_SCALE` while the
 * card and its shadow fit, otherwise just enough that they do. Unmeasured is
 * treated as fitting, so a stage never shrinks further on a guess.
 */
export function getPreviewStageScale(
  availableHeight: number | null,
  contentHeight: number | null,
): number {
  if (availableHeight == null || contentHeight == null || contentHeight <= 0) {
    return PREVIEW_STAGE_SCALE;
  }
  return Math.min(PREVIEW_STAGE_SCALE, Math.max(0, availableHeight - SHADOW_BLEED) / contentHeight);
}

/**
 * The slide's own screen, live: the children are the real components of the
 * screen the slide is about, laid out at the device's width with the app's
 * own gutter, set back to 90% and centred between the words and the dots.
 * When the slide is too short for them, as on a small phone, the stage
 * shrinks further so the view is never cut off mid-card.
 *
 * Nothing here is pressable or announced: the stage sits inside the
 * onboarding pager, and the slide's own title and body carry the meaning.
 */
export function OnboardingPreviewStage({ children }: { children: ReactNode }) {
  const window = useWindowDimensions();
  const windowWidth = useContext(PreviewWidthContext) ?? window.width;
  const [availableHeight, setAvailableHeight] = useState<number | null>(null);
  const [contentHeight, setContentHeight] = useState<number | null>(null);
  const scale = getPreviewStageScale(availableHeight, contentHeight);

  const handleStageLayout = (event: LayoutChangeEvent) => {
    setAvailableHeight(event.nativeEvent.layout.height);
  };
  const handleContentLayout = (event: LayoutChangeEvent) => {
    setContentHeight(event.nativeEvent.layout.height);
  };

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      onLayout={handleStageLayout}
      // Wider than the copy's measure on purpose: the view spans the screen
      // as it does in the app, so `alignSelf: center` lets it overflow the
      // slide's padding evenly on both sides.
      style={[styles.stage, { width: windowWidth }]}
    >
      {/* A scroll view like the real screens', not a plain column: a column
          of bounded height is measured "at most", which collapses a
          flex-basis-0 text such as the open-shift title. */}
      <ScrollView
        contentContainerStyle={styles.scrollerContent}
        scrollEnabled={false}
        showsVerticalScrollIndicator={false}
        style={styles.scroller}
      >
        {/* Holds the scaled height, so the centring sees the cards as drawn;
            the cards themselves keep their real layout and overflow it evenly. */}
        <View
          style={[
            styles.scaledBox,
            contentHeight == null ? null : { height: contentHeight * scale },
          ]}
        >
          <View
            onLayout={handleContentLayout}
            style={[
              styles.content,
              // Hidden until measured, so a stage that has to shrink never
              // paints one frame at full size first.
              availableHeight == null || contentHeight == null ? styles.unmeasured : null,
              { transform: [{ scale }] },
            ]}
          >
            {children}
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  // No clip of its own: the page clips at the screen's edge, and a clip
  // here would cut the card's shadow flat at the stage's top.
  stage: {
    flex: 1,
    alignSelf: "center",
  },
  // Grown by the bleed at both ends, so the content area is the stage itself
  // and the cards centre on it.
  scroller: {
    flex: 1,
    marginVertical: -SHADOW_BLEED,
  },
  scrollerContent: {
    flexGrow: 1,
    justifyContent: "center",
    paddingVertical: SHADOW_BLEED,
  },
  scaledBox: {
    justifyContent: "center",
  },
  content: {
    flexShrink: 0,
    transformOrigin: "center",
  },
  unmeasured: {
    opacity: 0,
  },
});
