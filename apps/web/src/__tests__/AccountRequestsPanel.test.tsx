import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AccountRequestsButton } from "@/components/people-requests/AccountRequestsButton";
import { AccountRequestsPanel } from "@/components/people-requests/AccountRequestsPanel";
import {
  cancelOwnProfileChangeRequest,
  fetchPeopleProfileChangeRequests,
  requireCredentialAssurance,
  resolvePeopleProfileChangeRequest,
  type ProfileChangeRequest,
} from "@/features/account/client";
import { queryKeys } from "@/lib/query-keys";
import type { Department, FocusArea, NamedItem } from "@/types";

const { mockToastError, mockToastSuccess } = vi.hoisted(() => ({
  mockToastError: vi.fn(),
  mockToastSuccess: vi.fn(),
}));
const stepUpRun = vi.hoisted(() => vi.fn());

vi.mock("sonner", () => ({
  toast: {
    error: mockToastError,
    success: mockToastSuccess,
  },
}));
vi.mock("@/hooks/useStepUpAction", () => ({
  useStepUpAction: () => ({ run: stepUpRun, dialog: null }),
}));

vi.mock("@/components/AuthProvider", () => ({ useAuth: () => ({ user: { id: "manager-1" } }) }));
vi.mock("@/features/account/client", () => ({
  cancelOwnProfileChangeRequest: vi.fn(),
  fetchPeopleProfileChangeRequests: vi.fn(),
  requireCredentialAssurance: vi.fn(),
  resolvePeopleProfileChangeRequest: vi.fn(),
}));

const focusAreas: FocusArea[] = [
  {
    id: 1,
    orgId: "org-1",
    name: "North",
    sortOrder: 1,
    departmentId: null,
  },
  {
    id: 2,
    orgId: "org-1",
    name: "South",
    sortOrder: 2,
    departmentId: null,
  },
];

const certifications: NamedItem[] = [
  { id: 4, orgId: "org-1", name: "Staff", abbr: "STF", sortOrder: 1 },
  { id: 5, orgId: "org-1", name: "Lead", abbr: "LD", sortOrder: 2 },
];

const roles: NamedItem[] = [
  { id: 7, orgId: "org-1", name: "Coordinator", abbr: "COORD", sortOrder: 1 },
];

const departments: Department[] = [
  {
    id: 10,
    orgId: "org-1",
    name: "Residential",
    abbr: "RES",
    type: "scheduled",
    sortOrder: 1,
    archivedAt: null,
  },
];

function makeRequest(overrides: Partial<ProfileChangeRequest> = {}): ProfileChangeRequest {
  return {
    id: "request-1",
    orgId: "org-1",
    requesterUserId: "user-1",
    requesterEmployeeId: "emp-1",
    requesterEmployeeVersion: 3,
    requesterName: "Alice Smith",
    requesterEmail: "alice@example.com",
    type: "profile_update",
    status: "pending",
    requestedChanges: {
      firstName: "Alicia",
      employmentType: "part_time",
      certificationId: 5,
      focusAreaIds: [2],
      roleIds: [7],
      departmentIds: [10],
    },
    currentValues: {
      firstName: "Alice",
      employmentType: "full_time",
      certificationId: 4,
      focusAreaIds: [1],
      roleIds: [],
      departmentIds: [],
    },
    requestNote: "Please update my work profile.",
    resolverUserId: null,
    resolverNote: "",
    resolvedAt: null,
    cancelledAt: null,
    createdAt: "2026-04-30T18:00:00.000Z",
    updatedAt: "2026-04-30T18:05:00.000Z",
    version: 1,
    ...overrides,
  };
}

const nav = vi.hoisted(() => ({ search: "" }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(nav.search),
}));

const onClose = vi.fn();

function renderQueue() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <AccountRequestsPanel
        orgId="org-1"
        timeZone="America/Los_Angeles"
        viewer={{ canManageEmployees: true, isSuperAdmin: true }}
        focusAreas={focusAreas}
        certifications={certifications}
        roles={roles}
        departments={departments}
        onClose={onClose}
      />
    </QueryClientProvider>,
  );
}

// A date from another year carries its year, so the clock stays in the requests'.
afterEach(() => vi.useRealTimers());

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-05-02T18:00:00.000Z"), toFake: ["Date"] });
  vi.clearAllMocks();
  nav.search = "";
  stepUpRun.mockImplementation(async (action: (token: string) => Promise<unknown>) => {
    await action("fresh-token");
    return true;
  });
  vi.mocked(requireCredentialAssurance).mockResolvedValue({ success: true });
  vi.mocked(resolvePeopleProfileChangeRequest).mockResolvedValue({
    success: true,
    request: makeRequest({ status: "approved" }),
  });
});

const nameChange = (overrides: Partial<ProfileChangeRequest> = {}) =>
  makeRequest({
    requestedChanges: { firstName: "Alicia" },
    currentValues: { firstName: "Alice", lastName: "Smith" },
    ...overrides,
  });
const deletion = (overrides: Partial<ProfileChangeRequest> = {}) =>
  makeRequest({ type: "account_deletion", requestedChanges: {}, currentValues: {}, ...overrides });

function serve(waiting: ProfileChangeRequest[], past: ProfileChangeRequest[] = []) {
  vi.mocked(fetchPeopleProfileChangeRequests).mockImplementation(async (_org, status) => ({
    requests: status === "past" ? past : waiting,
  }));
}
const openRow = async (text: string) =>
  fireEvent.click(await screen.findByRole("button", { name: `Show details: ${text}` }));
const confirmIn = (title: string, label: string) =>
  fireEvent.click(
    within(screen.getByRole("alertdialog", { name: title })).getByRole("button", { name: label }),
  );

describe("AccountRequestsPanel", () => {
  it("says what is asked in one row, with no before and after", async () => {
    serve([nameChange()]);
    renderQueue();

    expect(await screen.findByText("Change name to Alicia Smith")).toBeInTheDocument();
    expect(screen.getByText("Alice Smith")).toBeInTheDocument();
    expect(screen.getByText("Apr 30")).toBeInTheDocument();
    expect(screen.queryByText("Current")).not.toBeInTheDocument();
    expect(screen.queryByText("alice@example.com")).not.toBeInTheDocument();
  });

  it("spells out anything it asks for besides a name", async () => {
    serve([makeRequest()]);
    renderQueue();
    await openRow(
      "Alice Smith, Change name to Alicia, employment type, certification, schedule areas, roles and departments",
    );
    for (const value of ["Part-time", "Lead", "South", "Coordinator", "Residential"]) {
      expect(screen.getByText(value)).toBeInTheDocument();
    }
  });

  it("sends the note with the answer", async () => {
    serve([nameChange()]);
    renderQueue();
    await openRow("Alice Smith, Change name to Alicia Smith");
    expect(screen.getByText("Alice's note")).toBeInTheDocument();
    expect(screen.getByText("Asked Apr 30, 11:00 AM")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Note to Alice (optional)"), {
      target: { value: "  Bring your new license " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Decline" }));
    expect(screen.getByText("Their name stays Alice Smith.")).toBeInTheDocument();
    expect(screen.getByText("Bring your new license", { selector: "em" })).toBeInTheDocument();
    confirmIn("Decline Alice Smith's name change?", "Decline");

    await waitFor(() =>
      expect(resolvePeopleProfileChangeRequest).toHaveBeenCalledWith({
        orgId: "org-1",
        requestId: "request-1",
        action: "reject",
        resolverNote: "Bring your new license",
      }),
    );
    expect(stepUpRun).not.toHaveBeenCalled();
  });

  it("approves a name change from its row, after a confirmation", async () => {
    serve([nameChange()]);
    renderQueue();
    fireEvent.click(await screen.findByRole("button", { name: "Approve Alice Smith's request" }));
    expect(resolvePeopleProfileChangeRequest).not.toHaveBeenCalled();
    confirmIn("Approve Alice Smith's name change?", "Approve");
    await waitFor(() => expect(resolvePeopleProfileChangeRequest).toHaveBeenCalledOnce());
  });

  it("opens an account deletion before it can be approved, and asks for fresh proof", async () => {
    serve([deletion()]);
    renderQueue();
    fireEvent.click(await screen.findByRole("button", { name: "Review Alice Smith's request" }));
    expect(screen.getByText("Approving deletes Alice's account")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    confirmIn("Delete Alice Smith's account?", "Delete account");

    await waitFor(() => expect(resolvePeopleProfileChangeRequest).toHaveBeenCalledOnce());
    expect(requireCredentialAssurance).toHaveBeenCalledWith("fresh-token");
    expect(resolvePeopleProfileChangeRequest).toHaveBeenCalledWith({
      orgId: "org-1",
      requestId: "request-1",
      action: "approve",
      accessToken: "fresh-token",
    });
  });

  it("does not ask for fresh proof to decline an account deletion", async () => {
    serve([deletion()]);
    renderQueue();
    await openRow("Alice Smith, Delete their account");
    fireEvent.click(screen.getByRole("button", { name: "Decline" }));
    confirmIn("Decline Alice Smith's account deletion?", "Decline");
    await waitFor(() => expect(resolvePeopleProfileChangeRequest).toHaveBeenCalledOnce());
    expect(stepUpRun).not.toHaveBeenCalled();
  });

  it("keeps the popup and says why when the answer fails", async () => {
    serve([nameChange()]);
    vi.mocked(resolvePeopleProfileChangeRequest).mockRejectedValue(new Error("Already answered."));
    renderQueue();
    fireEvent.click(await screen.findByRole("button", { name: "Approve Alice Smith's request" }));
    confirmIn("Approve Alice Smith's name change?", "Approve");
    await waitFor(() => expect(mockToastError).toHaveBeenCalled());
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
  });

  it("lets a manager only cancel their own request", async () => {
    serve([nameChange({ requesterUserId: "manager-1" })]);
    vi.mocked(cancelOwnProfileChangeRequest).mockResolvedValue({
      success: true,
      request: nameChange({ status: "cancelled" }),
    });
    renderQueue();
    await openRow("Alice Smith, Change name to Alicia Smith");
    expect(screen.getByText("You")).toBeInTheDocument();
    expect(screen.getByText("Someone else has to answer your request.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Approve|Decline/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancel request" }));
    await waitFor(() => expect(cancelOwnProfileChangeRequest).toHaveBeenCalledWith("request-1"));
  });

  it("keeps what was answered under History, with who answered", async () => {
    serve(
      [],
      [
        nameChange({
          status: "rejected",
          requestNote: "",
          resolverUserId: "omar",
          resolverName: "Omar Haddad",
          resolverNote: "It has to match your license.",
          resolvedAt: "2026-05-01T18:00:00.000Z",
        }),
      ],
    );
    renderQueue();
    expect(await screen.findByText("No requests waiting")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "History" }));
    fireEvent.click(await screen.findByText("Asked to change name to Alicia Smith"));
    expect(screen.getByText("Declined")).toBeInTheDocument();
    expect(screen.getByText("Note from Omar Haddad")).toBeInTheDocument();
    expect(screen.getByText("Omar Haddad declined it")).toBeInTheDocument();
  });

  it("opens the request an alert points at, answered or not", async () => {
    nav.search = "section=requests&requestId=request-2";
    serve(
      [nameChange()],
      [nameChange({ id: "request-2", status: "approved", resolvedAt: "2026-05-01T18:00:00.000Z" })],
    );
    renderQueue();
    expect(await screen.findByText("Name changed to Alicia Smith")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "History" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Alice Smith asked")).toBeInTheDocument();
  });

  it("never reads a failed load as nothing waiting", async () => {
    vi.mocked(fetchPeopleProfileChangeRequests).mockRejectedValueOnce(new Error("offline"));
    renderQueue();
    expect(await screen.findByText("Couldn't load the requests.")).toBeInTheDocument();
    expect(screen.queryByText("No requests waiting")).not.toBeInTheDocument();
    serve([nameChange()]);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Change name to Alicia Smith")).toBeInTheDocument();
  });

  it("closes at once, and asks first when a note would be lost", async () => {
    serve([nameChange()]);
    renderQueue();
    await openRow("Alice Smith, Change name to Alicia Smith");
    fireEvent.change(screen.getByLabelText("Note to Alice (optional)"), {
      target: { value: "Bring your license" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Close panel" }));
    fireEvent.click(await screen.findByRole("button", { name: /Discard/ }));
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  });
});

describe("AccountRequestsButton", () => {
  const renderButton = () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <AccountRequestsButton orgId="org-1" onClick={vi.fn()} />
      </QueryClientProvider>,
    );
    return queryClient;
  };
  const answered = nameChange({ status: "approved", resolvedAt: "2026-05-01T18:00:00.000Z" });

  it("is absent until someone has made a request", async () => {
    serve([]);
    renderButton();
    await waitFor(() =>
      expect(fetchPeopleProfileChangeRequests).toHaveBeenCalledWith("org-1", "past"),
    );
    await waitFor(() => expect(screen.queryByRole("button")).not.toBeInTheDocument());
  });

  it("counts what waits, without reading the past", async () => {
    serve([nameChange()]);
    renderButton();
    expect(
      await screen.findByRole("button", { name: "Account requests, 1 waiting" }),
    ).toBeInTheDocument();
    expect(fetchPeopleProfileChangeRequests).not.toHaveBeenCalledWith("org-1", "past");
  });

  it("stays at 0 once everything is answered", async () => {
    serve([], [answered]);
    renderButton();
    expect(
      await screen.findByRole("button", { name: "Account requests, 0 waiting" }),
    ).toBeInTheDocument();
  });

  it("never goes away while the last one is being answered", async () => {
    serve([nameChange()]);
    const queryClient = renderButton();
    await screen.findByRole("button", { name: "Account requests, 1 waiting" });
    vi.mocked(fetchPeopleProfileChangeRequests).mockReturnValue(new Promise(() => {}));
    act(() => {
      queryClient.setQueryData(queryKeys.org.peopleChangeRequests("org-1", "pending"), []);
    });
    expect(
      await screen.findByRole("button", { name: "Account requests, 0 waiting" }),
    ).toBeInTheDocument();
  });

  it("offers a way in, with no count, when the requests can't be read", async () => {
    vi.mocked(fetchPeopleProfileChangeRequests).mockRejectedValue(new Error("offline"));
    renderButton();
    expect(await screen.findByRole("button", { name: "Account requests" })).toBeInTheDocument();
  });
});
