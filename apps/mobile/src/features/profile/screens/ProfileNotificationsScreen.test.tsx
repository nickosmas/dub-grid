import { fireEvent, render, screen } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createReactNativeModule, createScreenModule } from "../../../test/native";

// The page goes back into an open iPhone Duo's split; nothing to fold here.
vi.mock("../../../shared/navigation/PageBarTitle", () => ({ PageBarTitle: () => null }));
vi.mock("../../../shared/layout/useReturnToSplit", () => ({ useReturnToSplit: () => undefined }));

const useMutation = vi.fn();
const useQuery = vi.fn();
const useQueryClient = vi.fn();
const useAccessToken = vi.fn();
const useBootstrap = vi.fn();
const usePushRegistration = vi.fn();
const pushToast = vi.fn();
const getProfileNotificationPreferences = vi.fn();
const saveProfileNotificationPreferences = vi.fn();

vi.mock("react-native", async () => createReactNativeModule(await import("react")));

vi.mock("../../../shared/components/Screen", async () => createScreenModule(await import("react")));

vi.mock("@tanstack/react-query", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-query")>();
  return {
    ...actual,
    useMutation,
    useQuery,
    useQueryClient,
  };
});

vi.mock("../../auth/hooks/useAccessToken", () => ({
  useAccessToken,
}));

vi.mock("../../auth/hooks/useBootstrap", () => ({
  useBootstrap,
}));

vi.mock("../../notifications/hooks/usePushRegistration", () => ({
  usePushRegistration,
}));

vi.mock("../../../shared/lib/api", () => ({
  getProfileNotificationPreferences: (...args: unknown[]) =>
    getProfileNotificationPreferences(...args),
  saveProfileNotificationPreferences: (...args: unknown[]) =>
    saveProfileNotificationPreferences(...args),
}));

vi.mock("../../../shared/providers/ToastProvider", () => ({
  useToast: () => ({ pushToast }),
}));

let ProfileNotificationsScreen: (typeof import("./ProfileNotificationsScreen"))["default"];

beforeAll(async () => {
  ProfileNotificationsScreen = (await import("./ProfileNotificationsScreen")).default;
});

const setQueryData = vi.fn();

function defaultPush(overrides?: Partial<ReturnType<typeof usePushRegistration>>) {
  return {
    permissionState: "granted",
    isEnabled: true,
    isRegistering: false,
    isSupported: true,
    enablePush: vi.fn().mockResolvedValue(undefined),
    disablePush: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

describe("ProfileNotificationsScreen", () => {
  beforeEach(() => {
    useMutation.mockReset();
    useQuery.mockReset();
    useQueryClient.mockReset();
    useAccessToken.mockReset();
    useBootstrap.mockReset();
    usePushRegistration.mockReset();
    pushToast.mockReset();
    getProfileNotificationPreferences.mockReset();
    saveProfileNotificationPreferences.mockReset();
    setQueryData.mockReset();

    useAccessToken.mockReturnValue("token-123");
    useBootstrap.mockReturnValue({ data: { currentOrg: { id: "org-1" } } });
    useQueryClient.mockReturnValue({
      setQueryData,
      getQueryData: () => useQuery.mock.results.at(-1)?.value?.data,
    });
    usePushRegistration.mockReturnValue(defaultPush());
    useMutation.mockReturnValue({ isPending: false, mutate: vi.fn() });
  });

  it("shows a loading skeleton while preferences are loading", async () => {
    useQuery.mockReturnValue({ data: undefined, isLoading: true, error: null, refetch: vi.fn() });

    render(<ProfileNotificationsScreen />);

    expect(screen.queryByTestId("skeleton")).not.toBeInTheDocument();
    expect(await screen.findByTestId("skeleton")).toBeInTheDocument();
  });

  it("shows an error state with retry when preferences fail to load", () => {
    const refetch = vi.fn();
    useQuery.mockReturnValue({
      data: undefined,
      isLoading: false,
      error: new Error("network down"),
      refetch,
    });

    render(<ProfileNotificationsScreen />);

    expect(screen.getByText("Couldn't load preferences")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Try again"));
    expect(refetch).toHaveBeenCalled();
  });

  it("summarises each category's channels on its row, with the switches behind it", () => {
    useQuery.mockReturnValue({
      data: {
        prefs: {
          schedule: { in_app: true, email: true },
          shift_requests: { in_app: false, email: false },
          system: { in_app: true, email: false },
        },
      },
      isLoading: false,
      error: null,
      refetch: vi.fn(),
    });

    render(<ProfileNotificationsScreen />);

    expect(screen.getByText("Schedule updates")).toBeInTheDocument();
    expect(screen.getByText("Shift requests")).toBeInTheDocument();
    expect(screen.getByText("Account and sign-in")).toBeInTheDocument();

    // The row says what is on; six switches no longer sit open on the page.
    expect(screen.getByText("In-app, Email")).toBeInTheDocument();
    expect(screen.getByText("Off")).toBeInTheDocument();
    expect(screen.getByText("In-app")).toBeInTheDocument();
    expect(screen.queryByLabelText("In-app notifications")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Email notifications")).not.toBeInTheDocument();
  });

  it("optimistically writes and saves a preference toggled in the category sheet", () => {
    const mutate = vi.fn();
    useMutation.mockReturnValue({ isPending: false, mutate });
    useQuery.mockReturnValue({
      data: {
        prefs: {
          schedule: { in_app: true, email: false },
          shift_requests: { in_app: true, email: false },
          system: { in_app: true, email: false },
        },
      },
      isLoading: false,
      error: null,
      refetch: vi.fn(),
    });

    render(<ProfileNotificationsScreen />);

    fireEvent.click(screen.getByRole("button", { name: /^Schedule updates/ }));

    const inAppSwitch = screen.getByLabelText("In-app notifications");
    expect(inAppSwitch).toBeChecked();
    fireEvent.click(inAppSwitch);

    expect(setQueryData).toHaveBeenCalledWith(
      ["mobile", "notification-preferences", ["unreadable", null, null]],
      {
        prefs: {
          schedule: { in_app: false, email: false },
          shift_requests: { in_app: true, email: false },
          system: { in_app: true, email: false },
        },
      },
    );
    expect(mutate).toHaveBeenCalledWith({
      schedule: { in_app: false, email: false },
      shift_requests: { in_app: true, email: false },
      system: { in_app: true, email: false },
    });
  });

  it("shows permission-denied copy and disables the push switch when permission was denied", () => {
    usePushRegistration.mockReturnValue(
      defaultPush({ permissionState: "denied", isEnabled: false }),
    );
    useQuery.mockReturnValue({
      data: { prefs: {} },
      isLoading: false,
      error: null,
      refetch: vi.fn(),
    });

    render(<ProfileNotificationsScreen />);

    expect(
      screen.getByText("Notifications are off for DubGrid in your device settings."),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Push notifications")).toBeDisabled();
  });

  // The OS never asks twice, so a denied device's only way back is the
  // settings page, offered where the dead switch is.
  it("offers the device settings when permission was denied", async () => {
    const { linkingOpenSettingsMock } = await import("../../../test/native");
    linkingOpenSettingsMock.mockClear();
    usePushRegistration.mockReturnValue(
      defaultPush({ permissionState: "denied", isEnabled: false }),
    );
    useQuery.mockReturnValue({
      data: { prefs: {} },
      isLoading: false,
      error: null,
      refetch: vi.fn(),
    });

    render(<ProfileNotificationsScreen />);
    fireEvent.click(screen.getByRole("button", { name: "Open Settings" }));

    await vi.waitFor(() => {
      expect(linkingOpenSettingsMock).toHaveBeenCalledTimes(1);
    });
  });

  it("names the push switch once, with no heading repeating it", () => {
    useQuery.mockReturnValue({
      data: { prefs: {} },
      isLoading: false,
      error: null,
      refetch: vi.fn(),
    });

    render(<ProfileNotificationsScreen />);

    expect(screen.getAllByText("Push notifications")).toHaveLength(1);
  });

  it("lists the categories in the tour's order, under its names", () => {
    useQuery.mockReturnValue({
      data: { prefs: {} },
      isLoading: false,
      error: null,
      refetch: vi.fn(),
    });

    render(<ProfileNotificationsScreen />);

    const rows = ["Schedule updates", "Shift requests", "Account and sign-in"].map((name) =>
      screen.getByText(name),
    );
    for (let index = 1; index < rows.length; index += 1) {
      expect(
        rows[index - 1]!.compareDocumentPosition(rows[index]!) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    }
  });

  it("turns push on again when it was turned off in the app, though the OS allows it", async () => {
    const enablePush = vi.fn().mockResolvedValue(undefined);
    usePushRegistration.mockReturnValue(
      defaultPush({ permissionState: "granted", isEnabled: false, enablePush }),
    );
    useQuery.mockReturnValue({
      data: { prefs: {} },
      isLoading: false,
      error: null,
      refetch: vi.fn(),
    });

    render(<ProfileNotificationsScreen />);

    expect(screen.getByLabelText("Push notifications")).not.toBeChecked();
    fireEvent.click(screen.getByLabelText("Push notifications"));

    expect(enablePush).toHaveBeenCalled();
  });

  it("disables push when the switch is toggled off while granted", async () => {
    const disablePush = vi.fn().mockResolvedValue(undefined);
    usePushRegistration.mockReturnValue(defaultPush({ permissionState: "granted", disablePush }));
    useQuery.mockReturnValue({
      data: { prefs: {} },
      isLoading: false,
      error: null,
      refetch: vi.fn(),
    });

    render(<ProfileNotificationsScreen />);

    fireEvent.click(screen.getByLabelText("Push notifications"));

    expect(disablePush).toHaveBeenCalled();
  });
});
