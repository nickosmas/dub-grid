import { useCallback, useState } from "react";
import {
  useWindowDimensions,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";

/** Whether the page has scrolled past the calm Home's picture, whose sky the status bar sits on. */
export function useCalmScroll() {
  const { height } = useWindowDimensions();
  const [isPastPicture, setPastPicture] = useState(false);
  const onScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) =>
      setPastPicture(event.nativeEvent.contentOffset.y > height * 0.75),
    [height],
  );
  return { isPastPicture, onScroll };
}
