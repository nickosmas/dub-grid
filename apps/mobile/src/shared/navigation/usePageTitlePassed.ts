import { useState } from "react";
import {
  Platform,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/** iOS's compact bar, which the page rests under and scrolls beneath. */
const IOS_BAR_HEIGHT = 44;

/**
 * Whether a title drawn on the page has scrolled away under the bar, which is
 * when the bar takes the name over. `onTitleLayout` belongs on a view that
 * starts at the page's top and ends with the title.
 */
export function usePageTitlePassed() {
  const insets = useSafeAreaInsets();
  const [passed, setPassed] = useState(false);
  const [titleBottom, setTitleBottom] = useState<number | null>(null);
  // iOS rests the page at minus the bar's height; Android starts it below the bar.
  const restOffset = Platform.OS === "ios" ? -(insets.top + IOS_BAR_HEIGHT) : 0;

  const onTitleLayout = (event: LayoutChangeEvent) => {
    const { y, height } = event.nativeEvent.layout;
    setTitleBottom(y + height);
  };
  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (titleBottom === null) return;
    const next = event.nativeEvent.contentOffset.y - restOffset >= titleBottom;
    setPassed((current) => (current === next ? current : next));
  };
  return { passed, onScroll, onTitleLayout };
}
