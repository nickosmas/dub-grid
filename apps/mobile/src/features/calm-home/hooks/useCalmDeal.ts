import { useIsFocused } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { takeDeal } from "../lib/deal";

/**
 * Which picture Home shows: the next one each time Home opens, from the app's
 * start, from the background or from another tab, never on a timer.
 */
export function useCalmDeal(): number {
  const focused = useIsFocused();
  const [deal, setDeal] = useState(() => takeDeal());
  const wasFocused = useRef(focused);

  useEffect(() => {
    if (focused && !wasFocused.current) setDeal(takeDeal());
    wasFocused.current = focused;
  }, [focused]);

  useEffect(() => {
    let last = AppState.currentState;
    const subscription = AppState.addEventListener("change", (state) => {
      // Face ID and the notification shade pass through "inactive" alone.
      if (state === "active" && last === "background" && wasFocused.current) setDeal(takeDeal());
      last = state;
    });
    return () => subscription.remove();
  }, []);

  return deal;
}
