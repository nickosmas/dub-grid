import { act, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createReactNativeModule,
  emitKeyboardEvent,
  subscribedKeyboardEvents,
} from "../../test/native";

const openInAppBrowser = vi.hoisted(() => vi.fn());

vi.mock("react-native", async () => createReactNativeModule(await import("react")));
vi.mock("expo-splash-screen", () => ({ hideAsync: vi.fn().mockResolvedValue(undefined) }));
vi.mock("../lib/inAppBrowser", () => ({ openInAppBrowser }));
vi.mock("../lib/env", () => ({
  getMobileEnvConfig: () => ({ apiBaseUrl: "https://www.dubgrid.com" }),
}));
vi.mock("../lib/session", () => ({
  loadLastOrg: async () => ({ slug: "calmhaven", name: "Calm Haven", signedIn: true }),
}));

import { clearAppOutage, reportAppOutage } from "../lib/app-outage";
import { AppOutageGate } from "./AppOutageGate";

const TITLE = "The app is unavailable right now";

function renderGate() {
  const client = new QueryClient();
  const invalidate = vi.spyOn(client, "invalidateQueries");
  render(
    <QueryClientProvider client={client}>
      <AppOutageGate>
        <span>the app</span>
      </AppOutageGate>
    </QueryClientProvider>,
  );
  return invalidate;
}

describe("AppOutageGate", () => {
  afterEach(() => act(() => clearAppOutage()));

  it("covers the app during an outage and uncovers it as soon as a request gets through", () => {
    renderGate();
    expect(screen.queryByText(TITLE)).not.toBeInTheDocument();

    act(() => reportAppOutage());
    expect(screen.getByText(TITLE)).toBeInTheDocument();
    expect(
      screen.getByText(
        "We're working to bring it back. You can still see your schedule on the web.",
      ),
    ).toBeInTheDocument();

    act(() => clearAppOutage());
    expect(screen.queryByText(TITLE)).not.toBeInTheDocument();
    expect(screen.getByText("the app")).toBeInTheDocument();
  });

  it("puts away a keyboard that a page underneath opens, only while it shows", async () => {
    const { Keyboard } = await import("react-native");
    const dismiss = vi.mocked(Keyboard.dismiss);
    dismiss.mockClear();
    renderGate();
    expect(dismiss).not.toHaveBeenCalled();

    act(() => reportAppOutage());
    expect(dismiss).toHaveBeenCalledTimes(1);
    act(() => emitKeyboardEvent("keyboardDidShow"));
    expect(dismiss).toHaveBeenCalledTimes(2);

    act(() => clearAppOutage());
    expect(subscribedKeyboardEvents()).toEqual([]);
  });

  it("opens the organization's schedule on the web", async () => {
    renderGate();
    act(() => reportAppOutage());
    await act(async () => {
      fireEvent.click(screen.getByText("Open on the web"));
    });
    expect(openInAppBrowser).toHaveBeenCalledWith(
      "https://calmhaven.dubgrid.com/schedule",
      expect.anything(),
    );
  });

  it("asks the server again on Try again", async () => {
    const invalidate = renderGate();
    act(() => reportAppOutage());
    await act(async () => {
      fireEvent.click(screen.getByText("Try again"));
    });
    expect(invalidate).toHaveBeenCalled();
    expect(screen.getByText(TITLE)).toBeInTheDocument();
  });
});
