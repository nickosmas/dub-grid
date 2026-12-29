import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { TestPortal } from "@/components/gridmaster/portal/portal-test-utils";
import { PersonInvitationActions } from "@/components/gridmaster/person/PersonInvitationActions";
import { PersonStaffActions } from "@/components/gridmaster/person/PersonStaffActions";
import type { GridmasterStaffRecord } from "@/features/gridmaster/person-record";
import type { Invitation } from "@/types";

const activateEmployee = vi.fn();
const deactivateEmployee = vi.fn();
const removeEmployee = vi.fn();
const updateEmployee = vi.fn();
const resendOrganizationInvitationGuarded = vi.fn();
const revokeOrganizationInvitationGuarded = vi.fn();
const requireCredentialAssurance = vi.fn();
const stepUpRun = vi.fn();

const {
  EmployeeProfileConflictError,
  EmployeeStatusConflictError,
  EmployeeContactConflictError,
  InvitationAccessConflictError,
} = vi.hoisted(() => ({
  EmployeeProfileConflictError: class extends Error {},
  EmployeeStatusConflictError: class extends Error {},
  EmployeeContactConflictError: class extends Error {},
  InvitationAccessConflictError: class extends Error {},
}));

vi.mock("@/features/employees/client", () => ({
  EmployeeProfileConflictError,
  EmployeeStatusConflictError,
  EmployeeContactConflictError,
  activateEmployee: (...args: unknown[]) => activateEmployee(...args),
  deactivateEmployee: (...args: unknown[]) => deactivateEmployee(...args),
  removeEmployee: (...args: unknown[]) => removeEmployee(...args),
  updateEmployee: (...args: unknown[]) => updateEmployee(...args),
}));
vi.mock("@/features/organization/client", () => ({
  InvitationAccessConflictError,
  resendOrganizationInvitationGuarded: (...args: unknown[]) =>
    resendOrganizationInvitationGuarded(...args),
  revokeOrganizationInvitationGuarded: (...args: unknown[]) =>
    revokeOrganizationInvitationGuarded(...args),
}));
vi.mock("@/features/account/client", () => ({
  requireCredentialAssurance: (...args: unknown[]) => requireCredentialAssurance(...args),
}));
vi.mock("@/hooks/useStepUpAction", () => ({
  useStepUpAction: () => ({ run: stepUpRun, dialog: null }),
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
        organizationName="Calm Haven"
        otherOrganizationNames={["Birch Court", "Cedar Grove"]}
        onChanged={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Mark away" }));
    const dialog = screen.getByRole("alertdialog", {
      name: "Mark Ada Lovelace away at Calm Haven?",
    });
    expect(dialog).toHaveTextContent("Nothing changes at Birch Court and Cedar Grove.");
  });

  it("names the organization an offboarded person can't sign in to", () => {
    render(
      <PersonStaffActions
        employee={staff({ userId: "user-1" })}
        organizationName="Calm Haven"
        otherOrganizationNames={["Birch", "Cedar", "Dale", "Elm"]}
        onChanged={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Offboard" }));
    const dialog = screen.getByRole("alertdialog");
    expect(dialog).toHaveTextContent("They can no longer sign in to Calm Haven.");
    expect(dialog).toHaveTextContent("Nothing changes at their 4 other organizations.");
  });

  it("marks someone on the schedule away with a note and the record's version", async () => {
    const onChanged = vi.fn();
    render(
      <PersonStaffActions
        organizationName="Calm Haven"
        employee={staff({ focusAreaIds: [1] })}
        onChanged={onChanged}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Mark away" }));
    fireEvent.change(screen.getByLabelText("Status note"), { target: { value: " Leave " } });
    confirm("Mark Ada Lovelace away at Calm Haven?", "Mark away");

    // Through step-up after the credential check, with the assured token (F-96).
    await waitFor(() =>
      expect(deactivateEmployee).toHaveBeenCalledWith(STAFF, "Leave", ORG, 4, "fresh-token"),
    );
    expect(requireCredentialAssurance).toHaveBeenCalledWith("fresh-token");
    expect(onChanged).toHaveBeenCalled();
  });

  it("disables Mark away, saying why, for someone off the schedule", () => {
    render(
      <PersonStaffActions organizationName="Calm Haven" employee={staff()} onChanged={vi.fn()} />,
    );

    const markAway = screen.getByRole("button", { name: "Mark away" });
    expect(markAway).toHaveAttribute("aria-disabled", "true");
    expect(markAway).toHaveAccessibleDescription(
      "They aren't on the schedule, so they can't be marked away",
    );
    fireEvent.click(markAway);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Offboard" })).toBeInTheDocument();
  });

  it("disables a second Mark away for someone with an away planned", () => {
    render(
      <PersonStaffActions
        organizationName="Calm Haven"
        employee={staff({
          focusAreaIds: [1],
          plannedStatus: "away",
          plannedFrom: "2099-01-05",
          plannedUntil: "2099-01-12",
        })}
        onChanged={vi.fn()}
      />,
    );

    expect(screen.getByRole("button", { name: "Mark away" })).toHaveAccessibleDescription(
      "They're already set to be away on a later date",
    );
    fireEvent.click(screen.getByRole("button", { name: "Offboard" }));
    expect(
      within(
        screen.getByRole("alertdialog", { name: "Offboard Ada Lovelace at Calm Haven?" }),
      ).getByText("The time away planned from Jan 5 is canceled."),
    ).toBeInTheDocument();
  });

  it("says nothing of sign-in when archiving someone with no account", () => {
    render(
      <PersonStaffActions
        organizationName="Calm Haven"
        employee={staff({ userId: null })}
        onChanged={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Offboard" }));
    expect(
      screen.getByRole("alertdialog", { name: "Offboard Ada Lovelace at Calm Haven?" }),
    ).not.toHaveTextContent(/sign in/i);
  });

  it("restores an archived record", async () => {
    render(
      <PersonStaffActions
        organizationName="Calm Haven"
        employee={staff({ status: "removed" })}
        onChanged={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Restore" }));
    confirm("Restore Ada Lovelace at Calm Haven?", "Restore");

    await waitFor(() => expect(activateEmployee).toHaveBeenCalledWith(STAFF, ORG, 4));
  });

  it("marks an away record active", async () => {
    render(
      <PersonStaffActions
        organizationName="Calm Haven"
        employee={staff({ status: "inactive" })}
        onChanged={vi.fn()}
      />,
    );

    expect(screen.queryByRole("button", { name: "Mark away" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Mark active" }));
    confirm("Mark Ada Lovelace active at Calm Haven?", "Mark active");

    await waitFor(() => expect(activateEmployee).toHaveBeenCalledWith(STAFF, ORG, 4));
  });

  it("reloads and says so when the record changed elsewhere", async () => {
    removeEmployee.mockRejectedValueOnce(new EmployeeStatusConflictError());
    const onChanged = vi.fn();
    render(
      <PersonStaffActions organizationName="Calm Haven" employee={staff()} onChanged={onChanged} />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Offboard" }));
    confirm("Offboard Ada Lovelace at Calm Haven?", "Offboard");

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Someone else just changed their details. Refresh and try again.",
      ),
    );
    expect(onChanged).toHaveBeenCalled();
  });

  it("keeps a linked record's sign-in email when saving its details", async () => {
    render(
      <PersonStaffActions organizationName="Calm Haven" employee={staff()} onChanged={vi.fn()} />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Edit staff record" }));
    expect(screen.queryByLabelText("Staff email")).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Staff phone"), { target: { value: "555-0199" } });
    confirm("Edit staff record at Calm Haven", "Save staff record");

    await waitFor(() => expect(updateEmployee).toHaveBeenCalled());
    const [saved, orgId, version] = updateEmployee.mock.calls[0];
    expect(saved).toMatchObject({ phone: "555-0199", email: "ada@example.com" });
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
        organizationName="Calm Haven"
        employee={staff({ userId: null })}
        onChanged={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Edit staff record" }));
    fireEvent.change(screen.getByLabelText("Staff email"), {
      target: { value: "grace@example.com" },
    });
    confirm("Edit staff record at Calm Haven", "Save staff record");

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("That email is already used by another person."),
    );
    expect(updateEmployee.mock.calls[0][0]).toMatchObject({ email: "grace@example.com" });
    expect(
      screen.getByRole("alertdialog", { name: "Edit staff record at Calm Haven" }),
    ).toBeInTheDocument();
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
