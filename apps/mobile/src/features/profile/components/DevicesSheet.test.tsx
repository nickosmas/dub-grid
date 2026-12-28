import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createReactNativeModule } from "../../../test/native";

const useQuery = vi.fn();
const useMutation = vi.fn();
const useAccessToken = vi.fn();
const handleExpiredMobileSession = vi.fn();
const disablePushForCurrentDevice = vi.fn();
const pushToast = vi.fn();
const stepUpRun = vi.fn();
const requireMobileCredentialAssurance = vi.fn();
const signOutMobileSessions = vi.fn();

vi.mock("react-native", async () => createReactNativeModule(await import("react")));

vi.mock("@tanstack/react-query", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-query")>();

  return {
    ...actual,
    useMutation,
    useQuery,
  };
});

vi.mock("../../auth/hooks/useAccessToken", () => ({
  useAccessToken,
}));

vi.mock("../../../shared/lib/api", () => ({
  getProfileSessions: vi.fn(),
  requireMobileCredentialAssurance,
  revokeProfileSession: vi.fn(),
  signOutMobileSessions,
}));

vi.mock("../../../shared/lib/env", () => ({
  getMobileEnvConfig: () => ({
    apiBaseUrl: "https://app.dubgrid.com",
  }),
}));

vi.mock("../../../shared/lib/auth-reset", () => ({
  disablePushForCurrentDevice,
  handleExpiredMobileSession,
}));

vi.mock("../../../shared/providers/ToastProvider", () => ({
  useToast: () => ({
    pushToast,
  }),
}));

vi.mock("../hooks/useMobileStepUpAction", () => ({
  useMobileStepUpAction: () => ({ run: stepUpRun, active: false, sheet: null }),
}));

let DevicesSheet: (typeof import("./DevicesSheet"))["DevicesSheet"];
const onDismiss = vi.fn();

const currentSession = {
  id: "session-1",
  platform: "ios",
  appVersion: "1.4.0",
  deviceLabel: "Mina's iPhone",
  browserName: null,
  browserVersion: null,
  ipAddress: "203.0.113.7",
  locationCity: "Nairobi",
  locationCountry: "Kenya",
  lastActiveAt: "2026-08-17T09:00:00.000Z",
  createdAt: "2026-08-01T09:00:00.000Z",
  refreshTokenHash: "hash-current",
  isCurrent: true,
};

const otherSession = {
  ...currentSession,
  id: "session-2",
  platform: "android",
  appVersion: "1.3.9",
  deviceLabel: "Pixel 8",
  ipAddress: "198.51.100.4",
  refreshTokenHash: "hash-other",
  isCurrent: false,
};

const staleSession = {
  ...otherSession,
  id: "session-3",
  platform: "web",
  deviceLabel: "Old laptop",
  refreshTokenHash: "hash-stale",
};

function mockSessions(data: {
  active: (typeof currentSession)[];
  stale: (typeof currentSession)[];
}) {
  useQuery.mockReturnValue({
    data,
    error: null,
    isLoading: false,
    refetch: vi.fn(),
  });
}

beforeAll(async () => {
  ({ DevicesSheet } = await import("./DevicesSheet"));
});

describe("DevicesSheet", () => {
  beforeEach(() => {
    onDismiss.mockReset();
    useQuery.mockReset();
    useMutation.mockReset();
    useAccessToken.mockReset();
    handleExpiredMobileSession.mockReset();
    disablePushForCurrentDevice.mockReset();
    disablePushForCurrentDevice.mockResolvedValue(undefined);
    pushToast.mockReset();
    requireMobileCredentialAssurance.mockReset().mockResolvedValue({ success: true });
    signOutMobileSessions.mockReset().mockResolvedValue({ success: true });
    stepUpRun.mockReset().mockImplementation(async (action) => {
      await action("fresh-token");
      return true;
    });

    useAccessToken.mockReturnValue("token-123");
    useMutation.mockReturnValue({
      isPending: false,
      mutate: vi.fn(),
      mutateAsync: vi.fn().mockResolvedValue(undefined),
    });
    mockSessions({ active: [currentSession, otherSession], stale: [] });
  });

  it("names each device, its app and when it was last active, and the rest on its own step", () => {
    render(<DevicesSheet onDismiss={onDismiss} visible />);

    expect(screen.getByText("Mina's iPhone")).toBeInTheDocument();
    expect(screen.getByText("This device")).toBeInTheDocument();
    expect(screen.getByText(/^Mobile app 1\.3\.9 · /)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Revoke" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^Pixel 8/ }));

    expect(screen.getAllByText("198.51.100.4 (Nairobi, Kenya)")).toHaveLength(1);
    expect(screen.getAllByText("Mobile app 1.3.9")).toHaveLength(1);
    expect(screen.getByText("First signed in")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign out" })).toBeInTheDocument();
  });

  it("offers no per-device sign-out for the device you are on", () => {
    render(<DevicesSheet onDismiss={onDismiss} visible />);

    fireEvent.click(screen.getByRole("button", { name: /^Mina's iPhone/ }));

    expect(screen.getByText("This device")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Sign out" })).not.toBeInTheDocument();
  });

  it("revokes one device from its own step, after confirming", async () => {
    const mutateAsync = vi.fn().mockResolvedValue(undefined);
    useMutation.mockReturnValue({ isPending: false, mutate: vi.fn(), mutateAsync });

    render(<DevicesSheet onDismiss={onDismiss} visible />);

    fireEvent.click(screen.getByRole("button", { name: /^Pixel 8/ }));
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));

    // The confirmation names the same device the row did.
    expect(screen.getByText("Sign out Pixel 8?")).toBeInTheDocument();
    expect(screen.getByText("It will lose access right away.")).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(within(screen.getByRole("alert")).getByRole("button", { name: "Sign out" }));
    });

    expect(stepUpRun).toHaveBeenCalledTimes(1);
    expect(mutateAsync).toHaveBeenCalledWith({
      actionAccessToken: "fresh-token",
      refreshTokenHash: "hash-other",
    });
  });

  it("keeps the device open but drops the confirmation when identity confirmation is cancelled", async () => {
    const mutateAsync = vi.fn().mockResolvedValue(undefined);
    useMutation.mockReturnValue({ isPending: false, mutate: vi.fn(), mutateAsync });
    stepUpRun.mockResolvedValue(false);

    render(<DevicesSheet onDismiss={onDismiss} visible />);
    fireEvent.click(screen.getByRole("button", { name: /^Pixel 8/ }));
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    await act(async () => {
      fireEvent.click(within(screen.getByRole("alert")).getByRole("button", { name: "Sign out" }));
    });

    // On a phone the confirmation is the system alert: left set, it would pop
    // straight back up after the person cancelled.
    expect(screen.queryByText("Sign out Pixel 8?")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign out" })).toBeInTheDocument();
    expect(mutateAsync).not.toHaveBeenCalled();
  });

  it("puts the two bulk sign-outs on a step that explains the difference", async () => {
    handleExpiredMobileSession.mockResolvedValue(undefined);

    render(<DevicesSheet onDismiss={onDismiss} visible />);

    // Neither destructive action is offered until it is asked for.
    expect(screen.queryByRole("button", { name: /^All devices/ })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Sign out devices" }));

    expect(screen.getByText("You stay signed in here.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^All devices/ }));

    expect(screen.getByText("Sign out all devices?")).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(within(screen.getByRole("alert")).getByRole("button", { name: "Sign out" }));
    });

    await waitFor(() => {
      // Pushes off first, while this device's token is still valid.
      expect(disablePushForCurrentDevice).toHaveBeenCalled();
      expect(signOutMobileSessions).toHaveBeenCalledWith("fresh-token", { scope: "global" });
      expect(handleExpiredMobileSession).toHaveBeenCalledWith();
    });
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(requireMobileCredentialAssurance).toHaveBeenCalledWith("fresh-token");
    expect(stepUpRun).toHaveBeenCalledTimes(1);
  });

  it("signs out other devices without tearing down this one", async () => {
    render(<DevicesSheet onDismiss={onDismiss} visible />);

    fireEvent.click(screen.getByRole("button", { name: "Sign out devices" }));
    fireEvent.click(screen.getByRole("button", { name: /^Other devices/ }));

    await act(async () => {
      fireEvent.click(within(screen.getByRole("alert")).getByRole("button", { name: "Sign out" }));
    });

    await waitFor(() => {
      expect(signOutMobileSessions).toHaveBeenCalledWith("fresh-token", { scope: "others" });
    });
    expect(disablePushForCurrentDevice).not.toHaveBeenCalled();
    expect(handleExpiredMobileSession).not.toHaveBeenCalled();
  });

  it("changes nothing when a bulk sign-out's identity confirmation is cancelled", async () => {
    stepUpRun.mockResolvedValue(false);

    render(<DevicesSheet onDismiss={onDismiss} visible />);

    fireEvent.click(screen.getByRole("button", { name: "Sign out devices" }));
    fireEvent.click(screen.getByRole("button", { name: /^All devices/ }));
    await act(async () => {
      fireEvent.click(within(screen.getByRole("alert")).getByRole("button", { name: "Sign out" }));
    });

    await waitFor(() => expect(stepUpRun).toHaveBeenCalled());
    expect(signOutMobileSessions).not.toHaveBeenCalled();
    expect(disablePushForCurrentDevice).not.toHaveBeenCalled();
    expect(handleExpiredMobileSession).not.toHaveBeenCalled();
  });

  it("disables signing out other devices when this is the only active session", () => {
    mockSessions({ active: [currentSession], stale: [] });

    render(<DevicesSheet onDismiss={onDismiss} visible />);
    fireEvent.click(screen.getByRole("button", { name: "Sign out devices" }));

    expect(screen.getByRole("button", { name: /^Other devices/ })).toBeDisabled();
    expect(screen.getByText("No other devices are signed in.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^All devices/ })).not.toBeDisabled();
  });

  it("collapses stale sessions behind a disclosure instead of listing them", () => {
    mockSessions({ active: [currentSession], stale: [staleSession] });

    render(<DevicesSheet onDismiss={onDismiss} visible />);

    expect(screen.getByText("Inactive devices (1)")).toBeInTheDocument();
  });

  it("steps from a device or the bulk sign-outs back to the list", () => {
    render(<DevicesSheet onDismiss={onDismiss} visible />);
    expect(screen.queryByRole("button", { name: "Back" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^Pixel 8/ }));
    expect(screen.queryByText("Mina's iPhone")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));

    fireEvent.click(screen.getByRole("button", { name: "Sign out devices" }));
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByText("Mina's iPhone")).toBeInTheDocument();
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it("opens on the list again after closing on another step", () => {
    const { rerender } = render(<DevicesSheet onDismiss={onDismiss} visible />);
    fireEvent.click(screen.getByRole("button", { name: "Sign out devices" }));

    rerender(<DevicesSheet onDismiss={onDismiss} visible={false} />);
    rerender(<DevicesSheet onDismiss={onDismiss} visible />);

    expect(screen.getByText("Mina's iPhone")).toBeInTheDocument();
  });

  it("omits the disclosure entirely when nothing is stale", () => {
    render(<DevicesSheet onDismiss={onDismiss} visible />);

    expect(screen.queryByText(/Inactive devices/)).not.toBeInTheDocument();
  });
});
