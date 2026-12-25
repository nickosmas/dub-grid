import { act, render, screen, waitFor } from "@testing-library/react";
import { fireEvent } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const useColorScheme = vi.fn();
const setColorScheme = vi.fn();
const loadThemePreference = vi.fn();
const saveThemePreference = vi.fn();

vi.mock("react-native", () => ({
  useColorScheme: () => useColorScheme(),
  Appearance: {
    setColorScheme: (...args: unknown[]) => setColorScheme(...args),
  },
}));

vi.mock("../lib/theme-preference", () => ({
  loadThemePreference: (...args: unknown[]) => loadThemePreference(...args),
  saveThemePreference: (...args: unknown[]) => saveThemePreference(...args),
}));

import {
  ThemeModeProvider,
  ThemeScope,
  useIsDarkMode,
  useMobileColors,
  useSheetColors,
  useThemeMode,
} from "./ThemeModeProvider";
import { InsideSheetContext } from "../layout/insideSheet";
import { darkMobileColors, mobileColors, raisedDarkMobileColors } from "../theme/tokens";

function ThemeProbe() {
  const { preference, resolvedTheme, setPreference } = useThemeMode();
  const colors = useMobileColors();
  const isDark = useIsDarkMode();

  return (
    <div>
      <span data-testid="preference">{preference}</span>
      <span data-testid="resolved">{resolvedTheme}</span>
      <span data-testid="is-dark">{String(isDark)}</span>
      <span data-testid="colors-match">
        {colors === (resolvedTheme === "dark" ? darkMobileColors : mobileColors) ? "yes" : "no"}
      </span>
      <button onClick={() => setPreference("dark")}>Set dark</button>
      <button onClick={() => setPreference("system")}>Set system</button>
    </div>
  );
}

describe("ThemeModeProvider", () => {
  beforeEach(() => {
    useColorScheme.mockReset();
    setColorScheme.mockReset();
    loadThemePreference.mockReset();
    saveThemePreference.mockReset();
    useColorScheme.mockReturnValue("light");
    loadThemePreference.mockResolvedValue("system");
    saveThemePreference.mockResolvedValue(undefined);
  });

  it("loads the persisted preference on mount and resolves the theme from it", async () => {
    loadThemePreference.mockResolvedValue("dark");

    render(
      <ThemeModeProvider>
        <ThemeProbe />
      </ThemeModeProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("preference")).toHaveTextContent("dark");
    });
    expect(screen.getByTestId("resolved")).toHaveTextContent("dark");
    expect(screen.getByTestId("is-dark")).toHaveTextContent("true");
    expect(screen.getByTestId("colors-match")).toHaveTextContent("yes");
  });

  it("holds rendering until the stored preference is known, so no frame flips", async () => {
    let resolveStored: (value: string) => void = () => {};
    loadThemePreference.mockReturnValue(
      new Promise((resolve) => {
        resolveStored = resolve;
      }),
    );

    render(
      <ThemeModeProvider>
        <ThemeProbe />
      </ThemeModeProvider>,
    );

    expect(screen.queryByTestId("resolved")).not.toBeInTheDocument();

    await act(async () => {
      resolveStored("dark");
    });

    expect(screen.getByTestId("resolved")).toHaveTextContent("dark");
  });

  it("syncs Appearance with a restored explicit choice", async () => {
    loadThemePreference.mockResolvedValue("dark");

    render(
      <ThemeModeProvider>
        <ThemeProbe />
      </ThemeModeProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("resolved")).toHaveTextContent("dark");
    });
    expect(setColorScheme).toHaveBeenCalledWith("dark");
  });

  it("leaves Appearance on the device setting when the restored choice is system", async () => {
    render(
      <ThemeModeProvider>
        <ThemeProbe />
      </ThemeModeProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("preference")).toHaveTextContent("system");
    });
    expect(setColorScheme).not.toHaveBeenCalled();
  });

  it("falls back to system when the stored preference cannot be read", async () => {
    loadThemePreference.mockRejectedValue(new Error("storage unavailable"));

    render(
      <ThemeModeProvider>
        <ThemeProbe />
      </ThemeModeProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("preference")).toHaveTextContent("system");
    });
  });

  it("resolves 'system' preference from the device color scheme", async () => {
    useColorScheme.mockReturnValue("dark");
    loadThemePreference.mockResolvedValue("system");

    render(
      <ThemeModeProvider>
        <ThemeProbe />
      </ThemeModeProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("resolved")).toHaveTextContent("dark");
    });
  });

  it("persists the preference and syncs Appearance when setPreference is called", async () => {
    render(
      <ThemeModeProvider>
        <ThemeProbe />
      </ThemeModeProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("preference")).toHaveTextContent("system");
    });

    await act(async () => {
      fireEvent.click(screen.getByText("Set dark"));
    });

    expect(screen.getByTestId("preference")).toHaveTextContent("dark");
    expect(saveThemePreference).toHaveBeenCalledWith("dark");
    expect(setColorScheme).toHaveBeenCalledWith("dark");
  });

  it("passes unspecified to Appearance.setColorScheme when switching back to system", async () => {
    render(
      <ThemeModeProvider>
        <ThemeProbe />
      </ThemeModeProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("preference")).toHaveTextContent("system");
    });

    await act(async () => {
      fireEvent.click(screen.getByText("Set system"));
    });

    expect(setColorScheme).toHaveBeenCalledWith("unspecified");
  });
});

describe("colors beneath a sheet", () => {
  function read(theme: "light" | "dark", insideSheet: boolean, colors?: typeof darkMobileColors) {
    const seen: { own?: unknown; sheet?: unknown } = {};
    function Probe() {
      seen.own = useMobileColors();
      seen.sheet = useSheetColors();
      return null;
    }
    render(
      <ThemeScope colors={colors} theme={theme}>
        <InsideSheetContext.Provider value={insideSheet}>
          <Probe />
        </InsideSheetContext.Provider>
      </ThemeScope>,
    );
    return seen;
  }

  it("raises the dark theme in a sheet and leaves the page and light alone", () => {
    expect(read("dark", true).own).toBe(raisedDarkMobileColors);
    expect(read("dark", false).own).toBe(darkMobileColors);
    expect(read("light", true).own).toBe(mobileColors);
  });

  it("gives the sheet's owner the same colors from outside it", () => {
    expect(read("dark", false).sheet).toBe(raisedDarkMobileColors);
    expect(read("light", false).sheet).toBe(mobileColors);
  });

  it("keeps a scope's own colors", () => {
    const glass = { ...darkMobileColors };
    expect(read("dark", true, glass).own).toBe(glass);
  });
});
