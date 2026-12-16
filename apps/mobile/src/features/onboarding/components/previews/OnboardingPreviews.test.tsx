import { render, screen } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { createReactNativeModule, createScreenModule } from "../../../../test/native";

// The previews import the Home and Requests screen modules for their cards,
// so the screens' own dependencies are stubbed the way their tests stub them.
// None of these is called: the previews render the cards, not the screens.
vi.mock("react-native", async () => createReactNativeModule(await import("react")));

vi.mock("@expo/vector-icons/Ionicons", () => ({
  default: () => null,
}));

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
    expect(screen.getByLabelText("On duty, 5h 49m left")).toBeInTheDocument();
    expect(screen.getByLabelText("Your week")).toBeInTheDocument();
  });
});

describe("TeamPreview", () => {
  it("shows your shift card, then shift detail's Working with by name and job pill", () => {
    render(<TeamPreview />);

    expect(screen.getByText("Working with")).toBeInTheDocument();
    expect(screen.getByText("On duty")).toBeInTheDocument();
    expect(screen.getByText("Chloe Park")).toBeInTheDocument();
    expect(screen.getByText("CP")).toBeInTheDocument();
    expect(screen.getByText("Supervisor")).toBeInTheDocument();
    // Everyone shares your shift and area, so only the card above names them.
    expect(screen.getAllByText("Day Shift")).toHaveLength(1);
    expect(screen.getAllByText("Sheltered Care")).toHaveLength(1);
  });
});

describe("CoverShiftsPreview", () => {
  it("shows the Available list with an open shift to claim", () => {
    render(<CoverShiftsPreview />);

    expect(screen.getAllByText("Day Shift").length).toBeGreaterThan(0);
    expect(screen.getByText("Skilled Nursing · 1 needed")).toBeInTheDocument();
    // The stage is decorative and hidden from assistive tech, so the role
    // query has to look past `aria-hidden`.
    expect(screen.getByRole("button", { name: "Claim", hidden: true })).toBeInTheDocument();
  });

  it("adds a teammate's swap to answer, and nothing more", () => {
    render(<CoverShiftsPreview />);

    expect(screen.getByText("Chloe Park").parentElement).toHaveTextContent(
      "Chloe Park asked you to swap shifts",
    );
    expect(screen.getByText("Chloe Park's shift")).toBeInTheDocument();
    expect(screen.getByText("Your shift")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Accept", hidden: true })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Decline", hidden: true })).toBeInTheDocument();

    expect(screen.queryByText("Pending approval")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Cancel request", hidden: true }),
    ).not.toBeInTheDocument();
  });

  it("leaves the page title and tab strip behind", () => {
    render(<CoverShiftsPreview />);

    expect(screen.queryByText("Requests")).not.toBeInTheDocument();
    expect(screen.queryByText("Available")).not.toBeInTheDocument();
  });
});
