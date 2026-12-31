import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { formatReturnDate } from "@dubgrid/domain";
import { addDaysToIsoDate, getIsoDateInTimeZone } from "@dubgrid/schedule-core";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mobileQueryKeys } from "../../../shared/lib/mobile-query-keys";
import { createReactNativeModule, createScreenModule } from "../../../test/native";

const useMutation = vi.fn();
const useQuery = vi.fn();
const useQueryClient = vi.fn();
const useAccessToken = vi.fn();
const useBootstrap = vi.fn();
const pushToast = vi.fn();
const routerPush = vi.fn();

// The identity check a role change needs (F-249) runs the action straight away here.
vi.mock("../../profile/hooks/useMobileStepUpAction", () => ({
  useMobileStepUpAction: () => ({
    run: (action: (accessToken: string) => Promise<unknown>) =>
      action("fresh-token").then(() => true),
    active: false,
    sheet: null,
  }),
}));

vi.mock("react-native", async () => createReactNativeModule(await import("react")));

vi.mock("@tanstack/react-query", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-query")>();

  return {
    ...actual,
    onlineManager: {
      ...actual.onlineManager,
      isOnline: () => true,
    },
    useMutation,
    useQuery,
    // The roster's actions sheet invalidates through the client directly, and
    // the real hook needs a provider this harness doesn't mount.
    useQueryClient,
  };
});

// The native header's search field and bar buttons, as plain elements a test
// can find by label and press.
vi.mock("expo-router", async () => {
  const React = await import("react");
  type ButtonProps = { accessibilityLabel?: string; onPress?: () => void; children?: unknown };
  const Toolbar = Object.assign(
    ({ children }: { children?: React.ReactNode }) =>
      React.createElement(React.Fragment, null, children),
    {
      Button: ({ accessibilityLabel, onPress }: ButtonProps) =>
        React.createElement("button", { "aria-label": accessibilityLabel, onClick: onPress }),
      Badge: () => null,
    },
  );
  const SearchBar = ({
    placeholder,
    onChangeText,
  }: {
    placeholder?: string;
    onChangeText?: (event: { nativeEvent: { text: string } }) => void;
  }) =>
    React.createElement("input", {
      "aria-label": placeholder,
      onChange: (event: { target: { value: string } }) =>
        onChangeText?.({ nativeEvent: { text: event.target.value } }),
    });
  return {
    router: { push: routerPush },
    Stack: { Toolbar, SearchBar, Screen: () => null },
    useIsFocused: () => true,
    useLocalSearchParams: () => ({}),
  };
});

vi.mock("../../../shared/components/Screen", async () => createScreenModule(await import("react")));

vi.mock("../../auth/hooks/useAccessToken", () => ({
  useAccessToken,
}));

vi.mock("../../auth/hooks/useBootstrap", () => ({
  useBootstrap,
}));

vi.mock("../../../shared/providers/ToastProvider", () => ({
  useToast: () => ({
    pushToast,
  }),
}));

let PeopleScreen: (typeof import("./PeopleScreen"))["default"];

beforeAll(async () => {
  PeopleScreen = (await import("./PeopleScreen")).default;
});

describe("PeopleScreen", () => {
  beforeEach(() => {
    useMutation.mockReset();
    useQuery.mockReset();
    useQueryClient.mockReset();
    useQueryClient.mockReturnValue({ invalidateQueries: vi.fn() });
    useAccessToken.mockReset();
    useBootstrap.mockReset();
    pushToast.mockReset();
    routerPush.mockReset();

    useAccessToken.mockReturnValue("token-123");
    useBootstrap.mockReturnValue({
      data: {
        currentOrg: { labels: { department: "Departments" } },
        focusAreas: [
          {
            id: 2,
            name: "Skilled Nursing",
          },
          {
            id: 5,
            name: "Memory Care",
          },
        ],
        departments: [
          {
            id: 10,
            name: "Clinical Leadership",
            abbr: "CL",
            type: "management",
          },
          {
            id: 11,
            name: "Operations",
            abbr: "OPS",
            type: "management",
          },
        ],
        permissions: {
          canManageEmployees: true,
        },
      },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    } as never);
    useMutation.mockReturnValue({
      error: null,
      isPending: false,
      mutate: vi.fn(),
    });
  });

  function buildPerson(overrides: Record<string, unknown>) {
    return {
      firstName: "Mina",
      lastName: "Diaz",
      phone: "555-0100",
      email: "mina@dubgrid.com",
      status: "active",
      employmentType: "full_time",
      certificationId: null,
      focusAreaIds: [],
      roleIds: [],
      departmentIds: [],
      deptAdminIds: [],
      managementDepartmentIds: [],
      managementDeptAdminIds: [],
      seniority: 1,
      userId: null,
      pendingInvitation: null,
      contactNotes: "",
      statusChangedAt: "2026-04-24T12:00:00.000Z",
      statusNote: "",
      version: 7,
      ...overrides,
    };
  }

  function buildManagementUser(overrides: Record<string, unknown>) {
    return {
      source: "member",
      userId: null,
      employeeId: null,
      employeeStatus: null,
      firstName: "Nora",
      lastName: "Blake",
      email: "nora@dubgrid.com",
      phone: "",
      orgRole: "admin",
      managementDepartmentIds: [10],
      managementDeptAdminIds: [],
      updatedAt: null,
      invitationId: null,
      invitationExpiresAt: null,
      ...overrides,
    };
  }

  /** A directory with both halves populated, for the tab-scoped filters. */
  function mockManagementRoster() {
    useBootstrap.mockReturnValue({
      data: {
        currentOrg: { labels: { department: "Departments" } },
        focusAreas: [{ id: 2, name: "Skilled Nursing" }],
        certifications: [{ id: 3, name: "RN" }],
        departments: [{ id: 10, name: "Clinical Leadership", abbr: "CL", type: "management" }],
        user: { id: "user-1" },
        permissions: {
          canManageEmployees: true,
          canManageManagementAccess: true,
        },
      },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    } as never);
    useQuery.mockReturnValue({
      data: {
        people: [
          buildPerson({ id: "emp-1", firstName: "Mina", lastName: "Diaz" }),
          buildPerson({ id: "emp-2", firstName: "June", lastName: "Patel", seniority: 2 }),
        ],
        managementUsers: [
          buildManagementUser({
            id: "mgmt-1",
            userId: "user-9",
            firstName: "Nora",
            lastName: "Blake",
            orgRole: "super_admin",
          }),
          buildManagementUser({
            id: "mgmt-2",
            source: "pending_invite",
            firstName: "Ida",
            lastName: "Shaw",
            email: "ida@dubgrid.com",
            orgRole: "admin",
          }),
        ],
      },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    });
  }

  it("shows the loading state while the directory is being fetched", async () => {
    useQuery.mockReturnValue({
      data: undefined,
      error: null,
      isFetching: false,
      isLoading: true,
      refetch: vi.fn(),
    });

    render(<PeopleScreen />);

    // Held back briefly so a fast response never flashes a skeleton.
    expect(screen.queryByTestId("skeleton")).not.toBeInTheDocument();

    expect(await screen.findByTestId("skeleton")).toBeInTheDocument();
    expect(screen.queryByText("Loading directory")).not.toBeInTheDocument();
  });

  it("shows a locked state when the user lacks directory access", () => {
    useQuery.mockReturnValue({
      data: undefined,
      error: new Error("Unauthorized"),
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    });

    render(<PeopleScreen />);

    expect(screen.getByText("Directory unavailable")).toBeInTheDocument();
  });

  it("shows the empty state when the organization has no teammates yet", () => {
    useQuery.mockReturnValue({
      data: {
        people: [],
      },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    });

    render(<PeopleScreen />);

    expect(screen.getByText("No teammates yet")).toBeInTheDocument();
  });

  it("offers a retry when only the management roster fails to load", () => {
    mockManagementRoster();
    const people = useQuery();
    const refetchManagement = vi.fn();
    useQuery.mockImplementation(({ queryKey }: { queryKey: readonly unknown[] }) =>
      JSON.stringify(queryKey) === JSON.stringify(mobileQueryKeys.managementUsers("token-123"))
        ? {
            data: undefined,
            error: new Error("boom"),
            isFetching: false,
            isLoading: false,
            refetch: refetchManagement,
          }
        : people,
    );

    render(<PeopleScreen />);

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(refetchManagement).toHaveBeenCalled();
  });

  it("tries the requests again along with the people", () => {
    const refetches = new Map<string, ReturnType<typeof vi.fn>>();
    useQuery.mockImplementation(({ queryKey }: { queryKey: readonly unknown[] }) => {
      const key = JSON.stringify(queryKey);
      if (!refetches.has(key)) refetches.set(key, vi.fn());
      return {
        data: undefined,
        error: new Error("boom"),
        isFetching: false,
        isLoading: false,
        refetch: refetches.get(key),
      };
    });

    render(<PeopleScreen />);

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    for (const key of [
      mobileQueryKeys.adminProfileChangeRequests("token-123"),
      mobileQueryKeys.pastAdminProfileChangeRequests("token-123"),
    ]) {
      expect(refetches.get(JSON.stringify(key))).toHaveBeenCalledOnce();
    }
  });

  const nameChange = {
    id: "request-1",
    type: "profile_update",
    status: "pending",
    requesterName: "Dana Reed",
    requesterUserId: "user-7",
    requesterEmployeeId: null,
    requestedChanges: { lastName: "Cole" },
    currentValues: { firstName: "Dana", lastName: "Reed" },
    requestNote: "I got married.",
    resolverUserId: null,
    resolverNote: "",
    resolvedAt: null,
    cancelledAt: null,
    createdAt: "2026-04-24T12:00:00.000Z",
    updatedAt: "2026-04-24T12:00:00.000Z",
  };

  function mockPeopleRequests(waiting: unknown[], past: unknown[]) {
    mockManagementRoster();
    const people = useQuery();
    const waitingKey = JSON.stringify(mobileQueryKeys.adminProfileChangeRequests("token-123"));
    const pastKey = JSON.stringify(mobileQueryKeys.pastAdminProfileChangeRequests("token-123"));
    useQuery.mockImplementation(({ queryKey }: { queryKey: readonly unknown[] }) => {
      const key = JSON.stringify(queryKey);
      if (key === waitingKey) return { ...people, data: { requests: waiting } };
      if (key === pastKey) return { ...people, data: { requests: past } };
      return people;
    });
  }

  it("leads with the waiting requests, and opens one with its note", () => {
    mockPeopleRequests([nameChange], [{ ...nameChange, id: "old", status: "approved" }]);
    render(<PeopleScreen />);

    expect(screen.queryByText("Past requests")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^Dana Reed. Change name to Dana Cole/ }));
    expect(screen.getByText("I got married.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    expect(screen.getByText("Approve Dana Reed's name change?")).toBeInTheDocument();
    expect(screen.getByText("Their name changes to Dana Cole right away.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Account requests, 1" }));
    expect(routerPush).toHaveBeenCalledWith("/(tabs)/people/requests");
  });

  it("keeps the way to past requests when nothing waits, and shows nothing without any", () => {
    mockPeopleRequests([], [{ ...nameChange, status: "approved" }]);
    const { unmount } = render(<PeopleScreen />);
    expect(screen.queryByTestId("people-requests-card")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Past requests/ }));
    expect(routerPush).toHaveBeenCalledWith("/(tabs)/people/history");
    unmount();

    mockPeopleRequests([], []);
    render(<PeopleScreen />);
    expect(screen.queryByRole("button", { name: /Past requests/ })).toBeNull();
  });

  it("shows plain person rows and opens details by tapping a user", () => {
    useQuery.mockReturnValue({
      data: {
        people: [
          {
            id: "emp-1",
            firstName: "Mina",
            lastName: "Diaz",
            orgRole: "admin",
            phone: "555-0100",
            email: "mina@dubgrid.com",
            status: "active",
            certificationId: null,
            focusAreaIds: [2],
            roleIds: [3],
            departmentIds: [4],
            deptAdminIds: [],
            seniority: 1,
            userId: null,
            pendingInvitation: null,
            contactNotes: "Weekend availability",
            statusChangedAt: "2026-04-24T12:00:00.000Z",
            statusNote: "",
            version: 7,
          },
        ],
      },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    });

    render(<PeopleScreen />);

    // An admin is marked by the star alone, named for screen readers.
    expect(screen.getByLabelText("Admin")).toBeInTheDocument();
    expect(screen.queryByText("Admin")).not.toBeInTheDocument();
    expect(screen.getByText("Skilled Nursing")).toBeInTheDocument();
    expect(screen.queryByText("Details")).not.toBeInTheDocument();

    fireEvent.click(screen.getByText("Mina Diaz"));

    expect(routerPush).toHaveBeenCalledWith({
      pathname: "/person/[id]",
      params: { id: "emp-1" },
    });
  });

  // Every roster row opens the one profile page there is: your own goes to the
  // profile tab, everyone else's to their staff profile, which carries their
  // management access along with the rest of their record. There used to be a
  // second profile screen behind these rows saying a subset of the same thing.
  it("opens management rows in the one profile page there is", () => {
    useBootstrap.mockReturnValue({
      data: {
        currentOrg: { labels: { department: "Departments" } },
        focusAreas: [],
        departments: [{ id: 10, name: "Clinical Leadership", abbr: "CL", type: "management" }],
        user: { id: "user-1" },
        permissions: {
          canManageEmployees: true,
          canManageManagementAccess: true,
        },
      },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    } as never);
    // One object serves both `useQuery` calls the screen makes.
    useQuery.mockReturnValue({
      data: {
        people: [],
        managementUsers: [
          {
            id: "mgmt-1",
            source: "member",
            userId: "user-1",
            employeeId: null,
            employeeStatus: null,
            firstName: "Mina",
            lastName: "Diaz",
            email: "mina@dubgrid.com",
            phone: "",
            orgRole: "super_admin",
            managementDepartmentIds: [10],
            managementDeptAdminIds: [],
            updatedAt: null,
            invitationId: null,
            invitationExpiresAt: null,
          },
          {
            id: "mgmt-2",
            source: "member",
            userId: "user-2",
            employeeId: "emp-2",
            employeeStatus: null,
            firstName: "Ava",
            lastName: "Cole",
            email: "ava@dubgrid.com",
            phone: "",
            orgRole: "admin",
            managementDepartmentIds: [10],
            managementDeptAdminIds: [],
            updatedAt: null,
            invitationId: null,
            invitationExpiresAt: null,
          },
        ],
      },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    });

    render(<PeopleScreen />);

    fireEvent.click(screen.getByLabelText(/^Open people filters and sort/));
    fireEvent.click(screen.getByText("Administrative Teams"));
    fireEvent.click(screen.getByText("Done"));

    // Your own row reads "Name (You)", as the web's lists do; nobody else's.
    expect(screen.getAllByText("(You)")).toHaveLength(1);
    expect(screen.getByRole("button", { name: /^Mina Diaz\s*\(You\)/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Ava Cole/ })).toBeInTheDocument();

    fireEvent.click(screen.getByText("Mina Diaz"));
    expect(routerPush).toHaveBeenCalledWith("/(tabs)/profile");

    routerPush.mockClear();
    fireEvent.click(screen.getByText("Ava Cole"));
    expect(routerPush).toHaveBeenCalledWith({
      pathname: "/person/[id]",
      params: { id: "emp-2" },
    });
  });

  // A management-only invitation has no `employees` row until it is accepted,
  // so there is no staff profile to open — and no second profile screen to
  // fall back on any more. Its actions come up on the roster instead.
  it("opens an actions sheet for a management user with no staff profile", () => {
    useBootstrap.mockReturnValue({
      data: {
        currentOrg: { labels: { department: "Departments" } },
        focusAreas: [],
        departments: [{ id: 10, name: "Clinical Leadership", abbr: "CL", type: "management" }],
        user: { id: "user-1" },
        permissions: {
          canManageEmployees: true,
          canManageManagementAccess: true,
        },
      },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    } as never);
    useQuery.mockReturnValue({
      data: {
        people: [],
        managementUsers: [
          {
            id: "inv:9",
            source: "pending_invite",
            userId: null,
            employeeId: null,
            employeeStatus: null,
            firstName: "Jo",
            lastName: "Park",
            email: "jo@dubgrid.com",
            phone: "",
            orgRole: "admin",
            managementDepartmentIds: [10],
            managementDeptAdminIds: [],
            updatedAt: null,
            invitationId: "9",
            invitationExpiresAt: null,
          },
        ],
      },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    });

    render(<PeopleScreen />);

    fireEvent.click(screen.getByLabelText(/^Open people filters and sort/));
    fireEvent.click(screen.getByText("Administrative Teams"));
    fireEvent.click(screen.getByText("Done"));
    fireEvent.click(screen.getByText("Jo Park"));

    expect(routerPush).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Resend invitation" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit administrative teams" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Revoke invitation" })).toBeInTheDocument();
    // The sheet names the departments too — the row behind it already does, so
    // both are on screen.
    expect(screen.getAllByText("Clinical Leadership").length).toBeGreaterThan(1);
  });

  it("asks before replacing a management-only pending invitation's access", async () => {
    const mutateCalls: ReturnType<typeof vi.fn>[] = [];
    useMutation.mockImplementation(() => {
      const mutate = vi.fn();
      mutateCalls.push(mutate);
      // A role change runs through the identity check (F-249), which awaits it.
      const mutateAsync = vi.fn(async (payload: unknown) => {
        mutate(payload);
      });
      return { error: null, isPending: false, mutate, mutateAsync };
    });
    useBootstrap.mockReturnValue({
      data: {
        currentOrg: { labels: { department: "Departments" } },
        focusAreas: [],
        departments: [{ id: 10, name: "Clinical Leadership", abbr: "CL", type: "management" }],
        user: { id: "user-1" },
        permissions: {
          canManageEmployees: true,
          canManageManagementAccess: true,
        },
      },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    } as never);
    useQuery.mockReturnValue({
      data: {
        people: [],
        managementUsers: [
          {
            id: "inv:9",
            source: "pending_invite",
            userId: null,
            employeeId: null,
            employeeStatus: null,
            firstName: "Jo",
            lastName: "Park",
            email: "jo@dubgrid.com",
            phone: "",
            orgRole: "admin",
            managementDepartmentIds: [10],
            managementDeptAdminIds: [],
            updatedAt: "2026-04-28T00:00:00.000Z",
            invitationId: "9",
            invitationExpiresAt: "2099-05-01T00:00:00.000Z",
          },
        ],
      },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    });

    render(<PeopleScreen />);

    fireEvent.click(screen.getByLabelText(/^Open people filters and sort/));
    fireEvent.click(screen.getByText("Administrative Teams"));
    fireEvent.click(screen.getByText("Done"));
    fireEvent.click(screen.getByText("Jo Park"));
    fireEvent.click(screen.getByRole("button", { name: "Change access role" }));
    // The role sheet is presented only once the actions sheet has finished
    // leaving: iOS refuses a present that overlaps a dismiss.
    fireEvent.click(await screen.findByText("Super Admin"));

    expect(screen.getByText(/^Change access from .+ to Super Admin\?$/)).toBeInTheDocument();
    expect(screen.getByText(/^A replacement invitation goes to /)).toBeInTheDocument();
    expect(mutateCalls.flatMap((mutate) => mutate.mock.calls)).toHaveLength(0);

    fireEvent.click(screen.getByRole("button", { name: "Revoke and resend" }));
    await waitFor(() =>
      expect(
        mutateCalls.flatMap((mutate) => mutate.mock.calls).map(([payload]) => payload),
      ).toContainEqual({
        orgRole: "super_admin",
        managementDepartmentIds: [10],
        accessToken: "fresh-token",
      }),
    );
  });

  it("opens the add-person sheet directly for admins who can only manage employees", () => {
    useQuery.mockReturnValue({
      data: { people: [] },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    });

    render(<PeopleScreen />);

    fireEvent.click(screen.getByLabelText("Add person"));

    expect(screen.queryByText("Scheduled staff")).not.toBeInTheDocument();
    expect(
      screen.getByText("They'll appear on the schedule with a staff profile."),
    ).toBeInTheDocument();
  });

  it("asks what kind of person to add when both kinds are allowed, then opens that sheet", async () => {
    useBootstrap.mockReturnValue({
      data: {
        currentOrg: { labels: { department: "Departments" } },
        focusAreas: [],
        departments: [{ id: 10, name: "Clinical Leadership", abbr: "CL", type: "management" }],
        effectiveRole: "admin",
        permissions: { canManageEmployees: true, canManageManagementAccess: true },
      },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    } as never);
    useQuery.mockReturnValue({
      data: { people: [], managementUsers: [] },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    });

    render(<PeopleScreen />);

    fireEvent.click(screen.getByLabelText("Add person"));
    expect(screen.getByText("Scheduled staff")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Administrative team"));

    // The chooser leaves first, then the form is presented: iOS refuses a
    // present that overlaps a dismiss.
    expect(await screen.findByText("Invite to an administrative team")).toBeInTheDocument();
    // Access roles are the described list; an admin gives neither Admin nor Super Admin (F-238).
    expect(screen.getByText("Sees their own schedule and submits requests.")).toBeInTheDocument();
    expect(
      screen.getByText("Only a Super Admin can invite someone as an Admin."),
    ).toBeInTheDocument();
    expect(screen.queryByText("Super Admin")).not.toBeInTheDocument();
    // Departments are the same check list, by full name rather than an abbreviated chip.
    expect(screen.getByText("Clinical Leadership")).toBeInTheDocument();
    expect(screen.queryByText("CL")).not.toBeInTheDocument();
  });

  it("sorts the directory by seniority by default", () => {
    useQuery.mockReturnValue({
      data: {
        people: [
          {
            id: "emp-1",
            firstName: "Zoe",
            lastName: "Adams",
            phone: "555-0100",
            email: "zoe@dubgrid.com",
            status: "active",
            certificationId: null,
            focusAreaIds: [2],
            roleIds: [],
            departmentIds: [],
            deptAdminIds: [],
            seniority: 1,
            userId: null,
            pendingInvitation: null,
            contactNotes: "",
            statusChangedAt: "2026-04-24T12:00:00.000Z",
            statusNote: "",
            version: 7,
          },
          {
            id: "emp-2",
            firstName: "Mina",
            lastName: "Diaz",
            phone: "555-0101",
            email: "mina@dubgrid.com",
            status: "active",
            certificationId: null,
            focusAreaIds: [2],
            roleIds: [],
            departmentIds: [],
            deptAdminIds: [],
            seniority: 3,
            userId: null,
            pendingInvitation: null,
            contactNotes: "",
            statusChangedAt: "2026-04-24T12:00:00.000Z",
            statusNote: "",
            version: 3,
          },
        ],
      },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    });

    render(<PeopleScreen />);

    const zoeRow = screen.getByText("Zoe Adams");
    const minaRow = screen.getByText("Mina Diaz");
    expect(zoeRow.compareDocumentPosition(minaRow) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("can switch the directory sort to alphabetical", () => {
    useQuery.mockReturnValue({
      data: {
        people: [
          {
            id: "emp-1",
            firstName: "Zoe",
            lastName: "Adams",
            phone: "555-0100",
            email: "zoe@dubgrid.com",
            status: "active",
            certificationId: null,
            focusAreaIds: [2],
            roleIds: [],
            departmentIds: [],
            deptAdminIds: [],
            seniority: 1,
            userId: null,
            pendingInvitation: null,
            contactNotes: "",
            statusChangedAt: "2026-04-24T12:00:00.000Z",
            statusNote: "",
            version: 7,
          },
          {
            id: "emp-2",
            firstName: "Mina",
            lastName: "Diaz",
            phone: "555-0101",
            email: "mina@dubgrid.com",
            status: "active",
            certificationId: null,
            focusAreaIds: [2],
            roleIds: [],
            departmentIds: [],
            deptAdminIds: [],
            seniority: 3,
            userId: null,
            pendingInvitation: null,
            contactNotes: "",
            statusChangedAt: "2026-04-24T12:00:00.000Z",
            statusNote: "",
            version: 3,
          },
        ],
      },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    });

    render(<PeopleScreen />);

    fireEvent.click(screen.getByLabelText(/^Open people filters and sort/));
    fireEvent.click(screen.getByText("Alphabetical"));

    const minaRow = screen.getByText("Mina Diaz");
    const zoeRow = screen.getByText("Zoe Adams");
    expect(minaRow.compareDocumentPosition(zoeRow) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("hides inactive staff and status pills from regular users", () => {
    useBootstrap.mockReturnValue({
      data: {
        currentOrg: { labels: { department: "Departments" } },
        focusAreas: [{ id: 2, name: "Skilled Nursing" }],
        permissions: {
          canManageEmployees: false,
        },
      },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    } as never);
    useQuery.mockReturnValue({
      data: {
        people: [
          {
            id: "emp-1",
            firstName: "Mina",
            lastName: "Diaz",
            phone: "555-0100",
            email: "mina@dubgrid.com",
            status: "active",
            certificationId: null,
            focusAreaIds: [2],
            roleIds: [],
            departmentIds: [],
            deptAdminIds: [],
            seniority: 1,
            userId: null,
            pendingInvitation: null,
            contactNotes: "",
            statusChangedAt: "2026-04-24T12:00:00.000Z",
            statusNote: "",
            version: 7,
          },
          {
            id: "emp-2",
            firstName: "Owen",
            lastName: "Lee",
            phone: "555-0101",
            email: "owen@dubgrid.com",
            status: "inactive",
            certificationId: null,
            focusAreaIds: [2],
            roleIds: [],
            departmentIds: [],
            deptAdminIds: [],
            seniority: 2,
            userId: null,
            pendingInvitation: null,
            contactNotes: "",
            statusChangedAt: "2026-04-24T12:00:00.000Z",
            statusNote: "",
            version: 3,
          },
        ],
      },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    });

    render(<PeopleScreen />);

    expect(screen.getByText("Mina Diaz")).toBeInTheDocument();
    expect(screen.queryByText("Owen Lee")).not.toBeInTheDocument();
    expect(screen.queryByText(/Active 1/)).not.toBeInTheDocument();
    expect(screen.queryByText(/^(Away|Offboarded)$/)).not.toBeInTheDocument();
    expect(screen.queryByText("Not invited yet")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Add person")).not.toBeInTheDocument();
  });

  it("excludes self and hides employment details and administrative filters for regular users", () => {
    useBootstrap.mockReturnValue({
      data: {
        currentOrg: { labels: { department: "Departments" } },
        focusAreas: [{ id: 2, name: "Skilled Nursing" }],
        certifications: [],
        roles: [{ id: 9, name: "Charge Nurse", abbr: "CN" }],
        user: { id: "user-self" },
        linkedEmployee: { id: "emp-self" },
        permissions: { canManageEmployees: false },
      },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    } as never);
    useQuery.mockReturnValue({
      data: {
        people: [
          buildPerson({ id: "emp-self", firstName: "Current", userId: "user-self" }),
          buildPerson({ id: "emp-2", firstName: "Mina", focusAreaIds: [2], roleIds: [9] }),
        ],
      },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    });

    render(<PeopleScreen />);

    expect(screen.queryByText("Current Diaz")).not.toBeInTheDocument();
    expect(screen.getByText("Mina Diaz")).toBeInTheDocument();
    expect(screen.queryByText("FT")).not.toBeInTheDocument();

    fireEvent.click(screen.getByLabelText(/^Open people filters and sort/));
    expect(screen.queryByText("Employment type")).not.toBeInTheDocument();
    expect(screen.queryByText("App access")).not.toBeInTheDocument();
    expect(screen.queryByText("Status")).not.toBeInTheDocument();
    expect(screen.getByText("Schedule area")).toBeInTheDocument();
    expect(screen.getByText("Roles")).toBeInTheDocument();
    expect(screen.getByText("Sort by")).toBeInTheDocument();
  });

  it("matches regular-user search against qualifications but not hidden contact fields", () => {
    useBootstrap.mockReturnValue({
      data: {
        currentOrg: { labels: { department: "Departments" } },
        focusAreas: [{ id: 2, name: "Skilled Nursing" }],
        certifications: [{ id: 7, name: "Registered Nurse", abbr: "RN" }],
        roles: [{ id: 9, name: "Charge Nurse", abbr: "CN" }],
        permissions: { canManageEmployees: false },
      },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    } as never);
    useQuery.mockReturnValue({
      data: {
        people: [
          buildPerson({
            id: "emp-2",
            email: "private@dubgrid.com",
            focusAreaIds: [2],
            certificationId: 7,
            roleIds: [9],
          }),
        ],
      },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    });

    render(<PeopleScreen />);

    fireEvent.change(screen.getByLabelText("Search people"), {
      target: { value: "private@dubgrid.com" },
    });
    expect(screen.queryByText("Mina Diaz")).not.toBeInTheDocument();
    expect(screen.getByText("No one matches \u201cprivate@dubgrid.com\u201d")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Search people"), {
      target: { value: "Charge Nurse" },
    });
    expect(screen.getByText("Mina Diaz")).toBeInTheDocument();
  });

  it("shows management users to regular users and opens their basic profile", () => {
    useBootstrap.mockReturnValue({
      data: {
        currentOrg: { labels: { department: "Departments" } },
        focusAreas: [{ id: 2, name: "Skilled Nursing" }],
        permissions: {
          canManageEmployees: false,
        },
      },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    } as never);
    useQuery.mockReturnValue({
      data: {
        people: [
          {
            id: "emp-1",
            firstName: "Mina",
            lastName: "Diaz",
            phone: "555-0100",
            email: "mina@dubgrid.com",
            status: "active",
            certificationId: null,
            focusAreaIds: [2],
            roleIds: [],
            departmentIds: [],
            deptAdminIds: [],
            managementDepartmentIds: [],
            managementDeptAdminIds: [],
            seniority: 1,
            userId: null,
            pendingInvitation: null,
            contactNotes: "",
            statusChangedAt: "2026-04-24T12:00:00.000Z",
            statusNote: "",
            version: 7,
          },
          {
            id: "emp-2",
            firstName: "Ava",
            lastName: "Cole",
            orgRole: "admin",
            phone: "555-0102",
            email: "ava@dubgrid.com",
            status: "active",
            certificationId: null,
            focusAreaIds: [],
            roleIds: [],
            departmentIds: [],
            deptAdminIds: [],
            managementDepartmentIds: [10],
            managementDeptAdminIds: [],
            seniority: 2,
            userId: null,
            pendingInvitation: null,
            contactNotes: "",
            statusChangedAt: "2026-04-24T12:00:00.000Z",
            statusNote: "",
            version: 3,
          },
        ],
      },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    });

    render(<PeopleScreen />);

    expect(screen.getByText("Ava Cole")).toBeInTheDocument();

    fireEvent.click(screen.getByText("Ava Cole"));
    expect(routerPush).toHaveBeenCalledWith({
      pathname: "/person/[id]",
      params: { id: "emp-2" },
    });

    fireEvent.click(screen.getByText("Mina Diaz"));
    expect(routerPush).toHaveBeenCalledWith({
      pathname: "/person/[id]",
      params: { id: "emp-1" },
    });
  });

  it("filters the directory by focus area from the filter button", () => {
    useQuery.mockReturnValue({
      data: {
        people: [
          {
            id: "emp-1",
            firstName: "Mina",
            lastName: "Diaz",
            phone: "555-0100",
            email: "mina@dubgrid.com",
            status: "active",
            certificationId: null,
            focusAreaIds: [2],
            roleIds: [],
            departmentIds: [],
            deptAdminIds: [],
            seniority: 1,
            userId: null,
            pendingInvitation: null,
            contactNotes: "",
            statusChangedAt: "2026-04-24T12:00:00.000Z",
            statusNote: "",
            version: 7,
          },
          {
            id: "emp-2",
            firstName: "June",
            lastName: "Patel",
            phone: "555-0101",
            email: "june@dubgrid.com",
            status: "active",
            certificationId: null,
            focusAreaIds: [5],
            roleIds: [],
            departmentIds: [],
            deptAdminIds: [],
            seniority: 2,
            userId: null,
            pendingInvitation: null,
            contactNotes: "",
            statusChangedAt: "2026-04-24T12:00:00.000Z",
            statusNote: "",
            version: 3,
          },
        ],
      },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    });

    render(<PeopleScreen />);

    fireEvent.click(screen.getByLabelText(/^Open people filters and sort/));
    const memoryCareOptions = screen.getAllByText("Memory Care");
    fireEvent.click(memoryCareOptions[0]);

    expect(screen.queryByText("Mina Diaz")).not.toBeInTheDocument();
    expect(screen.getByText("June Patel")).toBeInTheDocument();
  });

  // The staff sheet only offers what a staff row carries. Management
  // department moved to the management tab, which is the list it describes.
  it("filters the staff directory by certification from the filter modal", () => {
    useBootstrap.mockReturnValue({
      data: {
        currentOrg: { labels: { department: "Departments" } },
        focusAreas: [],
        certifications: [
          { id: 3, name: "RN" },
          { id: 4, name: "LPN" },
        ],
        departments: [],
        permissions: { canManageEmployees: true },
      },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    } as never);
    useQuery.mockReturnValue({
      data: {
        people: [
          buildPerson({ id: "emp-1", firstName: "Mina", lastName: "Diaz", certificationId: 3 }),
          buildPerson({
            id: "emp-2",
            firstName: "June",
            lastName: "Patel",
            certificationId: 4,
            seniority: 2,
          }),
        ],
      },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    });

    render(<PeopleScreen />);

    fireEvent.click(screen.getByLabelText(/^Open people filters and sort/));
    // The row's subtitle names the certification too, so pick the filter's.
    fireEvent.click(screen.getByRole("checkbox", { name: "RN" }));

    expect(screen.queryByText("June Patel")).not.toBeInTheDocument();
    expect(screen.getByText("Mina Diaz")).toBeInTheDocument();
  });

  it("sums a person up in one line: certification, first focus area and how many more", () => {
    useBootstrap.mockReturnValue({
      data: {
        currentOrg: { labels: { department: "Departments" } },
        focusAreas: [
          { id: 1, name: "Skilled Nursing" },
          { id: 2, name: "Night Shift" },
          { id: 3, name: "Sheltered Care" },
        ],
        certifications: [{ id: 3, name: "Christian Science Nurse III", abbr: "CSN III" }],
        departments: [],
        permissions: { canManageEmployees: true },
      },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    } as never);
    useQuery.mockReturnValue({
      data: {
        people: [
          buildPerson({
            id: "emp-1",
            firstName: "Mina",
            lastName: "Diaz",
            certificationId: 3,
            focusAreaIds: [1, 2, 3],
          }),
          buildPerson({
            id: "emp-2",
            firstName: "June",
            lastName: "Patel",
            certificationId: null,
            focusAreaIds: [3],
            seniority: 2,
          }),
        ],
      },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    });

    render(<PeopleScreen />);

    expect(screen.getByText("CSN III · Skilled Nursing +2")).toBeInTheDocument();
    expect(screen.getByText("Sheltered Care")).toBeInTheDocument();
  });

  it("filters the staff directory by role for managers, under the organization's label", () => {
    useBootstrap.mockReturnValue({
      data: {
        currentOrg: { labels: { department: "Departments", role: "Positions" } },
        focusAreas: [],
        certifications: [],
        roles: [
          { id: 9, name: "Charge Nurse", abbr: "CN" },
          { id: 12, name: "Med Tech", abbr: "MT" },
        ],
        departments: [],
        permissions: { canManageEmployees: true },
      },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    } as never);
    useQuery.mockReturnValue({
      data: {
        people: [
          buildPerson({ id: "emp-1", firstName: "Mina", lastName: "Diaz", roleIds: [9] }),
          buildPerson({
            id: "emp-2",
            firstName: "June",
            lastName: "Patel",
            roleIds: [12],
            seniority: 2,
          }),
        ],
      },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    });

    render(<PeopleScreen />);

    fireEvent.click(screen.getByLabelText(/^Open people filters and sort/));
    expect(screen.getByText("Positions")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Charge Nurse"));

    expect(screen.queryByText("June Patel")).not.toBeInTheDocument();
    expect(screen.getByText("Mina Diaz")).toBeInTheDocument();
  });

  it("filters the staff directory by app access from the filter modal", () => {
    useQuery.mockReturnValue({
      data: {
        people: [
          buildPerson({ id: "emp-1", firstName: "Mina", lastName: "Diaz", userId: "user-3" }),
          buildPerson({ id: "emp-2", firstName: "June", lastName: "Patel", seniority: 2 }),
        ],
      },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    });

    render(<PeopleScreen />);

    fireEvent.click(screen.getByLabelText(/^Open people filters and sort/));
    fireEvent.click(screen.getByText("Not invited yet"));

    expect(screen.queryByText("Mina Diaz")).not.toBeInTheDocument();
    expect(screen.getByText("June Patel")).toBeInTheDocument();
  });

  it("filters the staff directory by Active, Away or Offboarded", () => {
    useQuery.mockReturnValue({
      data: {
        people: [
          buildPerson({ id: "emp-1", firstName: "Mina", lastName: "Diaz" }),
          buildPerson({ id: "emp-2", firstName: "June", lastName: "Patel", status: "inactive" }),
          buildPerson({ id: "emp-3", firstName: "Owen", lastName: "Lee", status: "removed" }),
        ],
      },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    });

    render(<PeopleScreen />);
    expect(screen.getByText("Mina Diaz")).toBeInTheDocument();
    expect(screen.queryByText("June Patel")).not.toBeInTheDocument();

    fireEvent.click(screen.getByLabelText(/^Open people filters and sort/));
    fireEvent.click(screen.getByText("Away"));
    expect(screen.getByText("June Patel")).toBeInTheDocument();
    expect(screen.queryByText("Owen Lee")).not.toBeInTheDocument();
    expect(screen.queryByText("Mina Diaz")).not.toBeInTheDocument();

    fireEvent.click(screen.getByLabelText(/^Open people filters and sort/));
    fireEvent.click(screen.getByText("Offboarded"));
    expect(screen.getByText("Owen Lee")).toBeInTheDocument();
    expect(screen.queryByText("June Patel")).not.toBeInTheDocument();
  });

  it("names an Away person's return date on their row", () => {
    useQuery.mockReturnValue({
      data: {
        people: [
          buildPerson({
            id: "emp-2",
            firstName: "June",
            lastName: "Patel",
            status: "inactive",
            awayUntil: "2027-01-04",
          }),
          buildPerson({ id: "emp-3", firstName: "Owen", lastName: "Lee", status: "inactive" }),
        ],
      },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    });

    render(<PeopleScreen />);
    fireEvent.click(screen.getByLabelText(/^Open people filters and sort/));
    fireEvent.click(screen.getByText("Away"));

    // One pill each: the dated one for June, and Owen's plain Away beside the filter's own row.
    expect(screen.getAllByText("Away until Jan 4")).toHaveLength(1);
    expect(screen.getAllByText("Away")).toHaveLength(2);
  });

  it("says when a new hire starts beside their name (51g4)", () => {
    const firstDay = addDaysToIsoDate(getIsoDateInTimeZone(new Date(), null), 12);
    useQuery.mockReturnValue({
      data: {
        people: [buildPerson({ id: "emp-2", firstName: "June", lastName: "Patel", firstDay })],
      },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    });

    render(<PeopleScreen />);

    expect(screen.getByText(`Starts ${formatReturnDate(firstDay)}`)).toBeInTheDocument();
  });

  it("filters admins out of the staff directory by access role", () => {
    useQuery.mockReturnValue({
      data: {
        people: [
          buildPerson({ id: "emp-1", firstName: "Mina", lastName: "Diaz", orgRole: "admin" }),
          buildPerson({
            id: "emp-2",
            firstName: "June",
            lastName: "Patel",
            orgRole: "user",
            seniority: 2,
          }),
        ],
      },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    });

    render(<PeopleScreen />);

    fireEvent.click(screen.getByLabelText(/^Open people filters and sort/));
    fireEvent.click(screen.getByText("User"));

    expect(screen.queryByText("Mina Diaz")).not.toBeInTheDocument();
    expect(screen.getByText("June Patel")).toBeInTheDocument();
  });

  it("takes several choices in a filter, and narrows across filters", () => {
    useQuery.mockReturnValue({
      data: {
        people: [
          buildPerson({ id: "emp-1", firstName: "Mina", lastName: "Diaz", orgRole: "admin" }),
          buildPerson({
            id: "emp-2",
            firstName: "June",
            lastName: "Patel",
            orgRole: "user",
            seniority: 2,
          }),
          buildPerson({
            id: "emp-3",
            firstName: "Rae",
            lastName: "Cole",
            orgRole: "super_admin",
            employmentType: "part_time",
            seniority: 3,
          }),
        ],
      },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    });

    render(<PeopleScreen />);

    fireEvent.click(screen.getByLabelText(/^Open people filters and sort/));
    fireEvent.click(screen.getByText("User"));
    fireEvent.click(screen.getByText("Super Admin"));

    expect(screen.getByRole("checkbox", { name: /User/ })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: /Super Admin/ })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: /^Admin/ })).not.toBeChecked();
    expect(screen.queryByText("Mina Diaz")).not.toBeInTheDocument();
    expect(screen.getByText("June Patel")).toBeInTheDocument();
    expect(screen.getByText("Rae Cole")).toBeInTheDocument();

    fireEvent.click(screen.getByText("Part-time"));

    expect(screen.queryByText("June Patel")).not.toBeInTheDocument();
    expect(screen.getByText("Rae Cole")).toBeInTheDocument();

    // Unticking the last choice turns the filter off again.
    fireEvent.click(screen.getByText("Part-time"));

    expect(screen.getByText("June Patel")).toBeInTheDocument();
  });

  it("can sort the staff directory by access role", () => {
    useQuery.mockReturnValue({
      data: {
        people: [
          // Seniority runs opposite to privilege, so the default sort passing
          // could never be mistaken for the access sort passing.
          buildPerson({
            id: "emp-1",
            firstName: "June",
            lastName: "Patel",
            orgRole: "user",
            seniority: 1,
          }),
          buildPerson({
            id: "emp-2",
            firstName: "Mina",
            lastName: "Diaz",
            orgRole: "super_admin",
            seniority: 2,
          }),
        ],
      },
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: vi.fn(),
    });

    render(<PeopleScreen />);

    fireEvent.click(screen.getByLabelText(/^Open people filters and sort/));
    // Twice on this tab too: the section of access-level filters, then the
    // sort by it.
    fireEvent.click(screen.getAllByText("Access role")[1]);

    const minaRow = screen.getByText("Mina Diaz");
    const juneRow = screen.getByText("June Patel");
    expect(
      minaRow.compareDocumentPosition(juneRow) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  // The staff sheet's sections would all be dead controls against the roster,
  // so the management tab swaps in the ones its own rows can answer.
  it("swaps the filter sheet for management filters on the management tab", () => {
    mockManagementRoster();

    render(<PeopleScreen />);

    fireEvent.click(screen.getByLabelText(/^Open people filters and sort/));
    expect(screen.getByText("Schedule area")).toBeInTheDocument();
    // Access role is the one control both halves share, so the roster-only
    // sections are what prove the staff sheet is showing.
    expect(screen.queryByText("Administrative team")).not.toBeInTheDocument();
    expect(screen.queryByText("Invitation")).not.toBeInTheDocument();

    fireEvent.click(screen.getByText("Administrative Teams"));

    expect(screen.queryByText("Schedule area")).not.toBeInTheDocument();
    expect(screen.queryByText("Employment type")).not.toBeInTheDocument();
    expect(screen.getByText("Administrative team")).toBeInTheDocument();
    expect(screen.getByText("Invitation")).toBeInTheDocument();
    // Twice: the section of access-level filters, and the sort by it.
    expect(screen.getAllByText("Access role")).toHaveLength(2);
  });

  it("filters the management roster by access role", () => {
    mockManagementRoster();

    render(<PeopleScreen />);

    fireEvent.click(screen.getByLabelText(/^Open people filters and sort/));
    fireEvent.click(screen.getByText("Administrative Teams"));
    // Also a badge on the row behind the sheet; the sheet's row comes first.
    fireEvent.click(screen.getAllByText("Super Admin")[0]);

    expect(screen.getByText("Nora Blake")).toBeInTheDocument();
    expect(screen.queryByText("Ida Shaw")).not.toBeInTheDocument();
  });

  it("filters the management roster down to pending invitations", () => {
    mockManagementRoster();

    render(<PeopleScreen />);

    fireEvent.click(screen.getByLabelText(/^Open people filters and sort/));
    fireEvent.click(screen.getByText("Administrative Teams"));
    fireEvent.click(screen.getAllByText("Invitation pending")[0]);

    expect(screen.getByText("Ida Shaw")).toBeInTheDocument();
    expect(screen.queryByText("Nora Blake")).not.toBeInTheDocument();
  });

  // Each half keeps its own filters, so one list's narrowing never follows
  // the tab switch onto the other.
  it("keeps each tab's filters to itself", () => {
    mockManagementRoster();

    render(<PeopleScreen />);

    fireEvent.click(screen.getByLabelText(/^Open people filters and sort/));
    fireEvent.click(screen.getByText("Administrative Teams"));
    fireEvent.click(screen.getAllByText("Invitation pending")[0]);
    fireEvent.click(screen.getByText("Done"));
    fireEvent.click(screen.getByLabelText(/^Open people filters and sort/));
    fireEvent.click(screen.getByText("On Schedule"));

    expect(screen.getByText("Mina Diaz")).toBeInTheDocument();
    expect(screen.getByText("June Patel")).toBeInTheDocument();
  });
});
