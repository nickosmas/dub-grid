import type { ComponentProps } from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { TestPortal } from "@/components/gridmaster/portal/portal-test-utils";
import { PersonInvitationActions } from "@/components/gridmaster/person/PersonInvitationActions";
import { PersonStaffActions as StaffActions } from "@/components/gridmaster/person/PersonStaffActions";
import type {
  GridmasterPersonOrganization,
  GridmasterStaffRecord,
} from "@/features/gridmaster/person-record";
import type { AbsenceType, Invitation } from "@/types";

const activateEmployee = vi.fn();
const deactivateEmployee = vi.fn();
const removeEmployee = vi.fn();
const updateEmployee = vi.fn();
const reinstateEmployee = vi.fn();
const suspendEmployee = vi.fn();
const setEmployeePlannedChange = vi.fn();
const setEmployeeReturnDate = vi.fn();
const setEmployeeSuspendedUntil = vi.fn();
const resendOrganizationInvitationGuarded = vi.fn();
const revokeOrganizationInvitationGuarded = vi.fn();
const requireCredentialAssurance = vi.fn();
const stepUpRun = vi.fn();

const {
  EmployeeProfileConflictError,
  EmployeeStatusConflictError,
  EmployeeContactConflictError,
  FocusAreaShiftsCancelledError,
  InvitationAccessConflictError,
} = vi.hoisted(() => ({
  EmployeeProfileConflictError: class extends Error {},
  EmployeeStatusConflictError: class extends Error {},
  EmployeeContactConflictError: class extends Error {},
  FocusAreaShiftsCancelledError: class extends Error {},
  InvitationAccessConflictError: class extends Error {},
}));

vi.mock("@/features/employees/client", () => ({
  EmployeeProfileConflictError,
  EmployeeStatusConflictError,
  EmployeeContactConflictError,
  FocusAreaShiftsCancelledError,
  checkEmployeeEmailConflict: async () => ({ conflict: false }),
  checkEmployeePhoneConflict: async () => ({ conflict: false }),
  fetchEmployeeHasStarted: async () => true,
  activateEmployee: (...args: unknown[]) => activateEmployee(...args),
  deactivateEmployee: (...args: unknown[]) => deactivateEmployee(...args),
  removeEmployee: (...args: unknown[]) => removeEmployee(...args),
  updateEmployee: (...args: unknown[]) => updateEmployee(...args),
  reinstateEmployee: (...args: unknown[]) => reinstateEmployee(...args),
  suspendEmployee: (...args: unknown[]) => suspendEmployee(...args),
  setEmployeePlannedChange: (...args: unknown[]) => setEmployeePlannedChange(...args),
  setEmployeeReturnDate: (...args: unknown[]) => setEmployeeReturnDate(...args),
  setEmployeeSuspendedUntil: (...args: unknown[]) => setEmployeeSuspendedUntil(...args),
  plannedChangeToast: () => "Planned time away canceled",
}));
vi.mock("@/features/organization/client", () => ({
  InvitationAccessConflictError,
  createOrganizationInvitation: vi.fn(),
  resendOrganizationInvitationGuarded: (...args: unknown[]) =>
    resendOrganizationInvitationGuarded(...args),
  revokeOrganizationInvitationGuarded: (...args: unknown[]) =>
    revokeOrganizationInvitationGuarded(...args),
}));
vi.mock("@/hooks/useIsInSandbox", () => ({ useIsInSandbox: () => false }));
vi.mock("@/hooks/useClientFeatureFlags", () => ({
  useClientFeatureFlags: () => ({ email: true }),
}));
vi.mock("@/features/account/client", () => ({
  updateBrowserUserEmail: vi.fn(),
  requireCredentialAssurance: (...args: unknown[]) => requireCredentialAssurance(...args),
}));
vi.mock("@/hooks/useStepUpAction", () => ({
  useStepUpAction: () => ({ run: stepUpRun, dialog: null }),
}));
vi.mock("@/components/ui/calendar-date-picker", () => ({
  default: ({
    value,
    onChange,
    label,
  }: {
    value: string;
    onChange: (value: string) => void;
    label?: string;
  }) => <input aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} />,
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const ORG = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const STAFF = "44444444-4444-4444-8444-444444444444";

function staff(overrides: Partial<GridmasterStaffRecord> = {}): GridmasterStaffRecord {
  return {
    id: STAFF,
    orgId: ORG,
    employeeNumber: 7,
    firstName: "Ada",
    lastName: "Lovelace",
    employmentType: "full_time",
    status: "active",
    statusChangedAt: null,
    statusNote: "",
    certificationId: null,
    roleIds: [],
    seniority: 1,
    focusAreaIds: [],
    phone: "555-0100",
    email: "ada@example.com",
    contactNotes: "",
    archivedAt: null,
    userId: "11111111-1111-4111-8111-111111111111",
    departmentIds: [],
    deptAdminIds: [],
    version: 4,
    createdAt: "2026-01-01T00:00:00.000Z",
    createdBy: null,
    updatedBy: null,
    updatedAt: null,
    ...overrides,
  };
}

const VACATION = { id: 3, orgId: ORG, label: "V", name: "Vacation" } as AbsenceType;

const organization = {
  org: { id: ORG, name: "Calm Haven", slug: "calmhaven" },
  timeZone: "America/Los_Angeles",
  absenceTypes: [VACATION],
  choices: {
    focusAreas: [
      { id: 1, orgId: ORG, departmentId: null, name: "East", color: "#fff", sortOrder: 1 },
      { id: 2, orgId: ORG, departmentId: null, name: "West", color: "#fff", sortOrder: 2 },
    ],
    certifications: [],
    roles: [],
  },
  terminology: {
    focusAreaLabel: "Wings",
    certificationLabel: "Skill Levels",
    roleLabel: "Positions",
    departmentLabel: "Units",
  },
  names: { departments: {}, focusAreas: {}, roles: {}, certifications: {} },
  membership: null,
  employees: [],
  invitations: [],
} satisfies GridmasterPersonOrganization;

function PersonStaffActions(props: Omit<ComponentProps<typeof StaffActions>, "organization">) {
  return <StaffActions organization={organization} {...props} />;
}

function choose(label: RegExp) {
  fireEvent.click(screen.getByRole("button", { name: "Change staff status" }));
  fireEvent.click(screen.getByRole("radio", { name: label }));
}

function invitation(overrides: Partial<Invitation> = {}): Invitation {
  return {
    id: "inv-1",
    orgId: ORG,
    invitedBy: null,
    email: "grace@example.com",
    roleToAssign: "user",
    expiresAt: "2025-06-04T00:00:00.000Z",
    acceptedAt: null,
    revokedAt: null,
    createdAt: "2025-06-01T00:00:00.000Z",
    updatedAt: "2025-06-01T00:00:00.000Z",
    employeeId: STAFF,
    ...overrides,
  };
}

function confirm(dialogName: string | RegExp, buttonName: string) {
  fireEvent.click(
    within(screen.getByRole("alertdialog", { name: dialogName })).getByRole("button", {
      name: buttonName,
    }),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  stepUpRun.mockImplementation(async (action: (token: string) => Promise<unknown>) => {
    await action("fresh-token");
    return true;
  });
  requireCredentialAssurance.mockResolvedValue({ success: true });
  for (const mock of [activateEmployee, deactivateEmployee, removeEmployee, updateEmployee]) {
    mock.mockResolvedValue({});
  }
  resendOrganizationInvitationGuarded.mockResolvedValue({});
  revokeOrganizationInvitationGuarded.mockResolvedValue({});
});

describe("PersonStaffActions", () => {
  it("says which organization a change reaches and which it leaves alone", () => {
    render(
      <PersonStaffActions
        employee={staff({ focusAreaIds: [1] })}
        otherOrganizationNames={["Birch Court", "Cedar Grove"]}
        onChanged={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Change staff status" }));
    expect(
      screen.getByRole("alertdialog", { name: "Change staff status at Calm Haven" }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: /^Away/ }));
    const dialog = screen.getByRole("alertdialog", {
      name: "Mark Ada Lovelace away at Calm Haven?",
    });
    expect(dialog).toHaveTextContent("Nothing changes at Birch Court and Cedar Grove.");
  });

  it("names the organization an offboarded person can't sign in to", () => {
    render(
      <PersonStaffActions
        employee={staff({ focusAreaIds: [1] })}
        otherOrganizationNames={["Birch", "Cedar", "Dale", "Elm"]}
        onChanged={vi.fn()}
      />,
    );
    choose(/^Offboarded/);
    const dialog = screen.getByRole("alertdialog");
    expect(dialog).toHaveTextContent("They can no longer sign in to Calm Haven.");
    expect(dialog).toHaveTextContent("Nothing changes at their 4 other organizations.");
  });

  it("marks someone away with a start, a return date and a reason", async () => {
    const onChanged = vi.fn();
    render(<PersonStaffActions employee={staff({ focusAreaIds: [1] })} onChanged={onChanged} />);
    choose(/^Away/);
    fireEvent.change(screen.getByLabelText("Reason (optional)"), { target: { value: " Leave " } });
    fireEvent.change(screen.getByLabelText("Starts"), { target: { value: "2099-01-05" } });
    fireEvent.change(screen.getByLabelText("Return date"), { target: { value: "2099-01-12" } });
    expect(screen.getByLabelText("Absence")).toBeEnabled();
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: /away/i }));

    // Through step-up after the credential check, with the assured token (F-96).
    await waitFor(() =>
      expect(deactivateEmployee).toHaveBeenCalledWith(
        STAFF,
        "Leave",
        ORG,
        4,
        "fresh-token",
        "2099-01-12",
        null,
        "2099-01-05",
      ),
    );
    expect(requireCredentialAssurance).toHaveBeenCalledWith("fresh-token");
    expect(onChanged).toHaveBeenCalled();
  });

  it("offboards after a last day", async () => {
    render(<PersonStaffActions employee={staff({ focusAreaIds: [1] })} onChanged={vi.fn()} />);
    choose(/^Offboarded/);
    fireEvent.change(screen.getByLabelText("Last day"), { target: { value: "2099-01-05" } });
    const buttons = within(screen.getByRole("alertdialog")).getAllByRole("button");
    fireEvent.click(buttons[buttons.length - 1]);
    await waitFor(() =>
      expect(removeEmployee).toHaveBeenCalledWith(
        STAFF,
        ORG,
        4,
        undefined,
        "fresh-token",
        "2099-01-05",
      ),
    );
  });

  it("suspends with an end date", async () => {
    render(<PersonStaffActions employee={staff({ focusAreaIds: [1] })} onChanged={vi.fn()} />);
    choose(/^Suspended/);
    fireEvent.change(screen.getByLabelText("Ends"), { target: { value: "2099-01-05" } });
    confirm("Suspend Ada Lovelace at Calm Haven?", "Suspend");
    await waitFor(() =>
      expect(suspendEmployee).toHaveBeenCalledWith(STAFF, ORG, 4, "fresh-token", {
        startDate: null,
        until: "2099-01-05",
        note: undefined,
      }),
    );
  });

  it("cancels time away that's planned", async () => {
    render(
      <PersonStaffActions
        employee={staff({
          focusAreaIds: [1],
          plannedStatus: "away",
          plannedFrom: "2099-01-05",
          plannedUntil: "2099-01-12",
        })}
        onChanged={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Edit plan" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel planned time away" }));
    const buttons = within(screen.getByRole("alertdialog")).getAllByRole("button");
    fireEvent.click(buttons[buttons.length - 1]);
    await waitFor(() =>
      expect(setEmployeePlannedChange).toHaveBeenCalledWith(STAFF, ORG, 4, null, "fresh-token"),
    );
  });

  it("restores an archived record", async () => {
    render(<PersonStaffActions employee={staff({ status: "removed" })} onChanged={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: "Restore" }));
    confirm("Restore Ada Lovelace at Calm Haven?", "Restore");

    await waitFor(() => expect(activateEmployee).toHaveBeenCalledWith(STAFF, ORG, 4, undefined));
  });

  it("marks an away record active", async () => {
    render(<PersonStaffActions employee={staff({ status: "inactive" })} onChanged={vi.fn()} />);

    expect(screen.queryByRole("button", { name: "Mark away" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Mark active" }));
    confirm("Mark Ada Lovelace active at Calm Haven?", "Mark active");

    await waitFor(() => expect(activateEmployee).toHaveBeenCalledWith(STAFF, ORG, 4, undefined));
  });

  it("reloads and says so when the record changed elsewhere", async () => {
    removeEmployee.mockRejectedValueOnce(new EmployeeStatusConflictError());
    const onChanged = vi.fn();
    render(<PersonStaffActions employee={staff({ focusAreaIds: [1] })} onChanged={onChanged} />);

    choose(/^Offboarded/);
    confirm("Offboard Ada Lovelace at Calm Haven?", "Offboard");

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Someone else just changed their details. Refresh and try again.",
      ),
    );
    expect(onChanged).toHaveBeenCalled();
  });

  it("edits everything the organization's own editor does", async () => {
    render(<PersonStaffActions employee={staff({ focusAreaIds: [1] })} onChanged={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: "Edit staff record" }));
    const dialog = screen.getByRole("dialog", { name: "Edit staff record at Calm Haven" });
    // A joined person's email is their sign-in email, so it stays locked here.
    expect(
      within(dialog).getByRole("button", { name: "Email, ada@example.com, locked" }),
    ).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText("Phone"), {
      target: { value: "(415) 555-0199" },
    });
    fireEvent.click(within(dialog).getByText("West"));
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));

    await waitFor(() => expect(updateEmployee).toHaveBeenCalled());
    const [saved, orgId, version] = updateEmployee.mock.calls[0];
    expect(saved).toMatchObject({
      phone: "(415) 555-0199",
      email: "ada@example.com",
      focusAreaIds: [1, 2],
    });
    expect(saved).not.toHaveProperty("orgId");
    expect(saved).not.toHaveProperty("createdBy");
    expect([orgId, version]).toEqual([ORG, 4]);
  });

  it("edits an unlinked record's email and shows a contact conflict", async () => {
    updateEmployee.mockRejectedValueOnce(
      new EmployeeContactConflictError("That email is already used by another person."),
    );
    render(
      <PersonStaffActions
        employee={staff({ userId: null, focusAreaIds: [1], phone: "" })}
        onChanged={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Edit staff record" }));
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "grace@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("That email is already used by another person."),
    );
    expect(updateEmployee.mock.calls[0][0]).toMatchObject({ email: "grace@example.com" });
    expect(
      screen.getByRole("dialog", { name: "Edit staff record at Calm Haven" }),
    ).toBeInTheDocument();
  });

  it("keeps an offboarded record closed to edits until it's restored", () => {
    render(<PersonStaffActions employee={staff({ status: "removed" })} onChanged={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Edit staff record" })).toHaveAccessibleDescription(
      "Restore them first to edit their staff record",
    );
  });
});

describe("PersonInvitationActions", () => {
  it("resends an expired invitation by its id", async () => {
    const onChanged = vi.fn();
    render(
      <TestPortal start={{ page: "people" }}>
        {() => <PersonInvitationActions invitation={invitation()} onChanged={onChanged} />}
      </TestPortal>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Resend" }));
    confirm(/^Resend the invitation to /, "Resend");

    await waitFor(() =>
      expect(resendOrganizationInvitationGuarded).toHaveBeenCalledWith({
        orgId: ORG,
        invitationId: "inv-1",
        expectedUpdatedAt: "2025-06-01T00:00:00.000Z",
      }),
    );
    expect(onChanged).toHaveBeenCalled();
  });

  it("revokes an open invitation", async () => {
    render(
      <TestPortal start={{ page: "people" }}>
        {() => <PersonInvitationActions invitation={invitation()} onChanged={vi.fn()} />}
      </TestPortal>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Revoke" }));
    confirm(/^Revoke the invitation to /, "Revoke");

    await waitFor(() => expect(revokeOrganizationInvitationGuarded).toHaveBeenCalled());
  });

  it("offers nothing for an accepted or revoked invitation", () => {
    render(
      <>
        <PersonInvitationActions
          invitation={invitation({ acceptedAt: "2025-06-02T00:00:00.000Z" })}
          onChanged={vi.fn()}
        />
        <PersonInvitationActions
          invitation={invitation({ id: "inv-2", revokedAt: "2025-06-02T00:00:00.000Z" })}
          onChanged={vi.fn()}
        />
      </>,
    );
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
