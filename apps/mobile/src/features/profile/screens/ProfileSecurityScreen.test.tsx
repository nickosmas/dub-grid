import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createReactNativeModule, createScreenModule } from "../../../test/native";

// The page goes back into an open iPhone Duo's split; nothing to fold here.
vi.mock("../../../shared/navigation/PageBarTitle", () => ({ PageBarTitle: () => null }));
vi.mock("../../../shared/layout/useReturnToSplit", () => ({ useReturnToSplit: () => undefined }));

const useMutation = vi.fn();
const useQuery = vi.fn();
const useAccessToken = vi.fn();
const useBootstrap = vi.fn();
const pushToast = vi.fn();

vi.mock("react-native", async () => createReactNativeModule(await import("react")));

vi.mock("../../../shared/components/Screen", async () => createScreenModule(await import("react")));

vi.mock("@tanstack/react-query", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-query")>();

  return {
    ...actual,
    useMutation,
    useQuery,
  };
});

vi.mock("../components/DevicesSheet", () => ({
  DevicesSheet: ({ visible }: { visible: boolean }) => (visible ? <p>devices-sheet</p> : null),
}));

vi.mock("../components/PasswordSheet", () => ({
  PasswordSheet: ({ visible }: { visible: boolean }) => (visible ? <p>password-sheet</p> : null),
}));

vi.mock("../components/TwoFactorSheet", () => ({
  TwoFactorSheet: ({ visible }: { visible: boolean }) => (visible ? <p>two-factor-sheet</p> : null),
}));

vi.mock("../../auth/hooks/useAccessToken", () => ({
  useAccessToken,
}));

vi.mock("../../auth/hooks/useBootstrap", () => ({
  useBootstrap,
}));

vi.mock("../../../shared/lib/api", () => ({
  createProfileChangeRequest: vi.fn(),
  getProfile: vi.fn(),
  getProfileSessions: vi.fn(),
}));

vi.mock("../../../shared/lib/env", () => ({
  getMobileEnvConfig: () => ({
    apiBaseUrl: "https://app.dubgrid.com",
  }),
}));

// The real `app-lock` store (its cache and listeners are plain module state, so
// it works under jsdom) behind the same `useSyncExternalStore` read the lock
// itself uses — importing AppLockProvider for real would drag the session
// provider and the lock sheet into a test about a settings row.
vi.mock("../../../shared/providers/AppLockProvider", async () => {
  const { useSyncExternalStore } = await import("react");
  const { getAppLockEnabledSnapshot, subscribeAppLockEnabled } =
    await import("../../../shared/lib/app-lock");

  return {
    useAppLockEnabled: () =>
      useSyncExternalStore(subscribeAppLockEnabled, getAppLockEnabledSnapshot, () => false),
  };
});

vi.mock("../../../shared/providers/ToastProvider", () => ({
  useToast: () => ({
    pushToast,
  }),
}));

const getEnrolledLevelAsync = vi.fn();
const authenticateAsync = vi.fn();

const clearSavedStepUpPassword = vi.fn();
vi.mock("../../../shared/lib/biometric-step-up", () => ({
  clearSavedStepUpPassword: (...args: unknown[]) => clearSavedStepUpPassword(...args),
}));

vi.mock("expo-local-authentication", () => ({
  SecurityLevel: { NONE: 0, SECRET: 1, BIOMETRIC_WEAK: 2, BIOMETRIC_STRONG: 3 },
  getEnrolledLevelAsync: (...args: unknown[]) => getEnrolledLevelAsync(...args),
  authenticateAsync: (...args: unknown[]) => authenticateAsync(...args),
}));

let ProfileSecurityScreen: (typeof import("./ProfileSecurityScreen"))["default"];
let setAppLockEnabled: (typeof import("../../../shared/lib/app-lock"))["setAppLockEnabled"];

const profileData = {
  user: {
    email: "mina@dubgrid.com",
    mfaEnabled: false,
  },
  pendingAccountDeletionRequest: false,
};

const sessionsData = {
  active: [
    { id: "session-1", isCurrent: true },
    { id: "session-2", isCurrent: false },
  ],
  stale: [],
};

beforeAll(async () => {
  ProfileSecurityScreen = (await import("./ProfileSecurityScreen")).default;
  setAppLockEnabled = (await import("../../../shared/lib/app-lock")).setAppLockEnabled;
});

describe("ProfileSecurityScreen", () => {
  beforeEach(async () => {
    useMutation.mockReset();
    useQuery.mockReset();
    useAccessToken.mockReset();
    useBootstrap.mockReset();
    pushToast.mockReset();
    getEnrolledLevelAsync.mockReset();
    getEnrolledLevelAsync.mockResolvedValue(3);
    clearSavedStepUpPassword.mockReset();
    authenticateAsync.mockReset();
    authenticateAsync.mockResolvedValue({ success: true });
    // Module-level store, so it survives between tests unless reset.
    await setAppLockEnabled(false);

    useAccessToken.mockReturnValue("token-123");
    useBootstrap.mockReturnValue({
      data: {
        permissions: {
          canManageEmployees: true,
          canManageManagementAccess: true,
        },
      },
      error: null,
      isLoading: false,
      refetch: vi.fn(),
    });
    useQuery.mockImplementation(({ queryKey }: { queryKey: unknown[] }) => {
      const key = queryKey.join(":");
      if (key.includes("sessions")) {
        return {
          data: sessionsData,
          error: null,
          isLoading: false,
          refetch: vi.fn(),
        };
      }

      return {
        data: profileData,
        error: null,
        isLoading: false,
        refetch: vi.fn(),
      };
    });
    useMutation.mockReturnValue({
      isPending: false,
      mutate: vi.fn(),
      mutateAsync: vi.fn(),
    });
  });

  it("opens the password and two-factor in sheets, and devices as a page", () => {
    render(<ProfileSecurityScreen />);

    // The editors that used to open in place are gone from this page.
    expect(screen.queryByLabelText("Current password")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("6-digit verification code")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Sign out all devices" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Password" }));
    expect(screen.getByText("password-sheet")).toBeInTheDocument();

    // Regex, not an exact name: these rows carry a trailing value, so their
    // accessible name is the label plus that value.
    fireEvent.click(screen.getByRole("button", { name: /^Two-factor authentication/ }));
    expect(screen.getByText("two-factor-sheet")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^Signed-in devices/ }));
    expect(screen.getByText("devices-sheet")).toBeInTheDocument();
  });

  it("summarises two-factor status and the signed-in device count on the rows", () => {
    render(<ProfileSecurityScreen />);

    expect(screen.getByText("Off")).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();
  });

  it("waits for the sessions query before painting, so there is no second loading wave", () => {
    useQuery.mockImplementation(({ queryKey }: { queryKey: unknown[] }) => {
      const key = queryKey.join(":");
      if (key.includes("sessions")) {
        return { data: undefined, error: null, isLoading: true, refetch: vi.fn() };
      }

      return { data: profileData, error: null, isLoading: false, refetch: vi.fn() };
    });

    render(<ProfileSecurityScreen />);

    // The profile query has resolved, but the page must not paint its rows
    // with a device count still missing.
    expect(screen.queryByText("Off")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Signed-in devices/ })).not.toBeInTheDocument();
  });

  it("says what app lock asks for, and when", () => {
    render(<ProfileSecurityScreen />);

    expect(
      screen.getByText(
        "Require biometric identification or your passcode each time you open the app.",
      ),
    ).toBeInTheDocument();
  });

  it("turns on app lock when the device has biometrics enrolled", async () => {
    render(<ProfileSecurityScreen />);

    const appLockSwitch = screen.getByLabelText("App lock");
    expect(appLockSwitch).not.toBeChecked();

    await act(async () => {
      fireEvent.click(appLockSwitch);
    });

    await waitFor(() => {
      expect(getEnrolledLevelAsync).toHaveBeenCalled();
      expect(appLockSwitch).toBeChecked();
    });
  });

  it("turns on app lock when the device has only a passcode", async () => {
    getEnrolledLevelAsync.mockResolvedValue(1);
    render(<ProfileSecurityScreen />);
    const appLockSwitch = screen.getByLabelText("App lock");

    await act(async () => {
      fireEvent.click(appLockSwitch);
    });

    await waitFor(() => expect(appLockSwitch).toBeChecked());
    expect(pushToast).not.toHaveBeenCalled();
  });

  it("refuses to enable app lock when the device has no biometrics/passcode enrolled", async () => {
    getEnrolledLevelAsync.mockResolvedValue(0);

    render(<ProfileSecurityScreen />);

    const appLockSwitch = screen.getByLabelText("App lock");

    await act(async () => {
      fireEvent.click(appLockSwitch);
    });

    await waitFor(() => {
      expect(pushToast).toHaveBeenCalledWith(
        expect.objectContaining({ tone: "error", title: "Couldn't turn on app lock" }),
      );
      expect(appLockSwitch).not.toBeChecked();
    });
  });

  it("asks for the device check before turning app lock off", async () => {
    await act(async () => {
      await setAppLockEnabled(true);
    });
    render(<ProfileSecurityScreen />);
    const appLockSwitch = screen.getByLabelText("App lock");
    expect(appLockSwitch).toBeChecked();

    await act(async () => {
      fireEvent.click(appLockSwitch);
    });

    await waitFor(() => {
      expect(authenticateAsync).toHaveBeenCalledTimes(1);
      expect(appLockSwitch).not.toBeChecked();
    });
    expect(clearSavedStepUpPassword).toHaveBeenCalledTimes(1);
  });

  it("keeps app lock on when the device check is declined", async () => {
    authenticateAsync.mockResolvedValue({ success: false, error: "user_cancel" });
    await act(async () => {
      await setAppLockEnabled(true);
    });
    render(<ProfileSecurityScreen />);
    const appLockSwitch = screen.getByLabelText("App lock");

    await act(async () => {
      fireEvent.click(appLockSwitch);
    });

    await waitFor(() => expect(authenticateAsync).toHaveBeenCalledTimes(1));
    expect(appLockSwitch).toBeChecked();
    expect(clearSavedStepUpPassword).not.toHaveBeenCalled();
  });

  it("requests account deletion after confirming, for a member below super admin", async () => {
    // `mutateAsync`, not `mutate`: the confirmation sheet latches on the
    // promise its handler returns, which is what stops a second confirm from
    // filing a second deletion request.
    const mutateAsync = vi.fn(() => Promise.resolve());
    useMutation.mockReturnValue({ isPending: false, mutate: vi.fn(), mutateAsync });
    useBootstrap.mockReturnValue({
      data: { permissions: { canManageEmployees: false, canManageManagementAccess: false } },
      error: null,
      isLoading: false,
      refetch: vi.fn(),
    });

    render(<ProfileSecurityScreen />);

    fireEvent.click(screen.getByRole("button", { name: "Request account deletion" }));

    expect(screen.getByText("Request account deletion?")).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(within(screen.getByRole("alert")).getByRole("button", { name: "Request" }));
    });

    expect(mutateAsync).toHaveBeenCalled();
  });

  it("still offers the request to a people manager who is not a super admin", () => {
    useBootstrap.mockReturnValue({
      data: { permissions: { canManageEmployees: true, canManageManagementAccess: false } },
      error: null,
      isLoading: false,
      refetch: vi.fn(),
    });

    render(<ProfileSecurityScreen />);

    expect(screen.getByRole("button", { name: "Request account deletion" })).toBeInTheDocument();
  });

  it("hides the request from a super admin, who deletes from the web profile", () => {
    render(<ProfileSecurityScreen />);

    expect(
      screen.queryByRole("button", { name: "Request account deletion" }),
    ).not.toBeInTheDocument();
  });
  it("offers no deletion request until the role is known", () => {
    useBootstrap.mockReturnValue({
      data: undefined,
      error: null,
      isLoading: true,
      refetch: vi.fn(),
    });
    render(<ProfileSecurityScreen />);

    expect(
      screen.queryByRole("button", { name: "Request account deletion" }),
    ).not.toBeInTheDocument();
  });
});
