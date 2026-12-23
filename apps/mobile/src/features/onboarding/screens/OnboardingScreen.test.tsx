import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createReactNativeModule,
  createSafeAreaContextModule,
  screenScrollToMock,
} from "../../../test/native";

const device = vi.hoisted(() => ({ split: null as { listWidth: number; tall: boolean } | null }));
const routerReplace = vi.fn();
const markHasSeenOnboarding = vi.fn(() => Promise.resolve());
const getPromptPermissionState = vi.fn();
const requestPromptPermission = vi.fn();

vi.mock("react-native", async () => createReactNativeModule(await import("react")));

vi.mock("react-native-safe-area-context", async () =>
  createSafeAreaContextModule(await import("react")),
);

vi.mock("../../../shared/layout/SplitView", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useSplitLayout: () => device.split,
}));

vi.mock("expo-router", () => ({
  router: {
    replace: routerReplace,
  },
}));

// Goes through the hook, not straight to storage: it writes the new value
// into the query cache too, so the launch gate and index route don't keep
// reading a stale first-run flag for the rest of the session.
vi.mock("../../auth/hooks/useHasSeenOnboarding", () => ({
  markHasSeenOnboarding,
}));

vi.mock("../../notifications/lib/push-permission", () => ({
  getPromptPermissionState: (...a: unknown[]) => getPromptPermissionState(...a),
  requestPromptPermission: (...a: unknown[]) => requestPromptPermission(...a),
}));

// The previews render the real Home and Requests components, whose screen
// modules pull in queries, routing and gestures this test does not stand up.
// `OnboardingPreviews.test.tsx` covers what they show.
vi.mock("../components/previews/HomePhonePreview", () => ({
  HomePhonePreview: () => null,
}));
vi.mock("../components/previews/CoverShiftsPreview", () => ({
  CoverShiftsPreview: () => null,
}));
vi.mock("../components/previews/TeamPreview", () => ({
  TeamPreview: () => null,
}));

let OnboardingScreen: (typeof import("./OnboardingScreen"))["default"];
let windowWidth = 0;

beforeAll(async () => {
  OnboardingScreen = (await import("./OnboardingScreen")).default;
  // Imported here rather than at the top: a static react-native import would
  // evaluate its mock before the harness module the factory reads from.
  windowWidth = (await import("react-native")).Dimensions.get("window").width;
});

const SLIDE_COUNT = 3;

async function renderScreen() {
  render(<OnboardingScreen />);
  await act(async () => {});
}

// The emulated ScrollView treats one DOM scroll event as a settled swipe and
// reads the landing offset from `data-scroll-x`.
function swipeToLastSlide() {
  const pager = screen.getByTestId("onboarding-pager");
  pager.dataset.scrollX = String((SLIDE_COUNT - 1) * windowWidth);
  fireEvent.scroll(pager);
}

describe("OnboardingScreen", () => {
  beforeEach(() => {
    routerReplace.mockReset();
    screenScrollToMock.mockClear();
    markHasSeenOnboarding.mockClear();
    getPromptPermissionState.mockReset();
    requestPromptPermission.mockReset();
    device.split = null;
  });

  it("is three slides: the welcome over Home, covering shifts, and the team", async () => {
    await renderScreen();

    const titles = screen.getAllByRole("header").map((heading) => heading.textContent);
    expect(titles).toEqual([
      "Welcome to DubGrid",
      "Cover shifts on the go",
      "Know who you work with",
    ]);
  });

  // Asked after the first sign-in instead, where the step can name the
  // organization and register the device at once.
  it("never asks for notifications", async () => {
    await renderScreen();
    swipeToLastSlide();

    expect(getPromptPermissionState).not.toHaveBeenCalled();
    expect(requestPromptPermission).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: /notifications/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Not now" })).not.toBeInTheDocument();
  });

  it("Skip persists the seen flag and goes straight to sign-in", async () => {
    await renderScreen();

    fireEvent.click(screen.getByRole("button", { name: "Skip" }));

    await vi.waitFor(() => {
      expect(markHasSeenOnboarding).toHaveBeenCalledWith(true);
    });
    expect(routerReplace).toHaveBeenCalledWith("/(auth)/login");
    expect(screenScrollToMock).not.toHaveBeenCalled();
  });

  it("starts on the first slide with an advance action, not a finish action", async () => {
    await renderScreen();

    expect(screen.getByRole("button", { name: "Continue" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Sign in" })).not.toBeInTheDocument();
  });

  // The primary button doubles as advance and finish. If it ever completed on
  // the first slide, every new user would be dropped straight onto login and
  // never see the tour, and the flag is device-local, so never again either.
  it("Continue advances instead of completing onboarding", async () => {
    await renderScreen();

    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    expect(markHasSeenOnboarding).not.toHaveBeenCalled();
    expect(routerReplace).not.toHaveBeenCalled();
  });

  // A programmatic scroll does not reliably report where it landed, so
  // Continue must move the tour on by itself, all the way to the end.
  it("Continue walks every slide without waiting for a scroll event", async () => {
    await renderScreen();

    for (let index = 1; index < SLIDE_COUNT; index += 1) {
      fireEvent.click(screen.getByRole("button", { name: "Continue" }));
      expect(screenScrollToMock).toHaveBeenLastCalledWith({
        x: index * windowWidth,
        animated: true,
      });
    }

    expect(screen.getByRole("button", { name: "Sign in" })).toBeInTheDocument();
  });

  it("the last slide's Sign in finishes the tour on the sign-in screen", async () => {
    await renderScreen();
    swipeToLastSlide();

    fireEvent.click(await screen.findByRole("button", { name: "Sign in" }));

    await vi.waitFor(() => {
      expect(routerReplace).toHaveBeenCalledWith("/(auth)/login");
    });
    expect(markHasSeenOnboarding).toHaveBeenCalledWith(true);
  });

  it("drops Skip on the last slide, where Sign in is the way on", async () => {
    await renderScreen();
    swipeToLastSlide();

    await screen.findByRole("button", { name: "Sign in" });
    expect(screen.queryByRole("button", { name: "Skip" })).not.toBeInTheDocument();
  });

  // One page across both halves, as on a phone, never the words on one half
  // and the slides on a card on the other (owner, 2026-12-21).
  it("splits at the fold on an iPhone Duo opened out: the slide's words on the left, its screen on the right", async () => {
    device.split = { listWidth: 400, tall: false };
    await renderScreen();

    // The words stand once, on the left half; the pager holds only the screens.
    expect(screen.getAllByRole("header").map((heading) => heading.textContent)).toEqual([
      "Welcome to DubGrid",
    ]);
    expect(
      screen.getByText("Your schedule, shift requests and team updates in one place."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Skip" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(screenScrollToMock).toHaveBeenLastCalledWith({ x: windowWidth, animated: true });
  });
});
