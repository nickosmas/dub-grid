import { useEffect, useState } from "react";
import { AccessibilityInfo } from "react-native";

/** Whether the phone asks for no see-through surfaces. iOS only: Android has no such setting. */
export function useReduceTransparency(): boolean {
  const [isReduced, setIsReduced] = useState(false);
  useEffect(() => {
    let isGone = false;
    AccessibilityInfo.isReduceTransparencyEnabled?.().then(
      (next) => {
        if (!isGone) setIsReduced(next);
      },
      () => {},
    );
    const listener = AccessibilityInfo.addEventListener?.(
      "reduceTransparencyChanged",
      setIsReduced,
    );
    return () => {
      isGone = true;
      listener?.remove();
    };
  }, []);
  return isReduced;
}
