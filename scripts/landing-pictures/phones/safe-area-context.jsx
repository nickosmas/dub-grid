// The app's test stand-in, with the exports only its screens need.
import { createContext, useContext, useEffect } from "react";

import { useSafeAreaInsets as useNoInsets } from "../../../apps/mobile/src/test/shims/safe-area-context.tsx";

export * from "../../../apps/mobile/src/test/shims/safe-area-context.tsx";
/** What the page says its device keeps clear, or nothing; a split view narrows it for each pane. */
export const SafeAreaInsetsContext = createContext(window.deviceInsets ?? useNoInsets());
export const useSafeAreaInsets = () => useContext(SafeAreaInsetsContext);
/** What iOS keeps clear at a page's foot: the floating tab bar, which the open Duo has at its side. */
export function SafeAreaListener({ children, onChange }) {
  useEffect(() => {
    const bottom = window.deviceInsets?.bottom ?? 83;
    onChange({ insets: { top: 0, right: 0, bottom, left: 0 }, frame: { height: 0 } });
    // The insets never change, so they are reported once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return children ?? null;
}
