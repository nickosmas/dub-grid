// The app's test stand-in, with the exports only its screens need.
import { createContext } from "react";

import { useSafeAreaInsets } from "../../../apps/mobile/src/test/shims/safe-area-context.tsx";

export * from "../../../apps/mobile/src/test/shims/safe-area-context.tsx";
export const SafeAreaInsetsContext = createContext(useSafeAreaInsets());
export const SafeAreaListener = ({ children }) => children ?? null;
