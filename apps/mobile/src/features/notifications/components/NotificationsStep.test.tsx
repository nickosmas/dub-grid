import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createReactNativeModule, createSafeAreaContextModule } from "../../../test/native";

vi.mock("react-native", async () => createReactNativeModule(await import("react")));
vi.mock("react-native-safe-area-context", async () =>
  createSafeAreaContextModule(await import("react")),
);
vi.mock("expo-status-bar", () => ({ StatusBar: () => null }));

const mocks = vi.hoisted(() => ({
  session: { accessToken: null as string | null },
  bootstrap: undefined as unknown,
  permission: vi.fn(),
  records: vi.fn(),
  save: vi.fn(),
  turnOn: vi.fn(),
}));

vi.mock("../../../shared/providers/AuthSessionProvider", () => ({
  useSessionState: () => mocks.session,
}));
vi.mock("../../auth/hooks/useBootstrap", () => ({
  useBootstrap: () => ({ data: mocks.bootstrap }),
}));
vi.mock("../../../shared/lib/access-token", () => ({
  getUserIdFromAccessToken: (token: string | null) => (token ? "user-1" : null),
}));
vi.mock("../lib/push-permission", () => ({
  getPromptPermissionState: () => mocks.permission(),
}));
vi.mock("../../../shared/lib/session", () => ({
  loadNotificationsAsk: () => mocks.records(),
  saveNotificationsAsk: (...args: unknown[]) => mocks.save(...args),
}));
vi.mock("../hooks/useTurnOnNotifications", () => ({
  useTurnOnNotifications: () => mocks.turnOn,
}));

import {
  decideNotificationsStep,
  forgetNotificationsStepDecisions,
} from "../lib/notifications-step-decision";
import { NotificationsStep } from "./NotificationsStep";

function bootstrapFor(canApproveShiftRequests: boolean) {
  return {
    currentOrg: { id: "org-1", name: "Calm Haven", timezone: "America/Los_Angeles" },
    permissions: { canApproveShiftRequests },
  };
}

async function renderStep() {
  render(<NotificationsStep />);
  await act(async () => {});
}

describe("NotificationsStep", () => {
  beforeEach(() => {
    mocks.session.accessToken = "token";
    mocks.bootstrap = bootstrapFor(false);
    mocks.permission.mockReset().mockResolvedValue("undetermined");
    mocks.records.mockReset().mockResolvedValue({});
    mocks.save.mockReset().mockResolvedValue(undefined);
    mocks.turnOn.mockReset().mockResolvedValue("allowed");
    forgetNotificationsStepDecisions();
  });

  it("is the first thing drawn when it was decided before the app opened", async () => {
    await decideNotificationsStep("user-1");
    render(<NotificationsStep />);

    expect(screen.getByRole("header")).toHaveTextContent("Turn on notifications");
  });

  it("asks once after sign-in, naming the organization", async () => {
    await renderStep();

    expect(screen.getAllByRole("header").map((header) => header.textContent)).toEqual([
      "Turn on notifications",
    ]);
    expect(
      screen.getByText("Hear the moment your shifts change or a request is answered."),
    ).toBeInTheDocument();
    // Nothing the page already says: not who posts the schedule, nor where the settings are.
    expect(screen.queryByText(/posts your schedule/)).toBeNull();
    expect(screen.queryByText(/Profile/)).toBeNull();
    expect(screen.getByRole("button", { name: "Turn on notifications" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Not now" })).toBeInTheDocument();
  });

  it("shows what will arrive", async () => {
    await renderStep();

    expect(screen.getByText(/^Your schedule for .+ changed$/)).toBeInTheDocument();
    expect(screen.getByText("Pickup request approved")).toBeInTheDocument();
    expect(screen.getByText("Swap request for you")).toBeInTheDocument();
  });

  it("shows a manager a request to approve among them", async () => {
    mocks.bootstrap = bootstrapFor(true);
    await renderStep();

    expect(screen.getByText("Pickup request to approve")).toBeInTheDocument();
    expect(screen.queryByText("Swap request for you")).not.toBeInTheDocument();
  });

  it("never shows signed out", async () => {
    mocks.session.accessToken = null;
    await renderStep();

    expect(mocks.permission).not.toHaveBeenCalled();
    expect(screen.queryByText("Turn on notifications")).not.toBeInTheDocument();
  });

  it("skips without a trace where the phone can't ask or already answered", async () => {
    for (const permission of ["granted", "denied", "unsupported"]) {
      mocks.permission.mockResolvedValue(permission);
      forgetNotificationsStepDecisions();
      const { unmount } = render(<NotificationsStep />);
      await act(async () => {});
      expect(screen.queryByText("Turn on notifications")).not.toBeInTheDocument();
      unmount();
    }
  });

  it("never shows twice to the same person on this device", async () => {
    mocks.records.mockResolvedValue({ "user-1": { answer: "later" } });
    await renderStep();

    expect(screen.queryByText("Turn on notifications")).not.toBeInTheDocument();
  });

  it("Turn on notifications hands over to the OS prompt and keeps the answer", async () => {
    await renderStep();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Turn on notifications" }));
    });

    expect(mocks.turnOn).toHaveBeenCalledTimes(1);
    expect(mocks.save).toHaveBeenCalledWith("user-1", { answer: "allowed" });
    await waitFor(() =>
      expect(screen.queryByText("Turn on notifications")).not.toBeInTheDocument(),
    );
  });

  it("Not now goes straight on without the OS prompt", async () => {
    await renderStep();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Not now" }));
    });

    expect(mocks.turnOn).not.toHaveBeenCalled();
    expect(mocks.save).toHaveBeenCalledWith("user-1", { answer: "later" });
    await waitFor(() =>
      expect(screen.queryByText("Turn on notifications")).not.toBeInTheDocument(),
    );
  });
});
