import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type PropsWithChildren,
} from "react";
import { Appearance, useColorScheme } from "react-native";

import {
  loadThemePreference,
  saveThemePreference,
  type ThemePreference,
} from "../lib/theme-preference";
import { darkMobileColors, mobileColors, type MobileColors } from "../theme/tokens";

type ResolvedTheme = "light" | "dark";

type ThemeModeContextValue = {
  preference: ThemePreference;
  resolvedTheme: ResolvedTheme;
  setPreference: (preference: ThemePreference) => void;
};

const DEFAULT_THEME_MODE_VALUE: ThemeModeContextValue = {
  preference: "system",
  resolvedTheme: "light",
  setPreference: () => {},
};

const RESTORE_TIMEOUT_MS = 500;

const ThemeModeContext = createContext<ThemeModeContextValue>(DEFAULT_THEME_MODE_VALUE);
const MobileColorsContext = createContext<MobileColors>(mobileColors);
/** The app's own theme, whatever `ThemeScope` a subtree sits in. */
const AppThemeContext = createContext<{ mode: ThemeModeContextValue; colors: MobileColors } | null>(
  null,
);
/** Deep enough that a solid fill, still legible when dimmed, reads as unavailable. */
const DISABLED_OPACITY = 0.4;
const DisabledOpacityContext = createContext(DISABLED_OPACITY);

export function ThemeModeProvider({ children }: PropsWithChildren) {
  const systemScheme = useColorScheme();
  const [preference, setPreferenceState] = useState<ThemePreference>("system");
  // Nothing renders until the stored choice is known. The native splash is
  // still up at that point, so holding back costs nothing, while rendering on
  // the "system" default first painted a light frame and then flipped it for
  // anyone who had chosen dark (or the reverse).
  const [isRestored, setIsRestored] = useState(false);

  useEffect(() => {
    let cancelled = false;

    const restore = (stored: ThemePreference) => {
      if (cancelled) return;
      setPreferenceState(stored);
      setIsRestored(true);
      // Native surfaces (alerts, the keyboard, date pickers, the share
      // sheet) follow `Appearance`, not this context. Only `setPreference`
      // used to sync it, so after a restart a dark-mode choice on a light
      // phone opened system dialogs in light.
      if (stored !== "system") Appearance.setColorScheme(stored);
    };

    loadThemePreference().then(restore, () => restore("system"));
    // A keychain read can stall (iOS before first unlock); a late answer still
    // applies, but the app never waits on it past this.
    const fallback = setTimeout(() => {
      if (!cancelled) setIsRestored(true);
    }, RESTORE_TIMEOUT_MS);

    return () => {
      cancelled = true;
      clearTimeout(fallback);
    };
  }, []);

  const resolvedTheme: ResolvedTheme =
    preference === "system" ? (systemScheme === "dark" ? "dark" : "light") : preference;

  const setPreference = useCallback((next: ThemePreference) => {
    setPreferenceState(next);
    saveThemePreference(next).catch(() => {});
    Appearance.setColorScheme(next === "system" ? "unspecified" : next);
  }, []);

  const themeModeValue = useMemo<ThemeModeContextValue>(
    () => ({ preference, resolvedTheme, setPreference }),
    [preference, resolvedTheme, setPreference],
  );

  const mobileColorsValue = useMemo(
    () => (resolvedTheme === "dark" ? darkMobileColors : mobileColors),
    [resolvedTheme],
  );

  const appTheme = useMemo(
    () => ({ mode: themeModeValue, colors: mobileColorsValue }),
    [mobileColorsValue, themeModeValue],
  );

  if (!isRestored) return null;

  return (
    <ThemeModeContext.Provider value={themeModeValue}>
      <MobileColorsContext.Provider value={mobileColorsValue}>
        <AppThemeContext.Provider value={appTheme}>{children}</AppThemeContext.Provider>
      </MobileColorsContext.Provider>
    </ThemeModeContext.Provider>
  );
}

export function useThemeMode(): ThemeModeContextValue {
  return useContext(ThemeModeContext);
}

export function useMobileColors(): MobileColors {
  return useContext(MobileColorsContext);
}

/** Convenience for call sites that only need the boolean, not the full mode context. */
export function useIsDarkMode(): boolean {
  return useContext(ThemeModeContext).resolvedTheme === "dark";
}

/**
 * Draws a subtree in one theme whatever the app's, optionally with its own
 * colors: the calm week's cards are glass over the picture.
 */
export function ThemeScope({
  theme,
  colors,
  disabledOpacity = DISABLED_OPACITY,
  children,
}: PropsWithChildren<{
  theme: ResolvedTheme;
  colors?: MobileColors;
  /** How far a control that can't be used dims, where the usual is too faint to read. */
  disabledOpacity?: number;
}>) {
  const outer = useContext(ThemeModeContext);
  const value = useMemo<ThemeModeContextValue>(
    () => ({ ...outer, resolvedTheme: theme }),
    [outer, theme],
  );
  return (
    <ThemeModeContext.Provider value={value}>
      <MobileColorsContext.Provider
        value={colors ?? (theme === "dark" ? darkMobileColors : mobileColors)}
      >
        <DisabledOpacityContext.Provider value={disabledOpacity}>
          {children}
        </DisabledOpacityContext.Provider>
      </MobileColorsContext.Provider>
    </ThemeModeContext.Provider>
  );
}

/**
 * Puts a sheet or dialog back in the app's own theme: opened from a card in a
 * `ThemeScope`, it stands on its own surface rather than on the picture.
 */
export function AppThemeScope({ children }: PropsWithChildren) {
  const app = useContext(AppThemeContext);
  if (!app) return <>{children}</>;
  return (
    <ThemeModeContext.Provider value={app.mode}>
      <MobileColorsContext.Provider value={app.colors}>
        <DisabledOpacityContext.Provider value={DISABLED_OPACITY}>
          {children}
        </DisabledOpacityContext.Provider>
      </MobileColorsContext.Provider>
    </ThemeModeContext.Provider>
  );
}

/** How far a disabled control dims where it stands. */
export function useDisabledOpacity(): number {
  return useContext(DisabledOpacityContext);
}
