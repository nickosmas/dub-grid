import { render, screen, waitFor } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createGestureHandlerModule,
  createReactNativeModule,
  createSafeAreaContextModule,
} from "../../test/native";
import * as envModule from "../lib/env";

const navigationThemeValues: Array<{ colors?: { background?: string; card?: string } }> = [];
const fontState = vi.hoisted(() => ({
  loadedMaps: [] as Array<Record<string, unknown>>,
  result: [true, null] as [boolean, unknown],
}));

vi.mock("react-native", async () => createReactNativeModule(await import("react")));

vi.mock("react-native-safe-area-context", async () =>
  createSafeAreaContextModule(await import("react")),
);

vi.mock("react-native-gesture-handler", async () =>
  createGestureHandlerModule(await import("react")),
);

vi.mock("expo-status-bar", () => ({
  StatusBar: () => null,
}));

const splashScreen = vi.hoisted(() => ({
  preventAutoHideAsync: vi.fn(() => Promise.resolve()),
  hideAsync: vi.fn(() => Promise.resolve()),
}));
vi.mock("expo-splash-screen", () => splashScreen);

vi.mock("@expo-google-fonts/inter", () => ({
  useFonts: (fonts: Record<string, unknown>) => {
    fontState.loadedMaps.push(fonts);
    return fontState.result;
  },
  Inter_300Light: "Inter_300Light",
  Inter_400Regular: "Inter_400Regular",
  Inter_500Medium: "Inter_500Medium",
  Inter_600SemiBold: "Inter_600SemiBold",
  Inter_700Bold: "Inter_700Bold",
}));

vi.mock("@expo-google-fonts/dm-sans", () => ({
  DMSans_700Bold: "DMSans_700Bold",
}));

vi.mock("../../features/consent/components/ConsentGate", async () => {
  const React = await import("react");

  return {
    ConsentGate: ({ children }: { children: React.ReactNode }) =>
      React.createElement("div", { "data-testid": "consent-gate" }, children),
  };
});

vi.mock("../../features/consent/components/ConsentRecordSync", () => ({
  ConsentRecordSync: () => null,
}));

vi.mock("../../features/notifications/components/NotificationsReaskSheet", () => ({
  NotificationsReaskSheet: () => null,
}));

vi.mock("../../features/consent/components/TermsGate", async () => {
  const React = await import("react");

  return {
    TermsGate: ({ children }: { children: React.ReactNode }) =>
      React.createElement("div", { "data-testid": "terms-gate" }, children),
  };
});

vi.mock("./AppOutageGate", async () => {
  const React = await import("react");
  return {
    AppOutageGate: ({ children }: { children: React.ReactNode }) =>
      React.createElement(React.Fragment, null, children),
  };
});

vi.mock("./AppUpdateGate", async () => {
  const React = await import("react");
  return {
    AppUpdateGate: ({ children }: { children: React.ReactNode }) =>
      React.createElement(React.Fragment, null, children),
  };
});

vi.mock("../../features/auth/components/TwoFactorReenrollGate", async () => {
  const React = await import("react");
  return {
    TwoFactorReenrollGate: ({ children }: { children: React.ReactNode }) =>
      React.createElement(React.Fragment, null, children),
  };
});

vi.mock("expo-router/react-navigation", async () => {
  const React = await import("react");

  return {
    ThemeProvider: ({ children, value }: { children: React.ReactNode; value: unknown }) => {
      navigationThemeValues.push(value as { colors?: { background?: string; card?: string } });
      return React.createElement("div", { "data-testid": "theme-provider" }, children);
    },
  };
});

vi.mock("@tanstack/react-query", async () => {
  const React = await import("react");

  return {
    QueryClient: class QueryClient {},
    onlineManager: {
      isOnline: () => true,
    },
    QueryClientProvider: ({ children }: { children: React.ReactNode }) =>
      React.createElement("div", { "data-testid": "query-provider" }, children),
  };
});

vi.mock("../providers/AuthSessionProvider", async () => {
  const React = await import("react");

  return {
    AuthSessionProvider: ({ children }: { children: React.ReactNode }) =>
      React.createElement("div", { "data-testid": "auth-provider" }, children),
    useSessionState: () => ({ session: null, accessToken: null, isLoading: false }),
  };
});

vi.mock("../../features/auth/hooks/useBootstrap", () => ({
  BOOTSTRAP_QUERY_KEY_PREFIX: ["mobile", "bootstrap"],
  useBootstrap: () => ({ data: undefined, isLoading: false }),
}));

vi.mock("../../features/auth/hooks/useHasSeenOnboarding", () => ({
  useHasSeenOnboarding: () => ({ data: true, isLoading: false }),
}));

vi.mock("../providers/AppLockProvider", async () => {
  const React = await import("react");

  return {
    AppLockProvider: ({ children }: { children: React.ReactNode }) =>
      React.createElement("div", { "data-testid": "app-lock-provider" }, children),
    useAppLockState: () => "disabled",
  };
});

vi.mock("../providers/ToastProvider", async () => {
  const React = await import("react");

  return {
    ToastProvider: ({ children }: { children: React.ReactNode }) =>
      React.createElement("div", { "data-testid": "toast-provider" }, children),
  };
});

vi.mock("../providers/NetworkStateProvider", async () => {
  const React = await import("react");

  return {
    NetworkStateProvider: ({ children }: { children: React.ReactNode }) =>
      React.createElement("div", { "data-testid": "network-provider" }, children),
  };
});

vi.mock("../../features/auth/providers/MobileRealtimeProvider", async () => {
  const React = await import("react");

  return {
    MobileRealtimeProvider: ({ children }: { children: React.ReactNode }) =>
      React.createElement("div", { "data-testid": "mobile-realtime-provider" }, children),
  };
});

vi.mock("expo-router", async () => {
  const React = await import("react");
  const Stack = Object.assign(
    ({ children }: { children: React.ReactNode }) =>
      React.createElement("div", { "data-testid": "stack" }, children),
    {
      Screen: ({ name }: { name: string }) =>
        React.createElement("div", { "data-testid": `screen-${name}` }),
    },
  );

  return { Stack };
});

vi.mock("../navigation/top-level-stack", () => ({
  AUTH_BOUNDARY_STACK_OPTIONS: { headerShown: false, animation: "fade" },
  createCommonStackOptions: () => ({
    headerBackButtonDisplayMode: "minimal",
  }),
  createDetailStackOptions: (_mobileColors: unknown, title: string) => ({
    title,
  }),
}));

const warmStartup = vi.hoisted(() => vi.fn());
vi.mock("../../features/auth/lib/warm-startup", () => ({
  warmStartup,
  getStartupBeganAt: () => null,
}));

const validateMobileEnvSpy = vi.spyOn(envModule, "validateMobileEnv");
let RootLayout: (typeof import("../../../app/_layout"))["default"];

beforeAll(async () => {
  RootLayout = (await import("../../../app/_layout")).default;
});

describe("RootLayout", () => {
  beforeEach(() => {
    validateMobileEnvSpy.mockReset();
    navigationThemeValues.length = 0;
    fontState.loadedMaps.length = 0;
    fontState.result = [true, null];
    splashScreen.hideAsync.mockClear();
  });

  // The session, bootstrap and theme reads overlap font loading instead of following it.
  it("starts warming up when the layout module loads", () => {
    expect(warmStartup).toHaveBeenCalledTimes(1);
  });

  it("shows the mobile setup screen when env validation fails", async () => {
    validateMobileEnvSpy.mockReturnValue({
      status: "invalid",
      issues: [
        {
          key: "EXPO_PUBLIC_API_BASE_URL",
          message: "Use a reachable API URL.",
        },
      ],
    });

    render(<RootLayout />);

    // The theme provider holds its children until the stored choice is read.
    expect(await screen.findByText("Mobile configuration needs attention")).toBeInTheDocument();
    expect(screen.getByText("Mobile connection")).toBeInTheDocument();
    expect(
      screen.getByText("This build is missing a reachable web connection."),
    ).toBeInTheDocument();
    // StartupSplashGate never mounts on this path, so without its own hide the
    // screen sits behind the launch image forever. The hide is an effect that
    // can land after the text under load.
    await waitFor(() => expect(splashScreen.hideAsync).toHaveBeenCalledTimes(1));
  });

  it("renders the app shell when env validation passes", async () => {
    validateMobileEnvSpy.mockReturnValue({
      status: "ready",
      config: {
        supabaseUrl: "https://example.supabase.co",
        supabaseAnonKey: "anon-key",
        apiBaseUrl: "https://dubgrid.com",
      },
    });

    render(<RootLayout />);

    expect(await screen.findByTestId("query-provider")).toBeInTheDocument();
    expect(screen.getByTestId("auth-provider")).toBeInTheDocument();
    expect(screen.getByTestId("app-lock-provider")).toBeInTheDocument();
    expect(screen.getByTestId("mobile-realtime-provider")).toBeInTheDocument();
    expect(screen.getByTestId("stack")).toBeInTheDocument();
    // The hide is an effect that can land after the shell under load.
    await waitFor(() => expect(splashScreen.hideAsync).toHaveBeenCalledTimes(1));
    // The light page is white; the navigation theme has to follow it or the
    // bar behind a screen transition flashes the old page.
    expect(navigationThemeValues.at(-1)?.colors).toMatchObject({
      background: "#FFFFFF",
      card: "#FFFFFF",
    });
    expect(fontState.loadedMaps.at(-1)).toEqual({
      Inter_300Light: "Inter_300Light",
      Inter_400Regular: "Inter_400Regular",
      Inter_500Medium: "Inter_500Medium",
      Inter_600SemiBold: "Inter_600SemiBold",
      Inter_700Bold: "Inter_700Bold",
      DMSans_700Bold: "DMSans_700Bold",
      MaterialSymbols_400Regular: "MaterialSymbols_400Regular",
      MaterialSymbols_400Regular_Filled: "MaterialSymbols_400Regular_Filled",
    });
  });

  it("keeps the app usable when bundled font loading fails", async () => {
    fontState.result = [false, new Error("font load failed")];
    validateMobileEnvSpy.mockReturnValue({
      status: "ready",
      config: {
        supabaseUrl: "https://example.supabase.co",
        supabaseAnonKey: "anon-key",
        apiBaseUrl: "https://dubgrid.com",
      },
    });

    render(<RootLayout />);

    expect(await screen.findByTestId("stack")).toBeInTheDocument();
  });
});
