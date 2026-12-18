import { useIsFocused } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { takeDeal } from "../lib/deal";

/**
 * Longer than a pushed page takes to slide over Home, so the picture changes
 * only once Home is out of sight.
 */
export const OUT_OF_SIGHT_MS = 600;

/**
 * Which picture Home shows: the next one each time Home opens, from the app's
 * start, from the background or from another tab, never on a timer.
 *
 * The next picture is dealt as Home goes out of sight, not as it comes back,
 * so it is drawn while hidden and is already there on return (owner,
 * 2026-12-11). Dealt on return, it swapped in over the old one in view.
 */
export function useCalmDeal(): number {
  const focused = useIsFocused();
  const [deal, setDeal] = useState(() => takeDeal());
  const wasFocused = useRef(focused);

  useEffect(() => {
    const left = wasFocused.current && !focused;
    wasFocused.current = focused;
    if (!left) return;
    // Back before it was out of sight, Home keeps the picture it showed.
    const timer = setTimeout(() => setDeal(takeDeal()), OUT_OF_SIGHT_MS);
    return () => clearTimeout(timer);
  }, [focused]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      // Face ID and the notification shade pass through "inactive" alone.
      if (state === "background" && wasFocused.current) setDeal(takeDeal());
    });
    return () => subscription.remove();
  }, []);

  return deal;
}
