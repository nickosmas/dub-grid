import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createReactNativeModule } from "../test/native";

const useSessionState = vi.fn();
const useBootstrap = vi.fn();
const usePushRegistration = vi.fn();
const triggerIconMock = vi.fn();
const stackScreenMock = vi.fn();
const handleExpiredMobileSession = vi.fn();
const navigationListeners = new Map<string, (event: { data: { closing: boolean } }) => void>();
const nativeTabsLabelStyles: unknown[] = [];

// The shared emulation rather than a three-export hand-roll: the tab layout
// pulls in Button, which pulls in Reanimated, which needs most of the module.
vi.mock("react-native", async () =>
  createReactNativeModule(await import("react"), { platformOS: "ios" }),
);

vi.mock("expo-router", async () => {
  const React = await import("react");
  const Stack = Object.assign(
    ({ children }: { children: React.ReactNode }) => React.createElement("div", {}, children),
    {
      Screen: (props: Record<string, unknown>) => {
        stackScreenMock(props);
        return React.createElement("div");
      },
    },
  );

  return {
    Redirect: ({ href }: { href: string }) => React.createElement("div", {}, `redirect:${href}`),
    Stack,
    // A focused tab mounts at once; the deferred mount has its own test.
    useIsFocused: () => true,
    useNavigation: () => ({
      addListener: (name: string, listener: (event: { data: { closing: boolean } }) => void) => {
        navigationListeners.set(name, listener);
        return () => navigationListeners.delete(name);
      },
    }),
  };
});

vi.mock("expo-router/unstable-native-tabs", async () => {
  const React = await import("react");

  const NativeTabs = ({
    children,
    labelStyle,
  }: {
    children: React.ReactNode;
    labelStyle?: unknown;
  }) => {
    nativeTabsLabelStyles.push(labelStyle);
    return React.createElement("div", {}, children);
  };

  const Trigger = ({ children }: { children: React.ReactNode }) =>
    React.createElement("div", {}, children);

  const Label = ({ children }: { children: React.ReactNode }) =>
    React.createElement("span", {}, children);

  const Icon = (props: Record<string, unknown>) => {
    triggerIconMock(props);
    return React.createElement("div");
  };

  // As expo-router does: a value shows even when hidden; hidden only hides the dot.
  const Badge = ({ children, hidden }: { children?: string; hidden?: boolean }) =>
    children || !hidden ? React.createElement("span", {}, `badge:${children ?? " "}`) : null;

  NativeTabs.Trigger = Object.assign(Trigger, { Icon, Label, Badge });

  return { NativeTabs };
});

vi.mock("../shared/components/AppSplashScreen", async () => {
  const React = await import("react");

  return {
    AppSplashScreen: () => React.createElement("div", {}, "app-splash-screen"),
  };
});

vi.mock("../features/auth/screens/OrganizationLockedScreen", async () => {
  const React = await import("react");

  return {
    OrganizationLockedScreen: ({
      message,
      onRetry,
      onSignOut,
    }: {
      message: string;
      onRetry: () => void;
      onSignOut: () => void;
    }) =>
      React.createElement(
        "section",
        {},
        React.createElement("h1", {}, "Organization unavailable"),
        React.createElement("p", {}, message),
        React.createElement("button", { type: "button", onClick: onRetry }, "Try again"),
        React.createElement("button", { type: "button", onClick: onSignOut }, "Sign out"),
      ),
  };
});

vi.mock("../shared/navigation/AlertsHeaderButton", async () => {
  const React = await import("react");

  return {
    AlertsHeaderButton: () => React.createElement("button", {}, "Open alerts"),
  };
});

vi.mock("../features/auth/hooks/useBootstrap", () => ({
  useBootstrap,
}));

vi.mock("../features/notifications/hooks/usePushRegistration", () => ({
  usePushRegistration,
}));

vi.mock("../features/notifications/hooks/usePushResponseHandler", () => ({
  usePushResponseHandler: vi.fn(),
}));

vi.mock("../shared/lib/auth-reset", () => ({
  handleExpiredMobileSession,
}));

vi.mock("../shared/providers/AuthSessionProvider", () => ({
  useSessionState,
}));

let TabsLayout: (typeof import("../../app/(tabs)/_layout"))["default"];
let RequestsLayout: (typeof import("../../app/(tabs)/requests/_layout"))["default"];
let PeopleLayout: (typeof import("../../app/(tabs)/people/_layout"))["default"];
let ProfileLayout: (typeof import("../../app/(tabs)/profile/_layout"))["default"];

beforeAll(async () => {
  TabsLayout = (await import("../../app/(tabs)/_layout")).default;
  RequestsLayout = (await import("../../app/(tabs)/requests/_layout")).default;
  PeopleLayout = (await import("../../app/(tabs)/people/_layout")).default;
  ProfileLayout = (await import("../../app/(tabs)/profile/_layout")).default;
});

describe("TabsLayout", () => {
  beforeEach(() => {
    triggerIconMock.mockReset();
    stackScreenMock.mockReset();
    handleExpiredMobileSession.mockReset();
    usePushRegistration.mockReset();
    useSessionState.mockReturnValue({
      accessToken: "token-123",
      isLoading: false,
    });
    useBootstrap.mockReturnValue({
      data: {
        currentOrg: { id: "org-123" },
        effectiveRole: "admin",
        permissions: {
          canViewSchedule: true,
          canEditShifts: false,
          canApproveShiftRequests: true,
          canManageEmployees: true,
        },
      },
      error: null,
      isFetching: false,
      refetch: vi.fn(),
    });
  });

  // StartupSplashGate owns the native launch splash and is still covering
  // the screen for the entire window the session takes to restore, so this
  // renders nothing rather than a second, competing loading screen.
  it("renders nothing while the session is restoring", () => {
    useSessionState.mockReturnValue({ accessToken: undefined, isLoading: true });

    const { container } = render(<TabsLayout />);

    expect(screen.queryByText("app-splash-screen")).not.toBeInTheDocument();
    expect(container).toBeEmptyDOMElement();
  });

  // Bootstrap's first load no longer blocks the tab tree: every tab shows
  // optimistically (see useTabsGate) and each destination screen owns its
  // own useBootstrap call and skeleton, so it settles into the right shape
  // once this resolves instead of the whole layout staying blank.
  it("shows every tab optimistically while bootstrap's first load is in flight", () => {
    useBootstrap.mockReturnValue({
      data: undefined,
      error: null,
      isFetching: true,
      isLoading: true,
      refetch: vi.fn(),
    });

    render(<TabsLayout />);

    expect(screen.getByText("Home")).toBeInTheDocument();
    expect(screen.getByText("Schedule")).toBeInTheDocument();
  });

  // The tab bar lays out truncated labels when created mid-slide after a
  // sign-in; a render once the entrance ends lays them out again.
  it("hands the tab bar its label style again once its entrance ends", () => {
    nativeTabsLabelStyles.length = 0;
    render(<TabsLayout />);
    const rendersBefore = nativeTabsLabelStyles.length;

    act(() => navigationListeners.get("transitionEnd")?.({ data: { closing: true } }));
    expect(nativeTabsLabelStyles).toHaveLength(rendersBefore);

    act(() => navigationListeners.get("transitionEnd")?.({ data: { closing: false } }));
    expect(nativeTabsLabelStyles).toHaveLength(rendersBefore + 1);
    expect(nativeTabsLabelStyles.at(-1)).not.toBe(nativeTabsLabelStyles.at(-2));
    expect(nativeTabsLabelStyles.at(-1)).toEqual(nativeTabsLabelStyles.at(-2));
  });

  // Tab bar items never carry a count badge (owner, 2026-12-06).
  it("puts no badge on any tab", () => {
    render(<TabsLayout />);
    expect(screen.queryByText(/badge:/)).not.toBeInTheDocument();
  });

  // A vector icon loads its normal and selected images separately; when the
  // selected one lands first react-native-screens throws and every tab fails.
  it("uses SF symbols for every native tab, never a loaded icon", () => {
    render(<TabsLayout />);

    expect(triggerIconMock).toHaveBeenCalledTimes(5);

    for (const [props] of triggerIconMock.mock.calls) {
      expect(props).toMatchObject({ sf: expect.any(Object) });
      expect(props).not.toHaveProperty("src");
    }
  });

  // Large-title screens carry no header background at all: an explicit one
  // makes an iOS 26 large title invisible, and painting it via
  // `headerBackground` makes the header translucent and stops it collapsing.
  // The Profile hub intentionally uses a compact transparent native header so
  // UIKit can apply its scroll-edge treatment while it displays the person's
  // name.
  it("uses native stack headers for request, people, and profile tab pages", () => {
    render(<RequestsLayout />);
    render(<PeopleLayout />);
    render(<ProfileLayout />);

    // Requests contributes six: its root, each section's page and Past requests.
    // Profile contributes nine: its root and a page for each setting, the
    // devices and the old account address included. The password and two-factor
    // open in sheets over them. People contributes
    // only its tab root: adding a person is a sheet over it, and Staff
    // Profile deliberately lives above the tabs in the root stack.
    expect(stackScreenMock).toHaveBeenCalledTimes(16);
    const requestsOptions = stackScreenMock.mock.calls[0]?.[0].options;
    const peopleOptions = stackScreenMock.mock.calls[6]?.[0].options;
    const profileOptions = stackScreenMock.mock.calls[7]?.[0].options;

    expect(stackScreenMock.mock.calls[0]?.[0]).toMatchObject({
      name: "index",
      options: {
        headerLargeTitle: true,
        headerLargeTitleEnabled: true,
        // No background of any kind: an explicit one makes an iOS 26 large
        // title invisible, and `headerBackground` costs it the collapse.
        headerStyle: undefined,
        title: "Requests",
      },
    });
    expect(requestsOptions).not.toHaveProperty("headerLargeStyle");
    const seeAll = stackScreenMock.mock.calls.slice(1, 6).map((call) => call[0]);
    expect(seeAll.map((screen) => screen?.name)).toEqual([
      "needs-you",
      "yours",
      "open-shifts",
      "team",
      "history",
    ]);
    // Closed, each of them searches from the navigation bar.
    for (const screen of seeAll) {
      expect(screen?.options).toHaveProperty("headerSearchBarOptions");
    }
    expect(stackScreenMock.mock.calls[6]?.[0]).toMatchObject({
      name: "index",
      options: {
        headerLargeTitle: true,
        headerLargeTitleEnabled: true,
        // No background of any kind: an explicit one makes an iOS 26 large
        // title invisible, and `headerBackground` costs it the collapse.
        headerStyle: undefined,
        title: "People",
      },
    });
    expect(peopleOptions).not.toHaveProperty("headerLargeStyle");
    expect(stackScreenMock.mock.calls[7]?.[0]).toMatchObject({
      name: "index",
      options: {
        headerLargeTitle: false,
        headerLargeTitleEnabled: false,
        headerStyle: undefined,
        headerTransparent: true,
        headerTitleStyle: expect.objectContaining({ color: "transparent" }),
        title: "Profile",
      },
    });
    expect(profileOptions).not.toHaveProperty("headerLargeStyle");
    expect(profileOptions).not.toHaveProperty("headerRight");
    expect(stackScreenMock.mock.calls.slice(8).map((call) => call[0]?.name)).toEqual([
      "account",
      "work",
      "security",
      "sessions",
      "notifications",
      "privacy",
      "calendar",
      "appearance",
    ]);
    // Each draws its own name, so its bar opens on Back alone.
    for (const [page] of stackScreenMock.mock.calls.slice(8)) {
      expect(page?.options).toMatchObject({
        headerLargeTitle: false,
        headerTitleStyle: expect.objectContaining({ color: "transparent" }),
      });
    }
  });

  it("shows the Schedule tab for regular users with schedule view access", () => {
    useBootstrap.mockReturnValue({
      data: {
        currentOrg: { id: "org-123" },
        effectiveRole: "user",
        permissions: {
          canViewSchedule: true,
          canEditShifts: false,
          canApproveShiftRequests: false,
          canManageEmployees: false,
        },
      },
      refetch: vi.fn(),
    });

    const { getByText } = render(<TabsLayout />);

    expect(getByText("Schedule")).toBeInTheDocument();
  });

  it("shows the Schedule tab for schedule editors even without approval permission", () => {
    useBootstrap.mockReturnValue({
      data: {
        currentOrg: { id: "org-123" },
        effectiveRole: "user",
        permissions: {
          canViewSchedule: true,
          canEditShifts: true,
          canApproveShiftRequests: false,
          canManageEmployees: false,
        },
      },
      error: null,
      isFetching: false,
      refetch: vi.fn(),
    });

    const { getByText } = render(<TabsLayout />);

    expect(getByText("Schedule")).toBeInTheDocument();
  });

  it("shows the organization lock instead of app tabs when bootstrap reports the organization is unavailable", () => {
    const refetch = vi.fn();
    useBootstrap.mockReturnValue({
      data: {
        currentOrg: { id: "org-123" },
        effectiveRole: "super_admin",
        permissions: {
          canViewSchedule: true,
          canEditShifts: true,
          canApproveShiftRequests: true,
          canManageEmployees: true,
        },
      },
      error: new Error(
        "Organization unavailable. Sign in on the web to finish organization setup.",
      ),
      isError: true,
      isFetching: false,
      refetch,
    });

    render(<TabsLayout />);

    expect(screen.getByText("Organization unavailable")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Organization unavailable. Sign in on the web to finish organization setup.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText("Schedule")).not.toBeInTheDocument();
    expect(usePushRegistration).toHaveBeenLastCalledWith("token-123", null);

    fireEvent.click(screen.getByText("Try again"));
    expect(refetch).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByText("Sign out"));
    expect(handleExpiredMobileSession).toHaveBeenCalledTimes(1);
  });
});
