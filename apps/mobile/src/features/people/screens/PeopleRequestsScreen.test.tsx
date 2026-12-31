import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createReactNativeModule, createScreenModule } from "../../../test/native";
import PeopleRequestsScreen from "./PeopleRequestsScreen";

const { nav, requests } = vi.hoisted(() => ({
  nav: { params: {} as Record<string, string>, push: vi.fn() },
  requests: vi.fn(),
}));
vi.mock("react-native", async () => createReactNativeModule(await import("react")));
vi.mock("expo-router", () => ({
  router: { push: nav.push },
  Stack: { Screen: () => null },
  useIsFocused: () => true,
  useLocalSearchParams: () => nav.params,
}));
vi.mock("../../../shared/components/Screen", async () => createScreenModule(await import("react")));
vi.mock("../../../shared/lib/api", () => ({
  getAdminProfileChangeRequests: requests,
  getManagementUsers: async () => ({ managementUsers: [] }),
  getPeople: async () => ({ people: [] }),
  updateProfileChangeRequest: vi.fn(),
}));
vi.mock("../../auth/hooks/useAccessToken", () => ({ useAccessToken: () => "token" }));
vi.mock("../../auth/hooks/useBootstrap", () => ({
  useBootstrap: () => ({
    data: {
      user: { id: "omar" },
      currentOrg: { timezone: "America/Los_Angeles" },
      permissions: { canManageEmployees: true },
    },
    isLoading: false,
    error: null,
    refetch: vi.fn(),
  }),
}));
vi.mock("../../../shared/providers/ToastProvider", () => ({
  useToast: () => ({ pushToast: vi.fn() }),
}));
vi.mock("../../profile/hooks/useMobileStepUpAction", () => ({
  useMobileStepUpAction: () => ({ run: vi.fn(), active: false, sheet: null }),
}));

const request = (id: string, name: string, overrides: Record<string, unknown> = {}) => ({
  id,
  type: "profile_update",
  status: "pending",
  requesterUserId: id,
  requesterEmployeeId: null,
  requesterName: `${name} Nair`,
  requestedChanges: { lastName: "Raman" },
  currentValues: { firstName: name, lastName: "Nair" },
  requestNote: "",
  resolverUserId: null,
  resolverName: null,
  resolverNote: "",
  resolvedAt: null,
  cancelledAt: null,
  createdAt: "2025-12-29T21:12:00Z",
  updatedAt: "2025-12-29T21:12:00Z",
  ...overrides,
});
const ANSWERED = request("ana", "Ana", {
  status: "approved",
  resolverUserId: "lena",
  resolverName: "Lena Novak",
  resolvedAt: "2025-11-04T18:00:00Z",
});

function renderScreen(view: "waiting" | "past") {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <PeopleRequestsScreen view={view} />
    </QueryClientProvider>,
  );
}

describe("PeopleRequestsScreen", () => {
  beforeEach(() => {
    nav.params = {};
    nav.push.mockReset();
    requests.mockReset().mockImplementation(async (_token, _signal, status) => ({
      requests:
        status === "past"
          ? [ANSWERED]
          : [
              request("late", "Priya"),
              request("early", "Elena", { createdAt: "2025-12-26T18:00:00Z" }),
            ],
    }));
  });

  it("lists the longest waiting first, with the past ones a tap away", async () => {
    renderScreen("waiting");
    await screen.findByText("Elena Nair");
    const names = screen.getAllByText(/ Nair$/).map((name) => name.textContent);
    expect(names).toEqual(["Elena Nair", "Priya Nair"]);
    fireEvent.click(await screen.findByRole("button", { name: /Past requests/ }));
    expect(nav.push).toHaveBeenCalledWith("/(tabs)/people/history");
  });

  it("groups past requests by when they were answered", async () => {
    renderScreen("past");
    expect(await screen.findByText(/^November/)).toBeInTheDocument();
    expect(screen.getByText("Name changed to Ana Raman")).toBeInTheDocument();
    expect(screen.getByText("Approved")).toBeInTheDocument();
  });

  it("opens the request an alert points at, even once it's answered", async () => {
    nav.params = { requestId: "ana" };
    renderScreen("waiting");
    expect(await screen.findByText("Lena Novak approved it")).toBeInTheDocument();
  });

  it("never reads a failed load as nothing waiting", async () => {
    requests.mockRejectedValue(new Error("offline"));
    renderScreen("waiting");
    expect(await screen.findByText("Couldn't load the requests")).toBeInTheDocument();
    expect(screen.queryByText("No requests waiting")).toBeNull();
  });
});
