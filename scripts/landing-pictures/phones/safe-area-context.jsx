// The app's test stand-in, with the exports only its screens need.
import { createContext, useEffect } from "react";

import { useSafeAreaInsets } from "../../../apps/mobile/src/test/shims/safe-area-context.tsx";

export * from "../../../apps/mobile/src/test/shims/safe-area-context.tsx";
export const SafeAreaInsetsContext = createContext(useSafeAreaInsets());
/** A page above the floating tab bar, as iOS reports it. */
export function SafeAreaListener({ children, onChange }) {
  useEffect(() => {
    onChange({ insets: { top: 0, right: 0, bottom: 83, left: 0 }, frame: { height: 0 } });
    // The insets never change, so they are reported once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return children ?? null;
}
