import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { StaffDetailPage } from "./StaffDetailPage";
import { useDirectory, useOrganizationData, usePermissions } from "@/hooks";
import {
  fetchEmployeeById,
  fetchEmployeeInvitations,
  fetchEmployeeShifts,
  updateEmployee,
} from "@/features/employees/client";
import { createOrganizationInvitation, resendInvitation } from "@/features/organization/client";
import type { InviteOnSaveChoice } from "@/features/employees/client/invite-on-save";
import type { Employee, Invitation } from "@/types";
import { toast } from "sonner";

const mockReplace = vi.fn();
const mockRouter = { replace: mockReplace, push: vi.fn(), back: vi.fn() };
const searchParams = new URLSearchParams();

vi.mock("next/navigation", () => ({
  useRouter: () => mockRouter,
  useSearchParams: () => searchParams,
}));

vi.mock("@/components/AuthProvider", () => ({
  useAuth: () => ({ user: { id: "user-me" }, isLoading: false }),
}));

vi.mock("@/hooks", () => ({
  usePermissions: vi.fn(),
  useOrganizationData: vi.fn(),
  useDirectory: vi.fn(),
}));

vi.mock("@/features/employees/client", () => ({
  fetchEmployeeById: vi.fn(),
  fetchEmployeeShifts: vi.fn(),
  fetchEmployeeActivity: vi.fn(async () => []),
  fetchEmployeeInvitations: vi.fn(async () => []),
  activateEmployee: vi.fn(),
  deactivateEmployee: vi.fn(),
  updateEmployee: vi.fn(),
  removeEmployee: vi.fn(),
  EmployeeAccessDeniedError: class extends Error {},
  EmployeeContactConflictError: class extends Error {},
  EmployeeProfileConflictError: class extends Error {},
  EmployeeStatusConflictError: class extends Error {},
  FocusAreaShiftsCancelledError: class extends Error {},
}));

vi.mock("@/features/schedule/client", () => ({
  fetchRecurringShifts: vi.fn(async () => []),
  fetchShiftPreferences: vi.fn(async () => []),
  fetchJobPreferences: vi.fn(async () => []),
  fetchCorrections: vi.fn(async () => []),
  fetchScheduleNotes: vi.fn(async () => []),
  fetchShiftRequests: vi.fn(async () => []),
}));

vi.mock("@/features/account/client/api", () => ({
  fetchPeopleProfileChangeRequests: vi.fn(async () => ({ requests: [] })),
}));

vi.mock("@/components/ProgressBar", () => ({
  default: ({ loading }: { loading: boolean }) => (
    <div data-testid="progress" data-loading={String(loading)} />
  ),
}));

vi.mock("./EmployeeStatusActions", () => ({
  EmployeeStatusActions: () => <div />,
  StatusCardActions: () => <div />,
}));
vi.mock("./tabs/StaffOverviewTab", () => ({
  StaffOverviewTab: ({ about }: { about: React.ReactNode }) => (
    <div data-testid="overview">{about}</div>
  ),
}));
vi.mock("./tabs/ActivityTab", () => ({ ActivityTab: () => <div /> }));
vi.mock("./RecurringScheduleCard", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./RecurringScheduleCard")>()),
  RecurringScheduleCard: () => <div />,
}));
type InviteOnSaveStub = {
  onSaveAndInvite: (
    employee: Employee,
    invite: InviteOnSaveChoice,
    runStepUp: (action: (token?: string) => Promise<unknown>) => Promise<boolean>,
  ) => unknown;
};
const runStepUp = async (action: (token?: string) => Promise<unknown>) => {
  await action("token");
  return true;
};
vi.mock("@/components/EditEmployeePanel", () => ({
  default: ({
    employee,
    onSave,
    inviteOnSave,
    pendingInvitation,
  }: {
    employee: Employee;
    onSave: (employee: Employee) => void;
    inviteOnSave?: InviteOnSaveStub;
    pendingInvitation?: Invitation;
  }) => (
    <>
      <button type="button" onClick={() => onSave({ ...employee, firstName: "Augusta" })}>
        Save details
      </button>
      <button type="button" onClick={() => onSave({ ...employee, email: "new@example.com" })}>
        Save new email
      </button>
      {inviteOnSave ? (
        <button
          type="button"
          onClick={() =>
            inviteOnSave.onSaveAndInvite(
              { ...employee, email: "new@example.com" },
              pendingInvitation
                ? { kind: "reinvite", replacing: pendingInvitation }
                : { kind: "invite", role: "admin" },
              runStepUp,
            )
          }
        >
          Save and invite
        </button>
      ) : null}
    </>
  ),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), info: vi.fn(), error: vi.fn() } }));
vi.mock("@/components/InviteEmployeeModal", () => ({ default: () => <div /> }));
vi.mock("@/features/organization/client", () => ({
  createOrganizationInvitation: vi.fn(),
  replaceOrganizationInvitationAccessGuarded: vi.fn(),
  resendInvitation: vi.fn(async () => undefined),
  revokeInvitation: vi.fn(),
  updateOrganizationMembershipGuarded: vi.fn(),
}));
vi.mock("@/components/staff/EmployeeManagementAccessModal", () => ({
  EmployeeManagementAccessEditor: () => <div />,
}));
vi.mock("@/components/staff/MemberAccessControls", () => ({
  MemberAccessControls: () => <div />,
}));
vi.mock("@/components/staff/AddManagementUserToScheduleModal", () => ({
  AddManagementUserToScheduleModal: () => <div />,
}));

const permissions = {
  orgId: "org-1",
  role: "super_admin",
  isLoading: false,
  isGridmaster: false,
  isSuperAdmin: true,
  canViewEmployeeDetails: true,
  canViewRecurringShifts: false,
  canManageScheduleEmployees: true,
};

function organizationData() {
  return {
    org: { id: "org-1", name: "Acme", timezone: "UTC" },
    focusAreas: [],
    assignments: [],
    shiftCategories: [],
    certifications: [],
    orgRoles: [],
    departments: [],
    jobs: [],
    assignmentLabelMap: new Map(),
    absenceTypes: [],
    absenceTypeMap: new Map(),
    loading: false,
  };
}

const employee = {
  id: "emp-2",
  orgId: "org-1",
  firstName: "Ada",
  lastName: "Lovelace",
  email: "ada@example.com",
  phone: "",
  status: "active",
  focusAreaIds: [1],
  roleIds: [],
  departmentIds: [],
  deptAdminIds: [],
  certificationId: null,
  userId: "user-other",
  version: 1,
  createdAt: "2026-01-09T12:00:00.000Z",
  joinedAt: "2026-02-03T12:00:00.000Z",
  statusChangedAt: null,
  statusNote: "",
};

const JOINED_DAY = `${new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
}).format(new Date(employee.joinedAt))}`;

const findPage = () => screen.findByRole("heading", { level: 1, name: "Ada Lovelace" });

function renderPage(employeeId = "emp-2") {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <StaffDetailPage employeeId={employeeId} />
    </QueryClientProvider>,
  );
}

/** The Account field in Access, not another mention of the same words on the page. */
function accountFieldShowing(value: string) {
  return screen
    .getAllByText(value)
    .find((element) => element.previousElementSibling?.textContent === "Account");
}

describe("StaffDetailPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    for (const key of [...searchParams.keys()]) searchParams.delete(key);
    vi.mocked(usePermissions).mockReturnValue(permissions as never);
    vi.mocked(useOrganizationData).mockReturnValue(organizationData() as never);
    vi.mocked(useDirectory).mockReturnValue({
      directory: [],
      refresh: vi.fn(),
    } as never);
    vi.mocked(fetchEmployeeById).mockResolvedValue(employee as never);
    vi.mocked(fetchEmployeeShifts).mockResolvedValue({} as never);
  });

  it("renders another person's profile after one load", async () => {
    renderPage();
    expect(await findPage()).toBeInTheDocument();
    expect(fetchEmployeeById).toHaveBeenCalledTimes(1);
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it("sends the viewer's own record to /profile instead of rendering it", async () => {
    vi.mocked(fetchEmployeeById).mockResolvedValue({ ...employee, userId: "user-me" } as never);
    renderPage();
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/profile"));
    expect(screen.queryByRole("heading", { level: 1 })).not.toBeInTheDocument();
  });

  it("opens a person already visited from the cache, with no second load (F-168)", async () => {
    // The app's own freshness window (QueryProvider).
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: 30_000 } },
    });
    const page = (id: string) => (
      <QueryClientProvider client={queryClient}>
        <StaffDetailPage employeeId={id} />
      </QueryClientProvider>
    );
    const { rerender } = render(page("emp-2"));
    await findPage();
    vi.mocked(fetchEmployeeById).mockResolvedValue({
      ...employee,
      id: "emp-3",
      firstName: "Grace",
      lastName: "Hopper",
    } as never);
    rerender(page("emp-3"));
    await screen.findByRole("heading", { level: 1, name: "Grace Hopper" });

    rerender(page("emp-2"));
    expect(await findPage()).toBeInTheDocument();
    expect(fetchEmployeeById).toHaveBeenCalledTimes(2);
  });

  it("says when the person isn't there, without retrying", async () => {
    vi.mocked(fetchEmployeeById).mockResolvedValue(null as never);
    renderPage();
    expect(await screen.findByText("Employee not found")).toBeInTheDocument();
    expect(fetchEmployeeById).toHaveBeenCalledTimes(1);
  });

  it("keeps the rendered profile when the org label maps are rebuilt", async () => {
    const { rerender } = renderPage();
    await findPage();

    vi.mocked(useOrganizationData).mockReturnValue(organizationData() as never);
    rerender(
      <QueryClientProvider client={new QueryClient()}>
        <StaffDetailPage employeeId="emp-2" />
      </QueryClientProvider>,
    );

    expect(screen.getByRole("heading", { level: 1, name: "Ada Lovelace" })).toBeInTheDocument();
    expect(fetchEmployeeById).toHaveBeenCalledTimes(1);
  });

  it("shows the record in its own card under About, joined date included", async () => {
    renderPage();

    const record = await screen.findByTestId("person-record");
    expect(within(record).getByText("Joined").nextElementSibling).toHaveTextContent(JOINED_DAY);
    expect(accountFieldShowing("Joined")).toBeDefined();
  });

  it("shows the three figures on every tab", async () => {
    for (const tab of ["account", "schedule", "activity"]) {
      searchParams.set("tab", tab);
      const { unmount } = renderPage();
      const cards = await screen.findByTestId("person-stat-cards");
      expect(await within(cards).findByRole("heading", { name: "Next shift" })).toBeInTheDocument();
      expect(within(cards).getByText("No shifts in the next 90 days.")).toBeInTheDocument();
      expect(within(cards).getByRole("heading", { name: /^Absences in / })).toBeInTheDocument();
      unmount();
    }
  });

  it("leaves the figures out for someone who is never scheduled", async () => {
    vi.mocked(fetchEmployeeById).mockResolvedValue({ ...employee, focusAreaIds: [] } as never);
    vi.mocked(useDirectory).mockReturnValue({
      directory: [{ employeeId: "emp-2", isManagementUser: true, managementDepartmentIds: [3] }],
      refresh: vi.fn(),
    } as never);
    renderPage();
    await findPage();

    expect(screen.queryByTestId("person-stat-cards")).not.toBeInTheDocument();
    expect(fetchEmployeeShifts).not.toHaveBeenCalled();
  });

  it("says when the figures couldn't load, and loads them again on Try again", async () => {
    vi.mocked(fetchEmployeeShifts).mockRejectedValueOnce(new Error("offline"));
    renderPage();

    const failed = await screen.findByRole("region", { name: "Shifts and absences" });
    expect(failed).toHaveTextContent("We couldn't load their shifts and absences.");
    fireEvent.click(within(failed).getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("No shifts in the next 90 days.")).toBeInTheDocument();
  });

  it("never shows details as saved until they are, so a failed save keeps what was typed", async () => {
    let fail: (reason: Error) => void = () => undefined;
    vi.mocked(updateEmployee).mockReturnValue(
      new Promise((_resolve, reject) => {
        fail = reject;
      }) as never,
    );
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: "Save details" }));
    await waitFor(() => expect(updateEmployee).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("heading", { level: 1, name: "Ada Lovelace" })).toBeInTheDocument();
    fail(new Error("offline"));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(screen.getByRole("heading", { level: 1, name: "Ada Lovelace" })).toBeInTheDocument();
  });

  it("keeps the joined date on screen after a save whose response carries none", async () => {
    const { joinedAt: _omitted, ...savedWithoutJoinedDate } = employee;
    vi.mocked(updateEmployee).mockResolvedValue({
      ...savedWithoutJoinedDate,
      firstName: "Augusta",
      version: 2,
    } as never);
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: "Save details" }));

    await waitFor(() => expect(updateEmployee).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(
        within(screen.getByTestId("person-record")).getByText("Joined").nextElementSibling,
      ).toHaveTextContent(JOINED_DAY),
    );
  });

  describe("invitations", () => {
    const HOUR = 3_600_000;
    const unlinked = { ...employee, userId: null, joinedAt: null };

    function invitationFor(overrides: Record<string, unknown>) {
      return {
        id: "inv-1",
        orgId: "org-1",
        invitedBy: null,
        email: "ada@example.com",
        roleToAssign: "user",
        acceptedAt: null,
        revokedAt: null,
        createdAt: new Date(Date.now() - 96 * HOUR).toISOString(),
        expiresAt: new Date(Date.now() + 24 * HOUR).toISOString(),
        updatedAt: null,
        employeeId: "emp-2",
        ...overrides,
      };
    }

    beforeEach(() => {
      vi.mocked(usePermissions).mockReturnValue({
        ...permissions,
        canManageEmployees: true,
      } as never);
      vi.mocked(fetchEmployeeById).mockResolvedValue(unlinked as never);
    });

    it("offers Resend on an expired invitation and no second invitation", async () => {
      vi.mocked(fetchEmployeeInvitations).mockResolvedValue([
        invitationFor({ id: "inv-expired", expiresAt: new Date(Date.now() - HOUR).toISOString() }),
      ] as never);
      renderPage();

      const card = await screen.findByRole("region", { name: "Invitation" });
      expect(card).toHaveAttribute("data-invitation", "expired");
      expect(within(card).getByText(/^Invite expired /)).toBeInTheDocument();
      // The invite card and the access role say it, so Account doesn't.
      expect(screen.queryByText("Account", { selector: "dt" })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Send invitation" })).not.toBeInTheDocument();
      expect(within(card).queryByRole("button", { name: "Revoke" })).not.toBeInTheDocument();

      fireEvent.click(within(card).getByRole("button", { name: "Resend" }));
      const dialog = await screen.findByRole("alertdialog");
      fireEvent.click(within(dialog).getByRole("button", { name: "Resend" }));
      await waitFor(() => expect(resendInvitation).toHaveBeenCalledWith("inv-expired", "org-1"));
    });

    it("shows a live invitation as pending, with Resend and Revoke", async () => {
      vi.mocked(fetchEmployeeInvitations).mockResolvedValue([invitationFor({})] as never);
      renderPage();

      const card = await screen.findByRole("region", { name: "Invitation" });
      expect(card).toHaveAttribute("data-invitation", "pending");
      expect(within(card).getByText(/^Invited .+, hasn't joined$/)).toBeInTheDocument();
      expect(within(card).getByText(/^The invite expires /)).toBeInTheDocument();
      expect(within(card).getByRole("button", { name: "Resend" })).toBeInTheDocument();
      expect(within(card).getByRole("button", { name: "Revoke" })).toBeInTheDocument();
      expect(screen.queryByText("Account", { selector: "dt" })).not.toBeInTheDocument();
    });

    it("offers Invite when there is no open invitation", async () => {
      vi.mocked(fetchEmployeeInvitations).mockResolvedValue([] as never);
      renderPage();

      const card = await screen.findByRole("region", { name: "Invitation" });
      expect(within(card).getByText("Not invited yet")).toBeInTheDocument();
      expect(within(card).getByRole("button", { name: "Invite" })).toBeInTheDocument();
      // The invite card is the one place to invite from.
      expect(screen.queryByRole("button", { name: "Send invitation" })).not.toBeInTheDocument();
    });

    describe("inviting while saving", () => {
      beforeEach(() => {
        vi.mocked(fetchEmployeeInvitations).mockResolvedValue([] as never);
        vi.mocked(updateEmployee).mockImplementation(
          async (saved) => ({ ...saved, version: 2 }) as never,
        );
      });

      it("saves, then sends the invitation with the access role picked", async () => {
        vi.mocked(createOrganizationInvitation).mockResolvedValue({} as never);
        renderPage();

        fireEvent.click(await screen.findByRole("button", { name: "Save and invite" }));

        await waitFor(() =>
          expect(createOrganizationInvitation).toHaveBeenCalledWith(
            { email: "new@example.com", role: "admin", orgId: "org-1", employeeId: "emp-2" },
            "token",
          ),
        );
        expect(updateEmployee).toHaveBeenCalledTimes(1);
        expect(toast.success).toHaveBeenCalledWith(
          "Employee saved. An invitation was sent to new@example.com.",
        );
      });

      it("keeps the details saved and points to Invite when the send fails", async () => {
        vi.mocked(createOrganizationInvitation).mockRejectedValue(new Error("Resend down"));
        renderPage();

        fireEvent.click(await screen.findByRole("button", { name: "Save and invite" }));

        await waitFor(() =>
          expect(toast.error).toHaveBeenCalledWith(
            "Employee saved, but we couldn't send the invitation. Use Invite to try again.",
          ),
        );
        expect(updateEmployee).toHaveBeenCalledTimes(1);
        expect(toast.success).not.toHaveBeenCalled();
      });

      it("sends no invitation when the save fails", async () => {
        vi.mocked(updateEmployee).mockRejectedValue(new Error("nope"));
        renderPage();

        fireEvent.click(await screen.findByRole("button", { name: "Save and invite" }));

        await waitFor(() =>
          expect(toast.error).toHaveBeenCalledWith("Couldn't save those details. Try again."),
        );
        expect(createOrganizationInvitation).not.toHaveBeenCalled();
      });

      it("replaces a pending invitation at the new address with its access role", async () => {
        vi.mocked(fetchEmployeeInvitations).mockResolvedValue([
          invitationFor({ roleToAssign: "admin" }),
        ] as never);
        vi.mocked(createOrganizationInvitation).mockResolvedValue({} as never);
        renderPage();
        await screen.findByText(/^Invited .+, hasn't joined$/);

        fireEvent.click(screen.getByRole("button", { name: "Save and invite" }));

        await waitFor(() =>
          expect(createOrganizationInvitation).toHaveBeenCalledWith(
            expect.objectContaining({ email: "new@example.com", role: "admin" }),
            "token",
          ),
        );
      });

      it("says the old invitation was canceled when a new email is saved without one", async () => {
        vi.mocked(fetchEmployeeInvitations).mockResolvedValue([invitationFor({})] as never);
        renderPage();
        await screen.findByText(/^Invited .+, hasn't joined$/);

        fireEvent.click(screen.getByRole("button", { name: "Save new email" }));

        await waitFor(() =>
          expect(toast.success).toHaveBeenCalledWith(
            "Employee saved. Their invitation to ada@example.com was canceled.",
          ),
        );
        expect(createOrganizationInvitation).not.toHaveBeenCalled();
      });
    });

    it("leaves the invite card off for someone offboarded", async () => {
      vi.mocked(fetchEmployeeById).mockResolvedValue({ ...unlinked, status: "removed" } as never);
      vi.mocked(fetchEmployeeInvitations).mockResolvedValue([] as never);
      renderPage();

      await screen.findByRole("region", { name: "Staff status" });
      expect(screen.queryByRole("region", { name: "Invitation" })).not.toBeInTheDocument();
    });
  });

  describe("management departments", () => {
    const managementPerson = {
      personId: "person-2",
      employeeId: "emp-2",
      userId: "user-other",
      orgRole: "admin",
      isManagementUser: true,
      managementDepartmentIds: [7],
      invitationStatus: null,
      lastSignInAt: null,
    };

    function renderWith(overrides: Record<string, unknown>) {
      vi.mocked(usePermissions).mockReturnValue({ ...permissions, ...overrides } as never);
      vi.mocked(useOrganizationData).mockReturnValue({
        ...organizationData(),
        departments: [{ id: 7, name: "Nursing Office", type: "management" }],
      } as never);
      vi.mocked(useDirectory).mockReturnValue({
        directory: [managementPerson],
        refresh: vi.fn(),
      } as never);
      renderPage();
    }

    it("shows a staff-managing Admin the departments, read-only", async () => {
      renderWith({ role: "admin", isSuperAdmin: false, canManageEmployees: true });

      expect(await screen.findByText("Administrative Teams")).toBeInTheDocument();
      expect(screen.getByText("Nursing Office")).toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "Edit administrative teams" }),
      ).not.toBeInTheDocument();
    });

    it("lets a Super Admin edit them", async () => {
      renderWith({});

      expect(await screen.findByText("Administrative Teams")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Edit administrative teams" })).toBeInTheDocument();
    });

    it("hides them from a caller who does not manage employees", async () => {
      renderWith({ role: "admin", isSuperAdmin: false, canManageEmployees: false });

      await screen.findByText("Access role");
      expect(screen.queryByText("Administrative Teams")).not.toBeInTheDocument();
    });
  });
});
