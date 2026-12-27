import { render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createReactNativeModule, createScreenModule } from "../../../../test/native";

// The previews import the Home and Requests screen modules for their cards,
// so the screens' own dependencies are stubbed the way their tests stub them.
// None of these is called: the previews render the cards, not the screens.
// Every View measures wide enough for the Duo's frame to draw what it holds.
vi.mock("react-native", async () =>
  createReactNativeModule(await import("react"), { layoutWidth: 1000 }),
);

vi.mock("@tanstack/react-query", () => ({
  onlineManager: {
    isOnline: () => true,
  },
  keepPreviousData: (previousData: unknown) => previousData,
  useInfiniteQuery: vi.fn(),
  useMutation: vi.fn(),
  useQuery: vi.fn(),
  useQueryClient: vi.fn(),
}));

vi.mock("expo-router", () => ({
  router: {
    push: vi.fn(),
  },
  useLocalSearchParams: vi.fn(() => ({})),
  useIsFocused: () => true,
}));

vi.mock("../../../../shared/components/Screen", async () =>
  createScreenModule(await import("react")),
);

vi.mock("../../../auth/hooks/useAccessToken", () => ({
  useAccessToken: vi.fn(),
}));

vi.mock("../../../auth/hooks/useBootstrap", () => ({
  useBootstrap: vi.fn(() => ({ data: undefined })),
}));

vi.mock("../../../../shared/providers/ToastProvider", () => ({
  useToast: () => ({
    pushToast: vi.fn(),
  }),
}));

// The device the tour runs on: a phone, or an iPhone Duo open or closed.
const device = vi.hoisted(() => ({
  split: null as { tall: boolean } | null,
  insets: { top: 0, right: 0, bottom: 0, left: 0 },
}));

vi.mock("../../../../shared/layout/SplitView", () => ({
  useSplitLayout: () => device.split,
}));

vi.mock("react-native-safe-area-context", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useSafeAreaInsets: () => device.insets,
}));

afterEach(() => {
  device.split = null;
  device.insets = { top: 0, right: 0, bottom: 0, left: 0 };
});

let HomePhonePreview: (typeof import("./HomePhonePreview"))["HomePhonePreview"];
let TeamPreview: (typeof import("./TeamPreview"))["TeamPreview"];
let CoverShiftsPreview: (typeof import("./CoverShiftsPreview"))["CoverShiftsPreview"];

beforeAll(async () => {
  ({ HomePhonePreview } = await import("./HomePhonePreview"));
  ({ TeamPreview } = await import("./TeamPreview"));
  ({ CoverShiftsPreview } = await import("./CoverShiftsPreview"));
}, 60_000);

describe("HomePhonePreview", () => {
  it("draws Home's top live: the greeting, this week's hours and its caption", () => {
    render(<HomePhonePreview />);

    expect(screen.getByText("9:41")).toBeInTheDocument();
    expect(screen.getByRole("header", { hidden: true })).toHaveTextContent(
      /^(Hello|Good morning|Good afternoon|Good evening)$/,
    );
    expect(screen.getByLabelText("34 hours scheduled")).toBeInTheDocument();
    expect(screen.getByText(/^4 shifts · /)).toBeInTheDocument();
  });

  // Before sign-in the phone doesn't know who is holding it: a sample name
  // would greet a stranger by someone else's name.
  it("names nobody before sign-in", () => {
    render(<HomePhonePreview />);

    expect(screen.getByRole("header", { hidden: true }).textContent).not.toMatch(/,/);
  });

  it("shows today's shift on duty over the week's list", () => {
    render(<HomePhonePreview />);

    expect(screen.getByText("On duty")).toBeInTheDocument();
    expect(screen.getByLabelText("5h 49m left")).toBeInTheDocument();
    expect(screen.getByLabelText("Your week")).toBeInTheDocument();
  });
});

describe("HomePhonePreview on an iPhone Duo", () => {
  it("draws a phone on a phone", () => {
    render(<HomePhonePreview />);

    expect(screen.getByTestId("preview-status-bar-iphone")).toBeInTheDocument();
    expect(screen.queryByTestId("preview-duo-open")).not.toBeInTheDocument();
  });

  it("draws the Duo open when it is open, wide or tall", () => {
    for (const tall of [false, true]) {
      device.split = { tall };
      const { unmount } = render(<HomePhonePreview />);

      expect(screen.getByTestId("preview-duo-open")).toBeInTheDocument();
      // The day pane lists who works with you under the shift, as Home's does.
      expect(screen.getByText("Working with you")).toBeInTheDocument();
      expect(screen.getByText("Chloe Park")).toBeInTheDocument();
      expect(screen.queryByTestId("preview-status-bar-iphone")).not.toBeInTheDocument();
      unmount();
    }
  });

  it("draws the Duo closed when it is closed, its side column beside the screen", () => {
    device.insets = { top: 0, right: 64, bottom: 20, left: 0 };
    render(<HomePhonePreview />);

    expect(screen.getByTestId("preview-duo-closed")).toBeInTheDocument();
    expect(screen.queryByTestId("preview-status-bar-iphone")).not.toBeInTheDocument();
  });
});

describe("TeamPreview", () => {
  it("shows your shift card, then shift detail's Working with by name and job pill", () => {
    render(<TeamPreview />);

    expect(screen.getByText("Working with you")).toBeInTheDocument();
    expect(screen.getByText("On duty")).toBeInTheDocument();
    expect(screen.getByText("Chloe Park")).toBeInTheDocument();
    expect(screen.getByText("CP")).toBeInTheDocument();
    expect(screen.getByText("Supervisor")).toBeInTheDocument();
    // The page is named Shift, its date in the card's corner.
    expect(screen.getByText("Shift")).toBeInTheDocument();
    // On duty, a shift can't be dropped or swapped, so the app offers neither.
    expect(screen.queryByText("Drop shift")).toBeNull();
    // Everyone shares your shift and area, so only the card above names them.
    expect(screen.getAllByText("Day Shift")).toHaveLength(1);
    expect(screen.getAllByText("Sheltered Care")).toHaveLength(1);
  });
});

describe("CoverShiftsPreview", () => {
  it("shows the Requests page a staff member has, in a phone: tiles over what needs them", () => {
    render(<CoverShiftsPreview />);

    expect(screen.getByTestId("preview-requests-phone")).toBeInTheDocument();
    expect(screen.getByText("Requests")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Needs you, 2", hidden: true })).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Open shifts, 2", hidden: true }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Your requests, 1", hidden: true }),
    ).toBeInTheDocument();
    expect(
      screen.getAllByText("Needs you").find((node) => node.getAttribute("role") === "header"),
    ).toBeInTheDocument();
    // Asked of you, a row names only who asked.
    expect(
      screen.getByRole("button", { name: /^Chloe Park swaps with You\./, hidden: true }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /^Ethan Hall \u2192 You\./, hidden: true }),
    ).toBeInTheDocument();
    // A row only reads: its answers wait in the sheet it opens.
    expect(screen.queryByRole("button", { name: "Accept", hidden: true })).toBeNull();
  });

  it("opens the swap beside the list on the open iPhone Duo, for you to answer", () => {
    device.split = { tall: false };
    render(<CoverShiftsPreview />);

    expect(screen.getByRole("button", { name: "Needs you, 1", hidden: true })).toBeInTheDocument();
    // The phone's card, with who else works the two shifts always open under it.
    expect(screen.getByText("Chloe Park")).toBeInTheDocument();
    expect(screen.getByText("asked you to swap shifts")).toBeInTheDocument();
    expect(screen.getByText(/others? on these shifts$/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Accept", hidden: true })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Decline", hidden: true })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Approve", hidden: true })).not.toBeInTheDocument();
    expect(screen.getByText("Past requests")).toBeInTheDocument();
  });
});
