import type { ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiResponseError } from "@dubgrid/api-client";
import { createReactNativeModule, createScreenModule } from "../../../test/native";
import {
  navigatedActions,
  pressBack,
  resetNavigationShim,
} from "../../../test/shims/react-navigation-native";

// The page goes back into an open iPhone Duo's split; nothing to fold here.
vi.mock("../../../shared/layout/useReturnToSplit", () => ({ useReturnToSplit: () => undefined }));

const useMutation = vi.fn();
const useQuery = vi.fn();
const useAccessToken = vi.fn();
const useBootstrap = vi.fn();
const updateMobilePerson = vi.fn();
const updateProfileAccount = vi.fn();
const pushToast = vi.fn();
const routerBack = vi.fn();
const requireMobileCredentialAssurance = vi.fn();
const updateUser = vi.fn();
const stepUpRun = vi.fn();
const createProfileChangeRequest = vi.fn();
const updateProfilePhone = vi.fn();
const useOwnContactCheck = vi.fn();

vi.mock("react-native", async () => createReactNativeModule(await import("react")));

// The bar's actions wait for the push to finish; these tests start settled.
vi.mock("../../../shared/navigation/usePushSettled", () => ({ usePushSettled: () => true }));

vi.mock("expo-router", () => ({
  useNavigation: () => ({ setOptions: () => undefined }),
  router: {
    back: routerBack,
  },
  Stack: {
    Toolbar: Object.assign(
      ({ children }: { children?: ReactNode }) => (
        <div data-testid="navigation-bar">{children}</div>
      ),
      {
        Button: (props: {
          children?: ReactNode;
          accessibilityLabel?: string;
          disabled?: boolean;
          onPress?: () => void;
        }) => (
          <button
            aria-label={props.accessibilityLabel}
            disabled={props.disabled}
            onClick={props.onPress}
            type="button"
          >
            {props.children}
          </button>
        ),
        // The X's discard menu, its action pressed like any button.
        Menu: (props: { children?: ReactNode; accessibilityLabel?: string }) => (
          <div aria-label={props.accessibilityLabel} role="menu">
            {props.children}
          </div>
        ),
        MenuAction: (props: { children?: ReactNode; onPress?: () => void }) => (
          <button onClick={props.onPress} type="button">
            {props.children}
          </button>
        ),
      },
    ),
    // The bar's edit actions rendered in place, so a test presses Save and
    // Discard where the phones show them.
    Screen: (props: {
      options?: { headerLeft?: () => ReactNode; headerRight?: () => ReactNode };
    }) => (
      <div data-testid="navigation-bar">
        {props.options?.headerLeft?.() ?? null}
        {props.options?.headerRight?.() ?? null}
      </div>
    ),
  },
}));

vi.mock("../../../shared/components/Screen", async () => createScreenModule(await import("react")));

vi.mock("@tanstack/react-query", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-query")>();

  return {
    ...actual,
    useMutation,
    useQuery,
    useQueryClient: () => ({ invalidateQueries: vi.fn(() => Promise.resolve()) }),
  };
});

vi.mock("../../auth/hooks/useAccessToken", () => ({
  useAccessToken,
}));

vi.mock("../../auth/hooks/useBootstrap", () => ({
  useBootstrap,
}));

vi.mock("../../../shared/lib/api", async (importOriginal) => ({
  parseFocusAreaShiftsRefusal: (await importOriginal<typeof import("../../../shared/lib/api")>())
    .parseFocusAreaShiftsRefusal,
  createProfileChangeRequest,
  getProfile: vi.fn(),
  requireMobileCredentialAssurance,
  updateMobilePerson,
  updateProfileAccount,
  updateProfilePhone,
}));

vi.mock("../../../shared/lib/supabase", () => ({
  getSupabaseClient: vi.fn(() => ({
    auth: {
      updateUser,
    },
  })),
}));

vi.mock("../hooks/useOwnContactCheck", () => ({ useOwnContactCheck }));

vi.mock("../hooks/useMobileStepUpAction", () => ({
  useMobileStepUpAction: () => ({ run: stepUpRun, active: false, sheet: null }),
}));

vi.mock("../../../shared/lib/query-client", () => ({
  queryClient: {
    invalidateQueries: vi.fn(),
  },
}));

vi.mock("../../../shared/providers/ToastProvider", () => ({
  useToast: () => ({
    pushToast,
  }),
}));

let ProfileWorkScreen: (typeof import("./ProfileWorkScreen"))["default"];

beforeAll(async () => {
  ProfileWorkScreen = (await import("./ProfileWorkScreen")).default;
});

const profileData = {
  user: {
    id: "user-1",
    firstName: "Mina",
    lastName: "Diaz",
    email: "mina@dubgrid.com",
  },
  currentOrg: {
    id: "577a93d3-8f6a-4b45-a93d-b9731122ce11",
    name: "DubGrid Health",
    slug: "dubgrid-health",
    labels: {
      focusArea: "Focus Area",
      certification: "Certification",
      role: "Role",
      department: "Department",
    },
  },
  linkedEmployee: {
    id: "d660d308-4e0d-4daf-84fd-6753405e6740",
    firstName: "Mina",
    lastName: "Diaz",
    employmentType: "full_time",
    status: "active",
    phone: "(415) 555-0199",
    email: "mina@dubgrid.com",
    certificationId: null,
    roleIds: [3],
    focusAreaIds: [2],
    departmentIds: [7],
    contactNotes: "",
    version: 4,
    employeeNumber: 87,
  },
  focusAreas: [
    {
      id: 2,
      name: "ICU",
      departmentId: 7,
    },
  ],
  currentMembership: {
    id: "577a93d3-8f6a-4b45-a93d-b9731122ce11",
    name: "DubGrid Health",
    slug: "dubgrid-health",
    orgRole: "super_admin",
    platformRole: "none",
    isCurrent: true,
  },
  managementDepartmentIds: [10],
  membershipUpdatedAt: "2026-05-01T00:00:00.000Z",
  pendingProfileChangeRequest: false,
};

describe("ProfileWorkScreen", () => {
  beforeEach(() => {
    resetNavigationShim();
    useMutation.mockReset();
    useQuery.mockReset();
    useAccessToken.mockReset();
    useBootstrap.mockReset();
    updateMobilePerson.mockReset();
    updateProfileAccount.mockReset();
    createProfileChangeRequest.mockReset().mockResolvedValue({ success: true });
    updateProfilePhone.mockReset().mockResolvedValue({ success: true });
    useOwnContactCheck
      .mockReset()
      .mockReturnValue({ checking: false, emailTaken: false, phoneTaken: false });
    pushToast.mockReset();
    routerBack.mockReset();
    requireMobileCredentialAssurance.mockReset().mockResolvedValue(undefined);
    updateUser.mockReset().mockResolvedValue({ error: null });
    stepUpRun
      .mockReset()
      .mockImplementation(async (action: (token: string) => Promise<unknown>) => {
        await action("step-up-token");
        return true;
      });

    useAccessToken.mockReturnValue("token-123");
    useQuery.mockReturnValue({
      data: profileData,
      error: null,
      isLoading: false,
      refetch: vi.fn(),
    });
    useBootstrap.mockReturnValue({
      data: {
        permissions: {
          canManageEmployees: true,
        },
        focusAreas: profileData.focusAreas,
        departments: [
          { id: 7, name: "Nursing", abbr: "NUR", type: "scheduled" },
          { id: 10, name: "Clinical Leadership", abbr: "CL", type: "management" },
        ],
        certifications: [
          {
            id: 5,
            name: "RN",
            abbr: "RN",
          },
        ],
        roles: [
          {
            id: 3,
            name: "Supervisor",
            abbr: "Supervisor",
          },
        ],
      },
      error: null,
      isLoading: false,
      refetch: vi.fn(),
    });
    useMutation.mockImplementation((options: { mutationFn: (variables?: unknown) => unknown }) => ({
      isPending: false,
      mutate: vi.fn((variables?: unknown) => options.mutationFn(variables)),
      // The screen confirms through `mutateAsync`, so the sheet's latch has a
      // promise to hold and a second confirm can't fire the save again.
      mutateAsync: vi.fn((variables?: unknown) =>
        Promise.resolve().then(() => options.mutationFn(variables)),
      ),
    }));
    updateMobilePerson.mockResolvedValue({
      success: true,
      person: profileData.linkedEmployee,
    });
    updateProfileAccount.mockResolvedValue({ success: true });
  });

  it("opens directly in the persistent account and staff editor", () => {
    render(<ProfileWorkScreen />);

    // The fields name themselves, so no heading sits over them.
    expect(screen.queryByText("Personal details")).not.toBeInTheDocument();
    expect(screen.queryByText("Work")).not.toBeInTheDocument();
    expect(screen.getByText("Employment")).toBeInTheDocument();
    expect(screen.getAllByText("Supervisor").length).toBeGreaterThan(0);
    expect(screen.getByLabelText("First name")).toBeInTheDocument();
    expect(screen.getByLabelText("Email")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "RN" })).toBeInTheDocument();
    expect(screen.getByLabelText("Internal notes")).toBeInTheDocument();
    // No Edit/view toggle: the screen opens straight into the editor, with no
    // separate "start editing" step. Its "Cancel" (asserted elsewhere) leaves
    // the screen entirely, unlike PersonDetailScreen's, which exits back to a
    // view mode this screen doesn't have.
    expect(screen.queryByRole("button", { name: "Edit" })).not.toBeInTheDocument();
  });

  it("preserves a dirty draft when the same profile refetches in the background", async () => {
    const view = render(<ProfileWorkScreen />);
    fireEvent.change(screen.getByLabelText("First name"), { target: { value: "Draft" } });

    useQuery.mockReturnValue({
      data: {
        ...profileData,
        user: { ...profileData.user, firstName: "Server" },
      },
      error: null,
      isLoading: false,
      refetch: vi.fn(),
    });
    view.rerender(<ProfileWorkScreen />);

    await waitFor(() => expect(screen.getByLabelText("First name")).toHaveValue("Draft"));
  });

  // The staff profile a manager opens names both, and reading your own record
  // told you neither: which department your focus areas place you in, or the
  // number an admin will ask you for.
  it("names your status as staff see it, with the day you're back when Away", () => {
    render(<ProfileWorkScreen />);
    expect(screen.getByText("Active")).toBeInTheDocument();
    cleanup();

    useQuery.mockReturnValue({
      data: {
        ...profileData,
        linkedEmployee: {
          ...profileData.linkedEmployee,
          status: "inactive",
          awayUntil: "2026-12-01",
        },
      },
      error: null,
      isLoading: false,
      refetch: vi.fn(),
    });
    render(<ProfileWorkScreen />);

    expect(screen.getByText("Away until Dec 1")).toBeInTheDocument();
    expect(screen.queryByText("Inactive")).not.toBeInTheDocument();
  });

  it("names your departments and staff number alongside the focus areas", () => {
    render(<ProfileWorkScreen />);

    expect(screen.getByText("Department")).toBeInTheDocument();
    expect(screen.getByText("Nursing")).toBeInTheDocument();
    // The kind you manage is a separate row from the kind you're scheduled in,
    // and its label is fixed rather than composed from the org's own noun.
    expect(screen.getByText("Administrative Teams")).toBeInTheDocument();
    expect(screen.getByText("Clinical Leadership")).toBeInTheDocument();
    expect(screen.getByText("Employee ID")).toBeInTheDocument();
    expect(screen.getByText("#87")).toBeInTheDocument();
  });

  function viewAsSomeoneWhoCantEdit({
    linkedEmployee = {},
    compactLabels = false,
  }: {
    linkedEmployee?: Partial<Omit<typeof profileData.linkedEmployee, "certificationId">> & {
      certificationId?: number | null;
    };
    compactLabels?: boolean;
  } = {}) {
    const bootstrap = useBootstrap();
    useBootstrap.mockReturnValue({
      ...bootstrap,
      data: {
        ...bootstrap.data,
        permissions: { canManageEmployees: false },
        currentOrg: { useCompactRoleCertificationLabels: compactLabels },
        certifications: [{ id: 5, name: "Registered Nurse", abbr: "RN" }],
        roles: [
          { id: 3, name: "Supervisor", abbr: "SUP" },
          { id: 4, name: "Charge", abbr: "CHG" },
        ],
      },
    });
    useQuery.mockReturnValue({
      data: {
        ...profileData,
        currentOrg: {
          ...profileData.currentOrg,
          labels: {
            ...profileData.currentOrg.labels,
            focusArea: "Wings",
            certification: "Skill Level",
            role: "Duties",
          },
        },
        managementDepartmentIds: [],
        linkedEmployee: { ...profileData.linkedEmployee, ...linkedEmployee },
      },
      error: null,
      isLoading: false,
      refetch: vi.fn(),
    });
  }

  // Someone who can't edit their profile used to find their own work facts
  // nowhere, though the profile hub sends them here for them.
  it("shows someone who can't edit their work facts read-only, in the organization's terms", () => {
    viewAsSomeoneWhoCantEdit({
      linkedEmployee: { employmentType: "part_time", certificationId: 5, roleIds: [4, 3] },
    });
    render(<ProfileWorkScreen />);

    expect(screen.getByText("Employment")).toBeInTheDocument();
    expect(screen.getByText("Employment")).toBeInTheDocument();
    expect(screen.getByText("Part-time")).toBeInTheDocument();
    expect(screen.getByText("Skill Level")).toBeInTheDocument();
    expect(screen.getByText("Registered Nurse")).toBeInTheDocument();
    expect(screen.getByText("Wings")).toBeInTheDocument();
    expect(screen.getByText("ICU")).toBeInTheDocument();
    expect(screen.getByText("Duties")).toBeInTheDocument();
    // In the order Settings lists them, not the order they were given.
    expect(screen.getByText("Supervisor, Charge")).toBeInTheDocument();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Internal notes")).not.toBeInTheDocument();
  });

  it("uses the organization's short names when it prefers them, and None when unset", () => {
    viewAsSomeoneWhoCantEdit({ compactLabels: true, linkedEmployee: { certificationId: null } });
    render(<ProfileWorkScreen />);

    expect(screen.getByText("Full-time")).toBeInTheDocument();
    expect(screen.getByText("None")).toBeInTheDocument();
    expect(screen.getByText("SUP")).toBeInTheDocument();
    expect(screen.queryByText("Supervisor")).not.toBeInTheDocument();
  });

  it("shows only employment to someone who manages and isn't on the schedule", () => {
    viewAsSomeoneWhoCantEdit({ linkedEmployee: { focusAreaIds: [] } });
    render(<ProfileWorkScreen />);

    expect(screen.getByText("Employment")).toBeInTheDocument();
    expect(screen.queryByText("Skill Level")).not.toBeInTheDocument();
    expect(screen.queryByText("Wings")).not.toBeInTheDocument();
    expect(screen.queryByText("Duties")).not.toBeInTheDocument();
  });

  function grantManagementAccessPermission() {
    // Reads the value `beforeEach` installed and layers the permission on it.
    const bootstrap = useBootstrap();
    useBootstrap.mockReturnValue({
      ...bootstrap,
      data: {
        ...bootstrap.data,
        permissions: { ...bootstrap.data.permissions, canManageManagementAccess: true },
      },
    });
  }

  // Web lets a super admin edit their own management departments from their
  // profile; here the row opens the same sheet a manager gets on a teammate,
  // aimed at your own membership, with your current departments checked.
  it("opens the management access sheet from your management row", () => {
    grantManagementAccessPermission();
    render(<ProfileWorkScreen />);

    fireEvent.click(screen.getByRole("button", { name: /^Administrative Teams/ }));

    expect(screen.getByText("Edit administrative teams")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Clinical Leadership" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
  });

  it("offers Add to an administrative team from the row when you manage nothing yet", () => {
    grantManagementAccessPermission();
    useQuery.mockReturnValue({
      data: { ...profileData, managementDepartmentIds: [] },
      error: null,
      isLoading: false,
      refetch: vi.fn(),
    });
    render(<ProfileWorkScreen />);

    const row = screen.getByRole("button", { name: /^Administrative Teams/ });
    expect(row).toHaveTextContent("None");
    fireEvent.click(row);

    expect(screen.getByText("Add to an administrative team")).toBeInTheDocument();
  });

  // Without the permission the departments stay a fact, not a control, and
  // someone who manages nothing sees no row at all.
  it("keeps the management row read-only without the permission", () => {
    render(<ProfileWorkScreen />);

    expect(screen.getByText("Clinical Leadership")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Administrative Teams/ })).not.toBeInTheDocument();
  });

  // The same allowance the person page makes for a teammate with management
  // access: coming off the schedule is a consequence to announce, not a
  // missing answer to block on.
  it("lets a management user clear their own focus areas, with the notice", async () => {
    render(<ProfileWorkScreen />);

    fireEvent.click(screen.getByRole("checkbox", { name: "ICU" }));

    expect(
      screen.getByText(
        "Saving now removes you from the schedule. You'll stay on your administrative teams.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText("Select at least one focus area.")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).not.toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => {
      expect(updateMobilePerson).toHaveBeenCalledWith(
        "token-123",
        "d660d308-4e0d-4daf-84fd-6753405e6740",
        expect.objectContaining({ focusAreaIds: [] }),
      );
    });
  });

  it("asks about your shifts in a focus area you leave, then saves with the answer (51i)", async () => {
    updateMobilePerson.mockImplementation(
      async (_token: string, _id: string, body: { focusAreaShifts?: string }) => {
        if (!body.focusAreaShifts) {
          throw new ApiResponseError("Choose", 409, {
            code: "FOCUS_AREA_SHIFTS_DECISION",
            error: "Choose whether to clear or keep their 1 upcoming shift in ICU.",
            focusAreaShifts: [
              {
                focusAreaId: 2,
                focusAreaName: "ICU",
                count: 1,
                firstDate: "2026-11-03",
                lastDate: "2026-11-03",
              },
            ],
          });
        }
        return { success: true, person: profileData.linkedEmployee };
      },
    );
    render(<ProfileWorkScreen />);

    fireEvent.click(screen.getByRole("checkbox", { name: "ICU" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText("Clear your upcoming shifts in ICU?")).toBeInTheDocument();
    expect(
      screen.getByText("You have 1 upcoming shift in ICU, on Tue, Nov 3."),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear shifts" }));

    await waitFor(() => expect(updateMobilePerson).toHaveBeenCalledTimes(2));
    expect(updateMobilePerson.mock.calls[1]![2]).toMatchObject({
      focusAreaIds: [],
      focusAreaShifts: "clear",
    });
  });

  it("still requires a focus area from someone with no management access", () => {
    useQuery.mockReturnValue({
      data: { ...profileData, managementDepartmentIds: [] },
      error: null,
      isLoading: false,
      refetch: vi.fn(),
    });
    render(<ProfileWorkScreen />);

    fireEvent.click(screen.getByRole("checkbox", { name: "ICU" }));

    expect(screen.getByText("Select at least one focus area.")).toBeInTheDocument();
    expect(screen.queryByText(/Saving now removes you/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });

  it("carries no organization block — that is the profile hub's job", () => {
    render(<ProfileWorkScreen />);

    // This page edits the account and staff record. Which organization that
    // record lives in used to sit above the editable fields, making the first
    // thing on "Profile details" the one thing that isn't a profile detail.
    expect(screen.queryByText("Organization")).not.toBeInTheDocument();
    expect(screen.queryByText("Domain")).not.toBeInTheDocument();
  });

  it("offers Save once a field changes, then saves", async () => {
    render(<ProfileWorkScreen />);

    expect(screen.getByLabelText("First name")).toBeInTheDocument();
    expect(screen.getByLabelText("Email")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Discard" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("radio", { name: "RN" }));

    expect(screen.getByRole("button", { name: "Save" })).not.toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.queryByRole("alert")).toBeNull();

    await waitFor(() => {
      expect(updateMobilePerson).toHaveBeenCalledWith(
        "token-123",
        "d660d308-4e0d-4daf-84fd-6753405e6740",
        expect.objectContaining({
          expectedVersion: 4,
          certificationId: 5,
          focusAreaIds: [2],
          roleIds: [3],
          departmentIds: [7],
        }),
      );
    });
  });

  it("explains an email-change request before submitting it", () => {
    render(<ProfileWorkScreen />);
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "new@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const confirmation = screen.getByRole("alert");
    expect(confirmation).toHaveTextContent("Change your sign-in email to new@example.com?");
    expect(confirmation).toHaveTextContent("new@example.com");
    expect(updateMobilePerson).not.toHaveBeenCalled();
    expect(updateProfileAccount).not.toHaveBeenCalled();
    fireEvent.click(within(confirmation).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByLabelText("Email")).toHaveValue("new@example.com");
  });

  it("says a sign-in email change applies to every organization", () => {
    render(<ProfileWorkScreen />);
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "new@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Your email changes for every organization you belong to.",
    );
  });

  it("confirms identity before writing any part of an email-changing save", async () => {
    const calls: string[] = [];
    requireMobileCredentialAssurance.mockImplementation(async () => {
      calls.push("assurance");
    });
    updateProfileAccount.mockImplementation(async () => {
      calls.push("profile");
      return { success: true };
    });
    updateUser.mockImplementation(async () => {
      calls.push("email");
      return { error: null };
    });

    render(<ProfileWorkScreen />);
    fireEvent.change(screen.getByLabelText("First name"), { target: { value: "Mia" } });
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "new@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    fireEvent.click(
      within(screen.getByRole("alert")).getByRole("button", { name: "Request changes" }),
    );

    await waitFor(() => expect(updateUser).toHaveBeenCalledWith({ email: "new@example.com" }));
    expect(stepUpRun).toHaveBeenCalledTimes(1);
    expect(requireMobileCredentialAssurance).toHaveBeenCalledWith("step-up-token");
    expect(calls[0]).toBe("assurance");
  });

  it("writes nothing when the identity check refuses an email change", async () => {
    requireMobileCredentialAssurance.mockRejectedValue(new Error("STEP_UP_REQUIRED"));

    render(<ProfileWorkScreen />);
    fireEvent.change(screen.getByLabelText("First name"), { target: { value: "Mia" } });
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "new@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    fireEvent.click(
      within(screen.getByRole("alert")).getByRole("button", { name: "Request changes" }),
    );

    await waitFor(() => expect(requireMobileCredentialAssurance).toHaveBeenCalled());
    await act(async () => {});
    expect(updateProfileAccount).not.toHaveBeenCalled();
    expect(updateMobilePerson).not.toHaveBeenCalled();
    expect(updateUser).not.toHaveBeenCalled();
  });

  it("leaves a clean draft to the back button, with no Cancel of its own", () => {
    render(<ProfileWorkScreen />);

    expect(screen.queryByRole("button", { name: "Cancel" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Discard" })).not.toBeInTheDocument();
  });

  it("swaps Cancel for Discard once edited, and Discard resets without leaving", () => {
    render(<ProfileWorkScreen />);

    fireEvent.click(screen.getByRole("radio", { name: "RN" }));
    expect(screen.getByRole("button", { name: "Discard" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Discard" }));

    // Reset in place. Leaving with edits in hand is the back gesture's job, so
    // Discard must not navigate.
    expect(routerBack).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Discard" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument();
  });

  it("hides an incompatible new role while keeping the selected role removable", () => {
    useBootstrap.mockReturnValue({
      data: {
        permissions: { canManageEmployees: true },
        focusAreas: profileData.focusAreas,
        departments: [],
        certifications: [{ id: 5, name: "Registered Nurse", abbr: "RN" }],
        currentOrg: { useCompactRoleCertificationLabels: true },
        roles: [
          { id: 3, name: "Supervisor", abbr: "SUP", requiredCertificationIds: [5] },
          { id: 4, name: "Clinical Lead", abbr: "CL", requiredCertificationIds: [5] },
        ],
      },
      error: null,
      isLoading: false,
      refetch: vi.fn(),
    });

    render(<ProfileWorkScreen />);

    const selectedRole = screen.getByRole("checkbox", { name: "SUP" });
    expect(selectedRole).not.toBeDisabled();
    expect(screen.queryByRole("checkbox", { name: "CL" })).not.toBeInTheDocument();

    fireEvent.click(selectedRole);
    expect(screen.getByRole("button", { name: "Save" })).not.toBeDisabled();
  });

  it("goes back without asking while there is nothing to lose", () => {
    render(<ProfileWorkScreen />);

    // Open but untouched. On iOS the whole screen is a back-swipe target, so a
    // guard that fired here would interrupt an ordinary swipe back.
    act(() => {
      expect(pressBack()).toBe(false);
    });
    expect(navigatedActions).toEqual([{ type: "GO_BACK" }]);
  });

  it("asks before a back press throws away an edit, and leaves once discarded", async () => {
    render(<ProfileWorkScreen />);
    fireEvent.click(screen.getByRole("radio", { name: "RN" }));

    act(() => {
      expect(pressBack()).toBe(true);
    });
    expect(navigatedActions).toHaveLength(0);
    expect(screen.getByText("Save your changes?")).toBeInTheDocument();

    fireEvent.click(within(screen.getByRole("alert")).getByRole("button", { name: "Discard" }));

    // Asserting the action actually lands is the point: `usePreventRemove`
    // reads the render-time flag, so a guard that dispatches before React has
    // committed it vetoes its own exit and the back button silently dies.
    // It lands a beat later now — the exit waits for the confirmation modal to
    // finish leaving, because dismissing both at once is what iOS drops.
    await waitFor(() => {
      expect(navigatedActions).toEqual([{ type: "GO_BACK" }]);
    });
  });

  it("keeps the edit when the back press is called off", () => {
    render(<ProfileWorkScreen />);
    fireEvent.click(screen.getByRole("radio", { name: "RN" }));

    act(() => {
      pressBack();
    });
    fireEvent.click(
      within(screen.getByRole("alert")).getByRole("button", { name: "Keep editing" }),
    );

    expect(navigatedActions).toHaveLength(0);
    expect(screen.queryByText("Save your changes?")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).not.toBeDisabled();
  });

  it("saves from the back press's question, then leaves", async () => {
    render(<ProfileWorkScreen />);
    fireEvent.click(screen.getByRole("radio", { name: "RN" }));

    act(() => {
      pressBack();
    });
    fireEvent.click(within(screen.getByRole("alert")).getByRole("button", { name: "Save" }));

    await waitFor(() => {
      expect(updateMobilePerson).toHaveBeenCalledWith(
        "token-123",
        "d660d308-4e0d-4daf-84fd-6753405e6740",
        expect.objectContaining({ certificationId: 5 }),
      );
    });
    await waitFor(() => {
      expect(navigatedActions).toEqual([{ type: "GO_BACK" }]);
    });
  });

  it("stays when the save from the question fails", async () => {
    updateMobilePerson.mockRejectedValue(new Error("offline"));
    render(<ProfileWorkScreen />);
    fireEvent.click(screen.getByRole("radio", { name: "RN" }));

    act(() => {
      pressBack();
    });
    fireEvent.click(within(screen.getByRole("alert")).getByRole("button", { name: "Save" }));

    await waitFor(() => {
      expect(screen.queryByText("Save your changes?")).not.toBeInTheDocument();
    });
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(navigatedActions).toHaveLength(0);
  });
  it("keeps what you typed when the session token is refreshed", async () => {
    const view = render(<ProfileWorkScreen />);
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "new@example.com" } });

    useAccessToken.mockReturnValue("token-456");
    useQuery.mockReturnValue({
      data: { ...profileData },
      error: null,
      isLoading: false,
      refetch: vi.fn(),
    });
    view.rerender(<ProfileWorkScreen />);

    await waitFor(() => expect(screen.getByLabelText("Email")).toHaveValue("new@example.com"));
  });

  it("closes the email confirmation when the identity check is cancelled", async () => {
    stepUpRun.mockReset().mockResolvedValue(false);
    render(<ProfileWorkScreen />);
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "new@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    fireEvent.click(
      within(screen.getByRole("alert")).getByRole("button", { name: "Request changes" }),
    );

    await waitFor(() => expect(stepUpRun).toHaveBeenCalledTimes(1));
    await act(async () => {});
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByText("Send name change request?")).toBeNull();
    expect(screen.getByLabelText("Email")).toHaveValue("new@example.com");
    expect(updateUser).not.toHaveBeenCalled();
    expect(createProfileChangeRequest).not.toHaveBeenCalled();
  });

  it("never offers a Super Admin a name change request while permissions load", () => {
    useBootstrap.mockReturnValue({
      data: undefined,
      error: null,
      isLoading: true,
      refetch: vi.fn(),
    });
    render(<ProfileWorkScreen />);
    fireEvent.change(screen.getByLabelText("First name"), { target: { value: "Mia" } });

    expect(screen.queryByRole("button", { name: "Send request" })).toBeNull();
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });

  it("sends no name change request when only the phone changes", async () => {
    useBootstrap.mockReturnValue({
      data: { permissions: { canManageEmployees: false }, focusAreas: [], departments: [] },
      error: null,
      isLoading: false,
      refetch: vi.fn(),
    });
    useQuery.mockReturnValue({
      data: {
        ...profileData,
        user: { ...profileData.user, firstName: "Mina " },
        linkedEmployee: { ...profileData.linkedEmployee, phone: "415-555-0199" },
      },
      error: null,
      isLoading: false,
      refetch: vi.fn(),
    });
    render(<ProfileWorkScreen />);
    fireEvent.change(screen.getByLabelText("Phone"), { target: { value: "415-555-0100" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(updateProfilePhone).toHaveBeenCalledTimes(1));
    expect(createProfileChangeRequest).not.toHaveBeenCalled();
  });

  it("says only that a name change was asked for when nothing was saved", async () => {
    useBootstrap.mockReturnValue({
      data: { permissions: { canManageEmployees: false }, focusAreas: [], departments: [] },
      error: null,
      isLoading: false,
      refetch: vi.fn(),
    });
    useMutation.mockImplementation(
      (options: {
        mutationFn: (variables?: unknown) => Promise<unknown>;
        onSuccess?: (result: unknown) => unknown;
      }) => ({
        isPending: false,
        mutate: vi.fn(),
        mutateAsync: vi.fn(async (variables?: unknown) => {
          const result = await options.mutationFn(variables);
          await options.onSuccess?.(result);
          return result;
        }),
      }),
    );
    useQuery.mockReturnValue({
      data: profileData,
      error: null,
      isLoading: false,
      refetch: vi.fn().mockResolvedValue({ data: profileData }),
    });
    render(<ProfileWorkScreen />);
    fireEvent.change(screen.getByLabelText("First name"), { target: { value: "Mia" } });
    fireEvent.click(screen.getByRole("button", { name: /Save|Send request/ }));
    const alert = screen.queryByRole("alert");
    if (alert) fireEvent.click(within(alert).getByRole("button", { name: "Send request" }));

    await waitFor(() =>
      expect(pushToast).toHaveBeenCalledWith({
        tone: "success",
        message: "Name change request sent.",
      }),
    );
  });

  it("refuses an email another account uses without saying whose, or to try again", async () => {
    updateUser.mockResolvedValue({
      error: {
        code: "email_exists",
        message: "A user with this email address has already been registered",
      },
    });
    useMutation.mockImplementation(
      (options: {
        mutationFn: (variables?: unknown) => Promise<unknown>;
        onSuccess?: (result: unknown) => unknown;
      }) => ({
        isPending: false,
        mutate: vi.fn(),
        mutateAsync: vi.fn(async (variables?: unknown) => {
          const result = await options.mutationFn(variables);
          await options.onSuccess?.(result);
          return result;
        }),
      }),
    );
    useQuery.mockReturnValue({
      data: profileData,
      error: null,
      isLoading: false,
      refetch: vi.fn().mockResolvedValue({ data: profileData }),
    });
    render(<ProfileWorkScreen />);
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "taken@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    fireEvent.click(
      within(screen.getByRole("alert")).getByRole("button", { name: "Request changes" }),
    );

    await waitFor(() =>
      expect(pushToast).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Email not changed",
          message: "We can't use that email. Try a different one.",
        }),
      ),
    );
  });

  it("checks a changed email and phone while you type, and nothing else", () => {
    render(<ProfileWorkScreen />);
    expect(useOwnContactCheck).toHaveBeenLastCalledWith(
      expect.objectContaining({ accessToken: "token-123", email: null, phone: null }),
    );

    fireEvent.change(screen.getByLabelText("Email"), { target: { value: " new@example.com " } });
    fireEvent.change(screen.getByLabelText("Phone"), { target: { value: "415-555-0100" } });
    expect(useOwnContactCheck).toHaveBeenLastCalledWith(
      expect.objectContaining({ email: "new@example.com", phone: "415-555-0100" }),
    );

    // A half-typed address and the saved number written another way aren't asked about.
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "new@" } });
    fireEvent.change(screen.getByLabelText("Phone"), { target: { value: "4155550199" } });
    expect(useOwnContactCheck).toHaveBeenLastCalledWith(
      expect.objectContaining({ email: null, phone: null }),
    );
  });

  it("names a taken email and phone under their fields and keeps Save off", () => {
    useOwnContactCheck.mockReturnValue({ checking: false, emailTaken: true, phoneTaken: true });
    render(<ProfileWorkScreen />);
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "lee@example.com" } });
    fireEvent.change(screen.getByLabelText("Phone"), { target: { value: "415-555-0100" } });

    expect(screen.getByText("That email belongs to someone else.")).toBeInTheDocument();
    expect(screen.getByText("That phone number belongs to someone else.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });

  it("waits for the check before Save is offered", () => {
    useOwnContactCheck.mockReturnValue({ checking: true, emailTaken: false, phoneTaken: false });
    render(<ProfileWorkScreen />);
    fireEvent.change(screen.getByLabelText("Phone"), { target: { value: "415-555-0100" } });

    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });
});
