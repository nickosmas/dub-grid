import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { act } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createReactNativeModule } from "../../test/native";

vi.mock("react-native", async () => createReactNativeModule(await import("react")));

const getEnrolledLevelAsync = vi.fn();
const authenticateAsync = vi.fn();

vi.mock("expo-local-authentication", () => ({
  SecurityLevel: { NONE: 0, SECRET: 1, BIOMETRIC_WEAK: 2, BIOMETRIC_STRONG: 3 },
  getEnrolledLevelAsync: (...args: unknown[]) => getEnrolledLevelAsync(...args),
  authenticateAsync: (...args: unknown[]) => authenticateAsync(...args),
}));

const useSessionState = vi.fn();

vi.mock("./AuthSessionProvider", () => ({
  useSessionState: () => useSessionState(),
}));

const setAppLockSurface = vi.fn();
let appLockEnabled = false;
const loadAppLockEnabled = vi.fn(async () => appLockEnabled);
const getAppLockEnabledSnapshot = vi.fn(() => appLockEnabled);
const subscribeAppLockEnabled = vi.fn((_callback: () => void) => () => {});
let lockStateOverride: string | null = null;
const getAppLockStateSnapshot = () =>
  lockStateOverride ?? (appLockEnabled ? "enabled" : "disabled");

vi.mock("../lib/app-lock", async (importOriginal) => ({
  canCheckDeviceOwner: (await importOriginal<typeof import("../lib/app-lock")>())
    .canCheckDeviceOwner,
  appLockUnsupported: false,
  loadAppLockEnabled: () => loadAppLockEnabled(),
  getAppLockEnabledSnapshot: () => getAppLockEnabledSnapshot(),
  getAppLockStateSnapshot: () => getAppLockStateSnapshot(),
  appLockRequired: (state: string) => state === "enabled" || state === "unreadable",
  isSettingsDeviceCheckOpen: () => false,
  setAppLockSurface: (surface: { engaged: boolean } | null) => setAppLockSurface(surface),
  useAppLockSurface: () => ({ engaged: false }),
  subscribeAppLockEnabled: (callback: () => void) => subscribeAppLockEnabled(callback),
}));
const handleExpiredMobileSession = vi.fn(async () => undefined);

vi.mock("../lib/auth-reset", () => ({
  handleExpiredMobileSession: () => handleExpiredMobileSession(),
}));
vi.mock("../components/AppSplashScreen", () => ({
  AppSplashScreen: () => <div>splash</div>,
}));

import { AppLockProvider } from "./AppLockProvider";

let appStateListener: ((state: string) => void) | null = null;

function tokenFor(sub: string, nonce: string): string {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  return `${encode({ alg: "none" })}.${encode({ sub, nonce })}.signature`;
}

describe("AppLockProvider", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    appLockEnabled = false;
    lockStateOverride = null;
    appStateListener = null;
    useSessionState.mockReturnValue({ accessToken: "token-123", isLoading: false });
    getEnrolledLevelAsync.mockResolvedValue(3);
    authenticateAsync.mockResolvedValue({ success: true });

    const { AppState } = await import("react-native");
    vi.spyOn(AppState, "addEventListener").mockImplementation(((
      _event: string,
      listener: (state: string) => void,
    ) => {
      appStateListener = listener;
      return { remove: vi.fn() };
    }) as typeof AppState.addEventListener);
  });

  it("renders children without a lock screen when the setting is disabled", async () => {
    appLockEnabled = false;

    render(
      <AppLockProvider>
        <div data-testid="app-content">content</div>
      </AppLockProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("app-content")).toBeInTheDocument();
    });
    expect(screen.queryByTestId("app-lock")).not.toBeInTheDocument();
  });

  it("locks on mount when enabled and unlocks after successful authentication", async () => {
    appLockEnabled = true;

    render(
      <AppLockProvider>
        <div data-testid="app-content">content</div>
      </AppLockProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("app-lock")).toBeInTheDocument();
    });

    await waitFor(() => {
      expect(authenticateAsync).toHaveBeenCalled();
      expect(screen.queryByTestId("app-lock")).not.toBeInTheDocument();
    });
  });

  it("stays locked on a phone with only a passcode until it passes", async () => {
    appLockEnabled = true;
    getEnrolledLevelAsync.mockResolvedValue(1);
    authenticateAsync.mockResolvedValue({ success: false, error: "user_cancel" });

    render(
      <AppLockProvider>
        <div data-testid="app-content">content</div>
      </AppLockProvider>,
    );

    await waitFor(() => expect(authenticateAsync).toHaveBeenCalled());
    expect(screen.getByTestId("app-lock")).toBeInTheDocument();
  });

  it("fails open when the device has no biometrics/passcode enrolled", async () => {
    appLockEnabled = true;
    getEnrolledLevelAsync.mockResolvedValue(0);

    render(
      <AppLockProvider>
        <div data-testid="app-content">content</div>
      </AppLockProvider>,
    );

    await waitFor(() => {
      expect(screen.queryByTestId("app-lock")).not.toBeInTheDocument();
    });
    expect(authenticateAsync).not.toHaveBeenCalled();
  });

  it("does not re-prompt when the user cancels the device check", async () => {
    // The loop this guards against: a declined check leaves `locked` true and
    // `authenticating` back to false, which used to re-enter `attemptUnlock`
    // immediately and raise the system prompt again the moment it closed —
    // with no way to reach anything else on screen.
    appLockEnabled = true;
    authenticateAsync.mockResolvedValue({ success: false, error: "user_cancel" });

    render(
      <AppLockProvider>
        <div data-testid="app-content">content</div>
      </AppLockProvider>,
    );

    await waitFor(() => {
      expect(authenticateAsync).toHaveBeenCalledTimes(1);
    });

    // Settle anything the rejection queued, then confirm it stayed at one.
    await act(async () => {
      await Promise.resolve();
    });

    expect(authenticateAsync).toHaveBeenCalledTimes(1);
    expect(screen.getByText("The app is locked")).toBeInTheDocument();
  });

  it("tells the app's sheets the lock is up, and when it lifts", async () => {
    appLockEnabled = true;

    render(
      <AppLockProvider>
        <div data-testid="app-content">content</div>
      </AppLockProvider>,
    );

    expect(setAppLockSurface).toHaveBeenCalledWith(expect.objectContaining({ engaged: true }));
    await waitFor(() => expect(screen.queryByTestId("app-lock")).not.toBeInTheDocument());
    expect(setAppLockSurface).toHaveBeenLastCalledWith(null);
  });

  it("does not lock the person who turns the lock on until the app leaves", async () => {
    appLockEnabled = false;
    const view = render(
      <AppLockProvider>
        <div data-testid="app-content">content</div>
      </AppLockProvider>,
    );

    appLockEnabled = true;
    view.rerender(
      <AppLockProvider>
        <div data-testid="app-content">content</div>
      </AppLockProvider>,
    );
    expect(screen.queryByTestId("app-lock")).not.toBeInTheDocument();
    expect(authenticateAsync).not.toHaveBeenCalled();

    act(() => {
      appStateListener?.("background");
    });
    expect(screen.getByTestId("app-lock")).toBeInTheDocument();
  });

  it("opens straight into the device check, without a page to tap first", async () => {
    appLockEnabled = true;
    authenticateAsync.mockImplementation(() => new Promise(() => undefined));

    render(
      <AppLockProvider>
        <div data-testid="app-content">content</div>
      </AppLockProvider>,
    );

    await waitFor(() => expect(authenticateAsync).toHaveBeenCalledTimes(1));
    expect(screen.getByTestId("app-lock")).toBeInTheDocument();
    expect(screen.queryByText("The app is locked")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Unlock" })).not.toBeInTheDocument();
  });

  it("unlocks when Try again passes after a failed check", async () => {
    appLockEnabled = true;
    authenticateAsync.mockResolvedValueOnce({ success: false, error: "user_cancel" });

    render(
      <AppLockProvider>
        <div data-testid="app-content">content</div>
      </AppLockProvider>,
    );

    const retry = await screen.findByRole("button", { name: "Unlock" });
    await act(async () => {
      fireEvent.click(retry);
    });

    await waitFor(() => expect(screen.queryByTestId("app-lock")).not.toBeInTheDocument());
    expect(authenticateAsync).toHaveBeenCalledTimes(2);
  });

  it("signs out from the failure page", async () => {
    appLockEnabled = true;
    authenticateAsync.mockResolvedValue({ success: false, error: "user_cancel" });

    render(
      <AppLockProvider>
        <div data-testid="app-content">content</div>
      </AppLockProvider>,
    );

    const signOut = await screen.findByRole("button", { name: "Sign out" });
    await act(async () => {
      fireEvent.click(signOut);
    });

    expect(handleExpiredMobileSession).toHaveBeenCalledTimes(1);
  });

  it("stays locked rather than crashing when the device check throws", async () => {
    // Android rejects `authenticateAsync` when the activity isn't ready, which
    // is exactly when this runs. It used to surface as an unhandled rejection.
    appLockEnabled = true;
    authenticateAsync.mockRejectedValue(new Error("activity not available"));

    render(
      <AppLockProvider>
        <div data-testid="app-content">content</div>
      </AppLockProvider>,
    );

    await waitFor(() => {
      expect(authenticateAsync).toHaveBeenCalledTimes(1);
    });

    await act(async () => {
      await Promise.resolve();
    });

    expect(authenticateAsync).toHaveBeenCalledTimes(1);
    expect(screen.getByText("The app is locked")).toBeInTheDocument();
  });

  it("stays unlocked through the inactive state the system prompt causes", async () => {
    appLockEnabled = true;

    render(
      <AppLockProvider>
        <div data-testid="app-content">content</div>
      </AppLockProvider>,
    );
    await waitFor(() => {
      expect(screen.queryByTestId("app-lock")).not.toBeInTheDocument();
    });
    authenticateAsync.mockClear();

    act(() => {
      appStateListener?.("inactive");
    });
    // Covered for the app switcher's snapshot, but not locked.
    expect(screen.getByTestId("app-lock-cover")).toBeInTheDocument();
    expect(screen.queryByTestId("app-lock")).not.toBeInTheDocument();

    act(() => {
      appStateListener?.("active");
    });

    expect(screen.queryByTestId("app-lock-cover")).not.toBeInTheDocument();
    expect(screen.queryByTestId("app-lock")).not.toBeInTheDocument();
    expect(authenticateAsync).not.toHaveBeenCalled();
  });

  it("keeps the privacy cover up when the token rotates while inactive", async () => {
    appLockEnabled = true;
    useSessionState.mockReturnValue({ accessToken: tokenFor("user-1", "a"), isLoading: false });
    const view = render(
      <AppLockProvider>
        <div data-testid="app-content">content</div>
      </AppLockProvider>,
    );
    await waitFor(() => {
      expect(screen.queryByTestId("app-lock")).not.toBeInTheDocument();
    });

    act(() => {
      appStateListener?.("inactive");
    });
    useSessionState.mockReturnValue({ accessToken: tokenFor("user-1", "b"), isLoading: false });
    view.rerender(
      <AppLockProvider>
        <div data-testid="app-content">content</div>
      </AppLockProvider>,
    );

    expect(screen.getByTestId("app-lock-cover")).toBeInTheDocument();
  });

  it("never leaves the privacy cover up after a sign-out while covered", async () => {
    appLockEnabled = true;
    const view = render(
      <AppLockProvider>
        <div data-testid="app-content">content</div>
      </AppLockProvider>,
    );
    await waitFor(() => {
      expect(screen.queryByTestId("app-lock")).not.toBeInTheDocument();
    });

    act(() => {
      appStateListener?.("inactive");
    });
    useSessionState.mockReturnValue({ accessToken: null, isLoading: false });
    view.rerender(
      <AppLockProvider>
        <div data-testid="app-content">content</div>
      </AppLockProvider>,
    );
    useSessionState.mockReturnValue({ accessToken: "token-123", isLoading: false });
    view.rerender(
      <AppLockProvider>
        <div data-testid="app-content">content</div>
      </AppLockProvider>,
    );

    expect(screen.queryByTestId("app-lock")).not.toBeInTheDocument();
    expect(screen.queryByTestId("app-lock-cover")).not.toBeInTheDocument();
  });

  it("locks again when the app returns from the background", async () => {
    appLockEnabled = true;

    render(
      <AppLockProvider>
        <div data-testid="app-content">content</div>
      </AppLockProvider>,
    );

    await waitFor(() => {
      expect(screen.queryByTestId("app-lock")).not.toBeInTheDocument();
    });

    authenticateAsync.mockClear();

    act(() => {
      appStateListener?.("background");
    });

    await waitFor(() => {
      expect(screen.getByTestId("app-lock")).toBeInTheDocument();
    });
    // The prompt waits for the app to be in front again.
    expect(authenticateAsync).not.toHaveBeenCalled();

    act(() => {
      appStateListener?.("active");
    });

    await waitFor(() => {
      expect(authenticateAsync).toHaveBeenCalled();
      expect(screen.queryByTestId("app-lock")).not.toBeInTheDocument();
    });
  });

  it("unlocks when the session token refreshes while the system prompt is up", async () => {
    appLockEnabled = true;
    useSessionState.mockReturnValue({ accessToken: tokenFor("user-1", "a"), isLoading: false });
    let passCheck: (result: { success: boolean }) => void = () => {};
    authenticateAsync.mockImplementation(
      () => new Promise<{ success: boolean }>((resolve) => (passCheck = resolve)),
    );

    const view = render(
      <AppLockProvider>
        <div data-testid="app-content">content</div>
      </AppLockProvider>,
    );
    await waitFor(() => expect(authenticateAsync).toHaveBeenCalledTimes(1));

    useSessionState.mockReturnValue({ accessToken: tokenFor("user-1", "b"), isLoading: false });
    view.rerender(
      <AppLockProvider>
        <div data-testid="app-content">content</div>
      </AppLockProvider>,
    );
    await act(async () => passCheck({ success: true }));

    expect(screen.queryByTestId("app-lock")).not.toBeInTheDocument();
    expect(screen.queryByTestId("app-lock-cover")).not.toBeInTheDocument();
    expect(authenticateAsync).toHaveBeenCalledTimes(1);
  });

  it("locks again when a different account signs in", async () => {
    appLockEnabled = true;
    useSessionState.mockReturnValue({ accessToken: tokenFor("user-1", "a"), isLoading: false });

    const view = render(
      <AppLockProvider>
        <div data-testid="app-content">content</div>
      </AppLockProvider>,
    );
    await waitFor(() => expect(screen.queryByTestId("app-lock")).not.toBeInTheDocument());

    authenticateAsync.mockImplementation(() => new Promise(() => undefined));
    useSessionState.mockReturnValue({ accessToken: tokenFor("user-2", "a"), isLoading: false });
    view.rerender(
      <AppLockProvider>
        <div data-testid="app-content">content</div>
      </AppLockProvider>,
    );

    expect(screen.getByTestId("app-lock")).toBeInTheDocument();
    expect(screen.getByTestId("app-lock-cover")).toBeInTheDocument();
  });

  it("keeps the app covered until the stored setting has loaded", async () => {
    lockStateOverride = "loading";
    render(
      <AppLockProvider>
        <div data-testid="app-content">content</div>
      </AppLockProvider>,
    );

    expect(screen.getByTestId("app-lock-cover")).toBeInTheDocument();
    expect(screen.queryByTestId("app-lock")).not.toBeInTheDocument();
  });

  it("locks when the stored setting cannot be read", async () => {
    lockStateOverride = "unreadable";
    render(
      <AppLockProvider>
        <div data-testid="app-content">content</div>
      </AppLockProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("app-lock")).toBeInTheDocument();
    });
  });
});
