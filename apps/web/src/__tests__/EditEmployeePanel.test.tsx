import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, it, expect, vi } from "vitest";
import * as fc from "fast-check";
import EditEmployeePanel, { type EditEmployeePanelProps } from "@/components/EditEmployeePanel";
import {
  checkEmployeeEmailConflict,
  checkEmployeePhoneConflict,
  fetchEmployeeHasStarted,
} from "@/features/employees/client";
import { Employee, FocusArea, Invitation, NamedItem } from "@/types";

vi.mock("@/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks")>()),
  useIsInSandbox: () => false,
}));

vi.mock("@/features/employees/client", () => ({
  checkEmployeeEmailConflict: vi.fn(),
  checkEmployeePhoneConflict: vi.fn(),
  fetchEmployeeHasStarted: vi.fn(async () => true),
}));

const requireCredentialAssurance = vi.fn(async (_accessToken: string) => ({
  success: true as const,
}));
const updateBrowserUserEmail = vi.fn(async (_email: string) => undefined);
vi.mock("@/features/account/client", () => ({
  requireCredentialAssurance: (accessToken: string) => requireCredentialAssurance(accessToken),
  updateBrowserUserEmail: (email: string) => updateBrowserUserEmail(email),
}));

const toastMock = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast: toastMock }));

const stepUpRun = vi.fn(async (action: (token: string) => Promise<unknown>) => {
  await action("access-token");
  return true;
});
vi.mock("@/hooks/useStepUpAction", () => ({
  useStepUpAction: () => ({ run: stepUpRun, dialog: null }),
}));

const checkEmployeeEmailConflictMock = vi.mocked(checkEmployeeEmailConflict);
const checkEmployeePhoneConflictMock = vi.mocked(checkEmployeePhoneConflict);
const DESIGNATIONS: NamedItem[] = [
  { id: 1, orgId: "org-1", name: "JLCSN", abbr: "JLCSN", sortOrder: 0 },
  { id: 2, orgId: "org-1", name: "CSN III", abbr: "CSN III", sortOrder: 1 },
  { id: 3, orgId: "org-1", name: "CSN II", abbr: "CSN II", sortOrder: 2 },
  { id: 4, orgId: "org-1", name: "STAFF", abbr: "STAFF", sortOrder: 3 },
  { id: 5, orgId: "org-1", name: "-", abbr: "-", sortOrder: 4 },
];
const ROLES: NamedItem[] = [
  { id: 1, orgId: "org-1", name: "DCSN", abbr: "DCSN", sortOrder: 0 },
  { id: 2, orgId: "org-1", name: "DVCSN", abbr: "DVCSN", sortOrder: 1 },
  { id: 3, orgId: "org-1", name: "Supv", abbr: "Supv", sortOrder: 2 },
  { id: 4, orgId: "org-1", name: "Mentor", abbr: "Mentor", sortOrder: 3 },
  { id: 5, orgId: "org-1", name: "CN", abbr: "CN", sortOrder: 4 },
  { id: 6, orgId: "org-1", name: "SC. Mgr.", abbr: "SC. Mgr.", sortOrder: 5 },
  {
    id: 7,
    orgId: "org-1",
    name: "Activity Coordinator",
    abbr: "Activity Coordinator",
    sortOrder: 6,
  },
  {
    id: 8,
    orgId: "org-1",
    name: "SC/Asst/Act/Cor",
    abbr: "SC/Asst/Act/Cor",
    sortOrder: 7,
  },
];

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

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

const employee: Employee = {
  id: "emp-42",
  employeeNumber: 1042,
  firstName: "Alice",
  lastName: "Smith",
  employmentType: "full_time",
  status: "active",
  statusChangedAt: null,
  statusNote: "",
  certificationId: 4,
  roleIds: [],
  seniority: 3,
  focusAreaIds: [1],
  phone: "(415) 425-3334",
  email: "alice@example.com",
  contactNotes: "",
  userId: null,
  departmentIds: [],
  deptAdminIds: [],
  version: 0,
  createdAt: null,
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const pendingInvitation: Invitation = {
  id: "inv-1",
  orgId: "org-1",
  invitedBy: null,
  email: "alice@example.com",
  roleToAssign: "user",
  expiresAt: "2099-01-01T00:00:00.000Z",
  acceptedAt: null,
  revokedAt: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  employeeId: "emp-42",
  firstName: "Alice",
  lastName: "Smith",
  phone: null,
  departmentIds: [10],
  deptAdminIds: [],
};

function renderPanel(
  overrides: Partial<{
    onSave: (e: Employee) => boolean | void | Promise<boolean | void>;
    onSaveCompleted: () => void;
    onCancel: () => void;
    isManagementUser: boolean;
    pendingInvitation: Invitation;
    inviteOnSave: EditEmployeePanelProps["inviteOnSave"];
    orgId: string;
    onEmailConflictChange: (hasConflict: boolean) => void;
    onSaveBlockedChange: (isBlocked: boolean) => void;
    employee: Employee;
    roles: NamedItem[];
    certifications: NamedItem[];
    persistent: boolean;
    sectioned: boolean;
    isOwnRecord: boolean;
    onLockedEmailPress: () => void;
  }> = {},
) {
  const onSave = overrides.onSave ?? vi.fn();
  const onCancel = overrides.onCancel ?? vi.fn();

  render(
    <EditEmployeePanel
      employee={overrides.employee ?? employee}
      orgId={overrides.orgId}
      focusAreas={focusAreas}
      certifications={overrides.certifications ?? [...DESIGNATIONS]}
      roles={overrides.roles ?? [...ROLES]}
      isManagementUser={overrides.isManagementUser}
      isOwnRecord={overrides.isOwnRecord}
      onLockedEmailPress={overrides.onLockedEmailPress}
      onSave={onSave}
      onSaveCompleted={overrides.onSaveCompleted}
      onCancel={onCancel}
      pendingInvitation={overrides.pendingInvitation}
      inviteOnSave={overrides.inviteOnSave}
      onEmailConflictChange={overrides.onEmailConflictChange}
      onSaveBlockedChange={overrides.onSaveBlockedChange}
      persistent={overrides.persistent}
      sectioned={overrides.sectioned}
    />,
  );

  return { onSave, onCancel };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("EditEmployeePanel", () => {
  describe("Sectioned", () => {
    const follows = (a: string, b: string) =>
      Boolean(
        screen.getByText(a).compareDocumentPosition(screen.getByText(b)) &
        Node.DOCUMENT_POSITION_FOLLOWING,
      );

    it("puts personal details first and the work facts under Work", () => {
      renderPanel({ sectioned: true });

      expect(screen.queryByText("Details")).not.toBeInTheDocument();
      expect(follows("Personal details", "Email")).toBe(true);
      expect(follows("Email", "Work")).toBe(true);
      expect(follows("Work", "Roles")).toBe(true);
      expect(follows("Roles", "Employment")).toBe(true);
      expect(follows("Work", "Internal notes")).toBe(true);
    });

    const sectionedProps = (onSave: EditEmployeePanelProps["onSave"]) => ({
      focusAreas,
      certifications: [...DESIGNATIONS],
      roles: [...ROLES],
      persistent: true,
      sectioned: true,
      hideActions: true,
      onSave,
      onCancel: vi.fn(),
    });

    it("saves both cards together from one bar", async () => {
      const user = userEvent.setup();
      const onSave = vi.fn();
      const props = sectionedProps(onSave);
      const { rerender } = render(<EditEmployeePanel employee={employee} {...props} />);
      await user.type(screen.getByDisplayValue("Alice"), "a");
      await user.click(screen.getByRole("button", { name: "Mentor" }));

      await user.click(screen.getByRole("button", { name: "Save" }));
      expect(onSave).toHaveBeenCalledOnce();
      expect(onSave.mock.calls[0][0]).toMatchObject({
        firstName: "Alicea",
        roleIds: [4],
        version: employee.version,
      });

      rerender(
        <EditEmployeePanel
          employee={{
            ...employee,
            firstName: "Alicea",
            roleIds: [4],
            version: employee.version + 1,
          }}
          {...props}
        />,
      );
      expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
      expect(screen.getByDisplayValue("Alicea")).toBeInTheDocument();
    });

    it("keeps both cards' drafts when saving fails", async () => {
      const user = userEvent.setup();
      const onSave = vi.fn().mockResolvedValue(false);
      render(<EditEmployeePanel employee={employee} {...sectionedProps(onSave)} />);
      await user.type(screen.getByDisplayValue("Alice"), "a");
      await user.click(screen.getByRole("button", { name: "Mentor" }));
      await user.click(screen.getByRole("button", { name: "Save" }));

      expect(screen.getByDisplayValue("Alicea")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Mentor" })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
    });

    it("discards both cards at once", async () => {
      const user = userEvent.setup();
      render(<EditEmployeePanel employee={employee} {...sectionedProps(vi.fn())} />);
      await user.type(screen.getByDisplayValue("Alice"), "a");
      await user.click(screen.getByRole("button", { name: "Mentor" }));
      await user.click(screen.getByRole("button", { name: "Discard" }));

      expect(screen.getByDisplayValue("Alice")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Mentor" })).toHaveAttribute(
        "aria-pressed",
        "false",
      );
    });

    it("keeps everything in Personal details for someone with no Work section", () => {
      renderPanel({
        sectioned: true,
        isManagementUser: true,
        employee: { ...employee, focusAreaIds: [], roleIds: [], certificationId: null },
      });

      expect(screen.queryByText("Work")).not.toBeInTheDocument();
      expect(follows("Personal details", "Internal notes")).toBe(true);
    });
  });

  // -------------------------------------------------------------------------
  // Pre-population
  // -------------------------------------------------------------------------
  describe("Pre-population", () => {
    it("leaves First day out for someone without one", () => {
      renderPanel({ employee: { ...employee, firstDay: null } });

      expect(screen.queryByText("First day")).not.toBeInTheDocument();
    });

    it("keeps First day to move or clear while it's ahead", () => {
      renderPanel({ employee: { ...employee, firstDay: "2099-11-10" } });

      expect(screen.getByText("First day")).toBeInTheDocument();
    });

    it("offers an empty First day field to someone who hasn't worked a shift yet", async () => {
      vi.mocked(fetchEmployeeHasStarted).mockResolvedValueOnce(false);
      renderPanel({ employee: { ...employee, firstDay: null }, orgId: "org-1" });

      expect(await screen.findByText("First day")).toBeInTheDocument();
      expect(screen.getByText("Set first day")).toBeInTheDocument();
      expect(fetchEmployeeHasStarted).toHaveBeenCalledWith("org-1", employee.id);
    });

    it("offers no first day to someone who has already worked a shift", async () => {
      vi.mocked(fetchEmployeeHasStarted).mockResolvedValueOnce(true);
      renderPanel({ employee: { ...employee, firstDay: null }, orgId: "org-1" });

      await waitFor(() => expect(fetchEmployeeHasStarted).toHaveBeenCalled());
      expect(screen.queryByText("First day")).not.toBeInTheDocument();
    });

    it("leaves a first day that has passed to the record", () => {
      renderPanel({ employee: { ...employee, firstDay: "2019-03-04" } });

      expect(screen.queryByText("First day")).not.toBeInTheDocument();
    });

    it("scopes identity fields to explicit contact autofill tokens", () => {
      renderPanel();

      expect(screen.getByLabelText(/^First name/)).toHaveAttribute(
        "autocomplete",
        "section-staff-editor given-name",
      );
      expect(screen.getByLabelText(/^Last name/)).toHaveAttribute(
        "autocomplete",
        "section-staff-editor family-name",
      );
      expect(screen.getByLabelText("Phone")).toHaveAttribute(
        "autocomplete",
        "section-staff-editor tel",
      );
      expect(screen.getByLabelText("Email")).toHaveAttribute(
        "autocomplete",
        "section-staff-editor email",
      );

      expect(screen.getByLabelText(/^First name/)).toHaveAttribute("name", "staff-first-name");
      expect(screen.getByLabelText(/^Last name/)).toHaveAttribute("name", "staff-last-name");
      expect(screen.getByLabelText("Phone")).toHaveAttribute("name", "staff-phone");
      expect(screen.getByLabelText("Email")).toHaveAttribute("name", "staff-email");
    });

    it("name inputs are pre-populated with employee firstName and lastName", () => {
      renderPanel();
      expect(screen.getByDisplayValue("Alice")).toBeInTheDocument();
      expect(screen.getByDisplayValue("Smith")).toBeInTheDocument();
    });

    it("phone input is pre-populated with employee.phone", () => {
      renderPanel();
      const phoneInput = screen.getByDisplayValue("(415) 425-3334");
      expect(phoneInput).toBeInTheDocument();
    });

    it("email input is pre-populated with employee.email", () => {
      renderPanel();
      const emailInput = screen.getByDisplayValue("alice@example.com");
      expect(emailInput).toBeInTheDocument();
    });

    it("hides incompatible roles but keeps a selected legacy role removable", () => {
      renderPanel({
        employee: { ...employee, certificationId: null, roleIds: [1] },
        certifications: [
          {
            id: 5,
            orgId: "org-1",
            name: "Registered Nurse",
            abbr: "RN",
            sortOrder: 0,
          },
        ],
        roles: [
          {
            id: 1,
            orgId: "org-1",
            name: "Legacy Lead",
            abbr: "LL",
            sortOrder: 0,
            requiredCertificationIds: [5],
          },
          {
            id: 2,
            orgId: "org-1",
            name: "Clinical Lead",
            abbr: "CL",
            sortOrder: 1,
            requiredCertificationIds: [5],
          },
          {
            id: 3,
            orgId: "org-1",
            name: "Coordinator",
            abbr: "CO",
            sortOrder: 2,
            requiredCertificationIds: [],
          },
        ],
      });

      expect(screen.getByRole("button", { name: "Legacy Lead" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Coordinator" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Clinical Lead" })).not.toBeInTheDocument();
    });
  });

  // -------------------------------------------------------------------------
  // isModified / Save button state
  // -------------------------------------------------------------------------
  describe("isModified / Save button state", () => {
    it("Save button is disabled when form is unmodified", () => {
      renderPanel();
      expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    });

    it("hides pristine Close in persistent mode and shows Discard after an edit", async () => {
      const user = userEvent.setup();
      renderPanel({ persistent: true });

      expect(screen.queryByRole("button", { name: "Close" })).not.toBeInTheDocument();
      await user.type(screen.getByDisplayValue("Alice"), "a");
      expect(screen.getByRole("button", { name: "Discard" })).toBeInTheDocument();
    });

    it("keeps a draft through a refetch or a new version of the same record, in persistent mode", async () => {
      const user = userEvent.setup();
      const { rerender } = render(
        <EditEmployeePanel
          employee={employee}
          focusAreas={focusAreas}
          certifications={[...DESIGNATIONS]}
          roles={[]}
          persistent
          onSave={vi.fn()}
          onCancel={vi.fn()}
        />,
      );
      await user.type(screen.getByDisplayValue("Alice"), "a");

      rerender(
        <EditEmployeePanel
          employee={{ ...employee }}
          focusAreas={focusAreas}
          certifications={[...DESIGNATIONS]}
          roles={[]}
          persistent
          onSave={vi.fn()}
          onCancel={vi.fn()}
        />,
      );
      expect(screen.getByDisplayValue("Alicea")).toBeInTheDocument();

      rerender(
        <EditEmployeePanel
          employee={{ ...employee, lastName: "Jones", version: employee.version + 1 }}
          focusAreas={focusAreas}
          certifications={[...DESIGNATIONS]}
          roles={[]}
          persistent
          onSave={vi.fn()}
          onCancel={vi.fn()}
        />,
      );
      // The field being typed keeps its draft; the rest take the new version.
      expect(screen.getByDisplayValue("Alicea")).toBeInTheDocument();
      expect(screen.getByDisplayValue("Jones")).toBeInTheDocument();
    });

    it("Save becomes enabled after changing the first name field", async () => {
      const user = userEvent.setup();
      renderPanel();
      const nameInput = screen.getByDisplayValue("Alice");
      await user.clear(nameInput);
      await user.type(nameInput, "Bob");
      expect(screen.getByRole("button", { name: "Save" })).not.toBeDisabled();
    });

    it("Save becomes enabled after changing the designation", async () => {
      const user = userEvent.setup();
      renderPanel();
      // Certification is a CustomSelect — open dropdown and pick a different option
      await user.click(screen.getByRole("button", { name: /STAFF/ }));
      await user.click(screen.getByRole("option", { name: "CSN II" }));
      expect(screen.getByRole("button", { name: "Save" })).not.toBeDisabled();
    });

    it("saves the selected employment type", async () => {
      const user = userEvent.setup();
      const onSave = vi.fn();
      renderPanel({ onSave });

      await user.click(screen.getByRole("button", { name: /Full-time/ }));
      await user.click(screen.getByRole("option", { name: "Part-time" }));
      await user.click(screen.getByRole("button", { name: "Save" }));

      expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ employmentType: "part_time" }));
    });

    it("Save is disabled when first name is cleared even if other fields are modified", async () => {
      const user = userEvent.setup();
      renderPanel();
      // First modify designation so isModified would be true
      await user.click(screen.getByRole("button", { name: /STAFF/ }));
      await user.click(screen.getByRole("option", { name: "CSN II" }));
      // Then clear the first name
      const nameInput = screen.getByDisplayValue("Alice");
      await user.clear(nameInput);
      expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    });

    it("Save is disabled when last name is cleared even if other fields are modified", async () => {
      const user = userEvent.setup();
      renderPanel();
      const lastNameInput = screen.getByDisplayValue("Smith");
      await user.clear(lastNameInput);
      expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    });

    it("Save is disabled when all focus areas are deselected", async () => {
      const user = userEvent.setup();
      renderPanel();
      // Modify name so isModified is true
      const nameInput = screen.getByDisplayValue("Alice");
      await user.clear(nameInput);
      await user.type(nameInput, "Bob");
      // Deselect the only assigned focus area (North)
      await user.click(screen.getByRole("button", { name: "North" }));
      expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    });

    it("reports blocking validation to a host when required focus areas are cleared", async () => {
      const user = userEvent.setup();
      const onSaveBlockedChange = vi.fn();
      renderPanel({ onSaveBlockedChange });

      expect(onSaveBlockedChange).toHaveBeenLastCalledWith(false);

      await user.click(screen.getByRole("button", { name: "North" }));
      expect(screen.getByText("At least one schedule area is required")).toBeVisible();
      expect(onSaveBlockedChange).toHaveBeenLastCalledWith(true);

      await user.click(screen.getByRole("button", { name: "North" }));
      expect(onSaveBlockedChange).toHaveBeenLastCalledWith(false);
    });
  });

  // -------------------------------------------------------------------------
  // Coming off the schedule (management users)
  // -------------------------------------------------------------------------
  describe("Coming off the schedule (management users)", () => {
    // Deselecting the focus areas is the whole removal path now; there is no
    // separate button, so the tags and the consequence note carry it.
    it("allows a management user to clear all focus areas and save with an empty list", async () => {
      const user = userEvent.setup();
      const onSave = vi.fn();
      renderPanel({ onSave, isManagementUser: true });

      await user.click(screen.getByRole("button", { name: "North" }));

      expect(screen.getByText(/removes them from the schedule/i)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Save" })).not.toBeDisabled();

      await user.click(screen.getByRole("button", { name: "Save" }));

      expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ focusAreaIds: [] }));
    });

    it("withholds the removal note from a non-management user, who can't come off the schedule", async () => {
      const user = userEvent.setup();
      renderPanel();

      await user.click(screen.getByRole("button", { name: "North" }));

      expect(screen.queryByText(/removes them from the schedule/i)).not.toBeInTheDocument();
    });

    it("Save is not disabled when all focus areas are deselected for a management user", async () => {
      const user = userEvent.setup();
      renderPanel({ isManagementUser: true });
      // Modify name so isModified is true
      const nameInput = screen.getByDisplayValue("Alice");
      await user.clear(nameInput);
      await user.type(nameInput, "Bob");
      // Deselect the only assigned focus area (North)
      await user.click(screen.getByRole("button", { name: "North" }));
      expect(screen.getByRole("button", { name: "Save" })).not.toBeDisabled();
    });

    it("hides saved schedule assignments for a management-only person", () => {
      renderPanel({
        isManagementUser: true,
        employee: { ...employee, focusAreaIds: [], certificationId: null, roleIds: [] },
      });

      expect(screen.queryByText("Work")).not.toBeInTheDocument();
      expect(screen.queryByText(/removes them from the schedule/i)).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "North" })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Full-time" })).not.toBeInTheDocument();
    });
  });

  // -------------------------------------------------------------------------
  // Save action
  // -------------------------------------------------------------------------
  describe("Save action", () => {
    it("clicking Save on a valid modified form calls onSave with the updated employee", async () => {
      const user = userEvent.setup();
      const onSave = vi.fn();
      renderPanel({ onSave });

      const firstNameInput = screen.getByDisplayValue("Alice");
      await user.clear(firstNameInput);
      await user.type(firstNameInput, "Bob");

      await user.click(screen.getByRole("button", { name: "Save" }));

      expect(onSave).toHaveBeenCalledOnce();
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({
          id: "emp-42",
          firstName: "Bob",
          lastName: "Smith",
          certificationId: 4,
          focusAreaIds: [1],
          phone: "(415) 425-3334",
          email: "alice@example.com",
        }),
      );
    });

    it("reports completion only when the primary save succeeds", async () => {
      const user = userEvent.setup();
      const onSaveCompleted = vi.fn();
      const onSave = vi.fn().mockResolvedValue(false);
      renderPanel({ onSave, onSaveCompleted });

      const firstNameInput = screen.getByDisplayValue("Alice");
      await user.clear(firstNameInput);
      await user.type(firstNameInput, "Bob");
      await user.click(screen.getByRole("button", { name: "Save" }));

      expect(onSaveCompleted).not.toHaveBeenCalled();

      onSave.mockResolvedValueOnce(true);
      await user.click(screen.getByRole("button", { name: "Save" }));
      expect(onSaveCompleted).toHaveBeenCalledOnce();
    });

    it("shows an inline error when last name is left blank", async () => {
      const user = userEvent.setup();
      renderPanel();

      const lastNameInput = screen.getByDisplayValue("Smith");
      await user.clear(lastNameInput);
      await user.tab();

      expect(screen.getByText("Last name is required")).toBeInTheDocument();
    });

    it("shows an inline error for an invalid phone number and blocks save", async () => {
      const user = userEvent.setup();
      const onSave = vi.fn();
      renderPanel({ onSave });

      const phoneInput = screen.getByDisplayValue("(415) 425-3334");
      await user.clear(phoneInput);
      await user.type(phoneInput, "123");
      await user.tab();

      expect(screen.getByText("Enter a 10-digit US phone number")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
      expect(onSave).not.toHaveBeenCalled();
    });
  });

  // -------------------------------------------------------------------------
  // Real-time duplicate-email check
  // -------------------------------------------------------------------------
  describe("Real-time duplicate-phone check", () => {
    beforeEach(() => {
      checkEmployeePhoneConflictMock.mockReset();
    });

    it("flags a number that belongs to someone else and blocks saving", async () => {
      const user = userEvent.setup();
      checkEmployeePhoneConflictMock.mockResolvedValue({
        conflict: true,
        conflictingEmployeeId: "other-emp",
      });
      renderPanel({ orgId: "org-1" });

      const phoneInput = screen.getByDisplayValue("(415) 425-3334");
      await user.clear(phoneInput);
      await user.type(phoneInput, "5035550142");

      expect(
        await screen.findByText("That phone number belongs to someone else."),
      ).toBeInTheDocument();
      expect(checkEmployeePhoneConflictMock).toHaveBeenCalledWith(
        "5035550142",
        "org-1",
        expect.any(String),
      );
      expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    });

    it("doesn't check a number that's only been reformatted", async () => {
      const user = userEvent.setup();
      renderPanel({ orgId: "org-1" });

      const phoneInput = screen.getByDisplayValue("(415) 425-3334");
      await user.clear(phoneInput);
      await user.type(phoneInput, "4154253334");

      await new Promise((resolve) => setTimeout(resolve, 450));
      expect(checkEmployeePhoneConflictMock).not.toHaveBeenCalled();
    });
  });

  describe("Real-time duplicate-email check", () => {
    beforeEach(() => {
      // mockReset (not mockClear) also drops any queued mockResolvedValueOnce
      // implementation. A prior test's debounced check can still be pending
      // when that test's own assertions finish (its 400ms timer hasn't fired
      // yet) — RTL's cleanup() cancels it via the effect's own cleanup, but a
      // queued *Once* value that call would have consumed is left sitting in
      // the queue and gets consumed by the next test's first call instead.
      checkEmployeeEmailConflictMock.mockReset();
    });

    it("flags an email already used by another employee and blocks saving", async () => {
      const user = userEvent.setup();
      const onSave = vi.fn();
      checkEmployeeEmailConflictMock.mockResolvedValue({
        conflict: true,
        conflictingEmployeeId: "other-emp",
      });
      renderPanel({ onSave, orgId: "org-1" });

      const emailInput = screen.getByDisplayValue("alice@example.com");
      await user.clear(emailInput);
      await user.type(emailInput, "taken@example.com");

      await screen.findByText(/belongs to someone else/i);
      expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();

      await user.click(screen.getByRole("button", { name: "Save" }));
      expect(onSave).not.toHaveBeenCalled();
    });

    it("does not flag or check when the email is unchanged", async () => {
      const user = userEvent.setup();
      checkEmployeeEmailConflictMock.mockResolvedValue({
        conflict: false,
        conflictingEmployeeId: null,
      });
      renderPanel({ orgId: "org-1" });

      // Modify an unrelated field so Save becomes enabled without touching email.
      const firstNameInput = screen.getByDisplayValue("Alice");
      await user.clear(firstNameInput);
      await user.type(firstNameInput, "Bob");

      expect(checkEmployeeEmailConflictMock).not.toHaveBeenCalled();
      expect(screen.getByRole("button", { name: "Save" })).not.toBeDisabled();
    });

    it("does not check when orgId is not provided", async () => {
      const user = userEvent.setup();
      const onSave = vi.fn();
      renderPanel({ onSave });

      const emailInput = screen.getByDisplayValue("alice@example.com");
      await user.clear(emailInput);
      await user.type(emailInput, "new.address@example.com");

      expect(checkEmployeeEmailConflictMock).not.toHaveBeenCalled();
      await user.click(screen.getByRole("button", { name: "Save" }));
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({ email: "new.address@example.com" }),
      );
    });

    it("clears the conflict and allows saving once the email is fixed", async () => {
      const user = userEvent.setup();
      const onSave = vi.fn();
      checkEmployeeEmailConflictMock.mockResolvedValueOnce({
        conflict: true,
        conflictingEmployeeId: "other-emp",
      });
      renderPanel({ onSave, orgId: "org-1" });

      const emailInput = screen.getByDisplayValue("alice@example.com");
      await user.clear(emailInput);
      await user.type(emailInput, "taken@example.com");
      await screen.findByText(/belongs to someone else/i);

      checkEmployeeEmailConflictMock.mockResolvedValueOnce({
        conflict: false,
        conflictingEmployeeId: null,
      });
      await user.clear(emailInput);
      await user.type(emailInput, "free@example.com");

      await waitFor(() =>
        expect(screen.queryByText(/belongs to someone else/i)).not.toBeInTheDocument(),
      );
      expect(screen.getByRole("button", { name: "Save" })).not.toBeDisabled();

      await user.click(screen.getByRole("button", { name: "Save" }));
      expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ email: "free@example.com" }));
    });

    // Regression guard: a host embedding this panel with `hideActions` (the
    // staff slide-over) renders its own Save button and has no visibility
    // into internal field validation beyond `onDirtyChange` — without this
    // callback, that button stayed enabled while a conflict was showing, and
    // clicking it silently no-op'd instead of visibly disabling. Confirmed
    // live in the browser before this callback was added.
    it("notifies the host via onEmailConflictChange as the conflict appears and clears", async () => {
      checkEmployeeEmailConflictMock.mockResolvedValue({
        conflict: true,
        conflictingEmployeeId: "other-emp",
      });
      const onEmailConflictChange = vi.fn();
      renderPanel({ orgId: "org-1", onEmailConflictChange });

      expect(onEmailConflictChange).toHaveBeenCalledWith(false);

      // A single fireEvent.change (rather than user.type's per-keystroke
      // updates) keeps this deterministic regardless of how the 400ms
      // debounce lands relative to typing speed.
      const emailInput = screen.getByDisplayValue("alice@example.com");
      fireEvent.change(emailInput, { target: { value: "taken@example.com" } });
      await screen.findByText(/belongs to someone else/i);

      // The callback fires from an effect after the render that shows the
      // warning, so it is awaited rather than read in the same tick: under a
      // loaded CI runner the effect had not run yet and the check went red.
      await waitFor(() => expect(onEmailConflictChange).toHaveBeenLastCalledWith(true));

      checkEmployeeEmailConflictMock.mockResolvedValue({
        conflict: false,
        conflictingEmployeeId: null,
      });
      fireEvent.change(emailInput, { target: { value: "free@example.com" } });
      await waitFor(() => {
        expect(screen.queryByText(/belongs to someone else/i)).not.toBeInTheDocument();
        expect(onEmailConflictChange).toHaveBeenLastCalledWith(false);
      });
    });
  });

  // -------------------------------------------------------------------------
  // Changing the email with a pending invitation present
  // -------------------------------------------------------------------------
  describe("Changing the email with a pending invitation present", () => {
    async function changeEmail(user: ReturnType<typeof userEvent.setup>) {
      const emailInput = screen.getByDisplayValue("alice@example.com");
      await user.clear(emailInput);
      await user.type(emailInput, "new.address@example.com");
    }

    const withInvite = (onSaveAndInvite = vi.fn().mockResolvedValue(true)) => ({
      onSaveAndInvite,
      inviteOnSave: {
        canInvite: true,
        roleOptions: [
          { value: "user" as const, label: "User" },
          { value: "admin" as const, label: "Admin" },
        ],
        canSetAdminPermissions: false,
        onSaveAndInvite,
      },
    });

    it("offers a new invitation, ticked, and sends it in place of a plain save", async () => {
      const user = userEvent.setup();
      const onSave = vi.fn();
      const { onSaveAndInvite, inviteOnSave } = withInvite();
      renderPanel({ onSave, pendingInvitation, inviteOnSave });

      await changeEmail(user);
      expect(
        screen.getByRole("checkbox", { name: "Send a new invitation to this email" }),
      ).toBeChecked();
      await user.click(screen.getByRole("button", { name: "Save & invite" }));

      expect(onSaveAndInvite).toHaveBeenCalledWith(
        expect.objectContaining({ email: "new.address@example.com" }),
        { kind: "reinvite", replacing: pendingInvitation },
        stepUpRun,
      );
      expect(onSave).not.toHaveBeenCalled();
    });

    it("saves plainly once the new invitation is unticked", async () => {
      const user = userEvent.setup();
      const onSave = vi.fn();
      const { onSaveAndInvite, inviteOnSave } = withInvite();
      renderPanel({ onSave, pendingInvitation, inviteOnSave });

      await changeEmail(user);
      await user.click(
        screen.getByRole("checkbox", { name: "Send a new invitation to this email" }),
      );
      expect(screen.getByText(/^Saving cancels their invitation to /)).toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: "Save" }));

      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({ email: "new.address@example.com" }),
      );
      expect(onSaveAndInvite).not.toHaveBeenCalled();
    });

    it("invites someone not invited yet with the role chosen", async () => {
      const user = userEvent.setup();
      const { onSaveAndInvite, inviteOnSave } = withInvite();
      renderPanel({ inviteOnSave });

      await changeEmail(user);
      expect(screen.getByRole("checkbox", { name: "Invite to the app" })).toBeChecked();
      await user.click(screen.getByRole("button", { name: "Save & invite" }));

      expect(onSaveAndInvite).toHaveBeenCalledWith(
        expect.objectContaining({ email: "new.address@example.com" }),
        { kind: "invite", role: "user" },
        stepUpRun,
      );
    });

    it("reports completion only after the save and invite succeeds", async () => {
      const user = userEvent.setup();
      const onSaveCompleted = vi.fn();
      const { onSaveAndInvite, inviteOnSave } = withInvite(vi.fn().mockResolvedValue(false));
      renderPanel({ pendingInvitation, inviteOnSave, onSaveCompleted });

      await changeEmail(user);
      await user.click(screen.getByRole("button", { name: "Save & invite" }));
      expect(onSaveCompleted).not.toHaveBeenCalled();

      onSaveAndInvite.mockResolvedValueOnce(true);
      await user.click(screen.getByRole("button", { name: "Save & invite" }));
      expect(onSaveCompleted).toHaveBeenCalledOnce();
    });

    beforeEach(() => {
      stepUpRun.mockClear();
      requireCredentialAssurance.mockClear();
    });

    it("locks a joined person's email, and pressing it asks why", async () => {
      const user = userEvent.setup();
      const onLockedEmailPress = vi.fn();
      renderPanel({ employee: { ...employee, userId: "user-42" }, onLockedEmailPress });

      expect(screen.queryByRole("textbox", { name: "Email" })).toBeNull();
      await user.click(screen.getByRole("button", { name: /^Email, .*, locked$/ }));
      expect(onLockedEmailPress).toHaveBeenCalledOnce();
    });

    describe("your own record", () => {
      const own = { ...employee, userId: "user-42" };

      beforeEach(() => {
        updateBrowserUserEmail.mockClear();
        toastMock.success.mockClear();
        toastMock.error.mockClear();
      });

      it("lets you edit your own email with no note", () => {
        renderPanel({ employee: own, isOwnRecord: true });

        expect(screen.getByLabelText("Email")).not.toHaveAttribute("readonly");
        expect(screen.queryByRole("button", { name: /locked$/ })).toBeNull();
      });

      it("starts the confirmed email change, and saves nothing else, when only the email changed", async () => {
        const user = userEvent.setup();
        const onSave = vi.fn();
        const onSaveCompleted = vi.fn();
        renderPanel({ employee: own, isOwnRecord: true, onSave, onSaveCompleted });

        await changeEmail(user);
        await user.click(screen.getByRole("button", { name: "Save" }));

        await waitFor(() => expect(onSaveCompleted).toHaveBeenCalledOnce());
        expect(stepUpRun).toHaveBeenCalledOnce();
        expect(requireCredentialAssurance).toHaveBeenCalledWith("access-token");
        expect(updateBrowserUserEmail).toHaveBeenCalledWith("new.address@example.com");
        expect(onSave).not.toHaveBeenCalled();
        expect(toastMock.success).toHaveBeenCalledWith(
          "We emailed a link to your current address and your new one. Your email changes once you confirm both.",
        );
      });

      it("saves your other changes with the current email, then starts the email change", async () => {
        const user = userEvent.setup();
        const onSave = vi.fn().mockResolvedValue(true);
        renderPanel({ employee: own, isOwnRecord: true, onSave });

        await changeEmail(user);
        const phone = screen.getByLabelText("Phone");
        await user.clear(phone);
        await user.type(phone, "(415) 555-0199");
        await user.click(screen.getByRole("button", { name: "Save" }));

        await waitFor(() => expect(updateBrowserUserEmail).toHaveBeenCalledOnce());
        expect(onSave).toHaveBeenCalledWith(
          expect.objectContaining({ email: own.email, phone: "(415) 555-0199" }),
        );
      });

      it("keeps the editor open and says so when the email change can't start", async () => {
        const user = userEvent.setup();
        const onSaveCompleted = vi.fn();
        updateBrowserUserEmail.mockRejectedValueOnce(new Error("Email rate limit exceeded"));
        renderPanel({ employee: own, isOwnRecord: true, onSaveCompleted });

        await changeEmail(user);
        await user.click(screen.getByRole("button", { name: "Save" }));

        await waitFor(() => expect(toastMock.error).toHaveBeenCalledOnce());
        expect(onSaveCompleted).not.toHaveBeenCalled();
      });
    });

    it("does not ask for identity when a person without an account changes email", async () => {
      const user = userEvent.setup();
      const onSave = vi.fn();
      renderPanel({ onSave });

      await changeEmail(user);
      await user.click(screen.getByRole("button", { name: "Save" }));

      expect(onSave).toHaveBeenCalledOnce();
      expect(stepUpRun).not.toHaveBeenCalled();
    });

    it("does not gate the save when there is no pending invitation", async () => {
      const user = userEvent.setup();
      const onSave = vi.fn();
      renderPanel({ onSave });

      await changeEmail(user);
      await user.click(screen.getByRole("button", { name: "Save" }));

      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({ email: "new.address@example.com" }),
      );
      expect(screen.queryByText(/the pending invitation to/i)).not.toBeInTheDocument();
    });

    it("saves plainly when the host offers no invite", async () => {
      const user = userEvent.setup();
      const onSave = vi.fn();
      renderPanel({ onSave, pendingInvitation });

      await changeEmail(user);
      await user.click(screen.getByRole("button", { name: "Save" }));

      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({ email: "new.address@example.com" }),
      );
    });

    it("does not gate the save when the email is unchanged", async () => {
      const user = userEvent.setup();
      const onSave = vi.fn();
      renderPanel({ onSave, pendingInvitation, inviteOnSave: withInvite().inviteOnSave });

      const firstNameInput = screen.getByDisplayValue("Alice");
      await user.clear(firstNameInput);
      await user.type(firstNameInput, "Bob");
      await user.click(screen.getByRole("button", { name: "Save" }));

      expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ firstName: "Bob" }));
    });
  });

  // -------------------------------------------------------------------------
  // Discard
  // -------------------------------------------------------------------------
  describe("Discard", () => {
    it("clicking Close calls onCancel when no changes made", async () => {
      const user = userEvent.setup();
      const onCancel = vi.fn();
      renderPanel({ onCancel });
      await user.click(screen.getByRole("button", { name: "Close" }));
      expect(onCancel).toHaveBeenCalledOnce();
    });

    it("swaps Close for Discard after the form becomes dirty and restores the saved values", async () => {
      const user = userEvent.setup();
      const onCancel = vi.fn();
      renderPanel({ onCancel });

      const firstNameInput = screen.getByDisplayValue("Alice");
      await user.clear(firstNameInput);
      await user.type(firstNameInput, "Bob");

      const cancelButton = screen.getByRole("button", { name: "Discard" });
      const saveButton = screen.getByRole("button", { name: "Save" });

      expect(cancelButton).toBeInTheDocument();
      expect(
        cancelButton.compareDocumentPosition(saveButton) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Close" })).not.toBeInTheDocument();

      await user.click(cancelButton);

      expect(onCancel).not.toHaveBeenCalled();
      expect(screen.getByDisplayValue("Alice")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Close" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Discard" })).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    });
  });

  // -------------------------------------------------------------------------
  // Shared status actions
  // -------------------------------------------------------------------------
  describe("Shared status actions", () => {
    it("does not render a terminate button inside the edit form", () => {
      renderPanel();
      expect(screen.queryByRole("button", { name: "Terminate" })).not.toBeInTheDocument();
    });
  });

  // -------------------------------------------------------------------------
  // Property-based tests
  // -------------------------------------------------------------------------
  describe("Property-based tests", () => {
    // Feature: ui-ux-test-suite, Property 7: isModified correctness
    it("isModified is false when unmodified and true after mutating a field", () => {
      const validNameArb = fc
        .array(
          fc.constantFrom(..."abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ".split("")),
          { minLength: 1, maxLength: 20 },
        )
        .map((chars) => chars.join(""));

      // Arbitrary Employee generator
      const arbEmployee = fc.record({
        id: fc.uuid(),
        firstName: validNameArb,
        lastName: validNameArb,
        employmentType: fc.constant("full_time" as const),
        status: fc.constant("active" as const),
        statusChangedAt: fc.constant(null as string | null),
        statusNote: fc.constant(""),
        certificationId: fc.oneof(
          fc.constant(null as number | null),
          fc.constantFrom(...DESIGNATIONS.map((d) => d.id)),
        ),
        roleIds: fc.array(fc.constantFrom(...ROLES.map((r) => r.id))),
        seniority: fc.integer({ min: 1, max: 999 }),
        focusAreaIds: fc
          .array(fc.integer({ min: 1, max: 5 }), { minLength: 1, maxLength: 5 })
          .map((ids) => [...new Set(ids)]),
        phone: fc.constant(""),
        email: fc.constant(""),
        contactNotes: fc.constant(""),
        userId: fc.constant(null as string | null),
        departmentIds: fc.constant([] as number[]),
        deptAdminIds: fc.constant([] as number[]),
        version: fc.constant(0),
      });

      fc.assert(
        fc.property(arbEmployee, (emp) => {
          // Build FocusArea objects from the employee's focusAreaIds list
          const empFocusAreas: FocusArea[] = emp.focusAreaIds.map((id, i) => ({
            id,
            orgId: "org-1",
            name: `Area ${id}`,
            sortOrder: i + 1,
            departmentId: null,
          }));

          const { unmount, container } = render(
            <EditEmployeePanel
              employee={emp}
              focusAreas={empFocusAreas}
              certifications={[...DESIGNATIONS]}
              roles={[...ROLES]}
              onSave={vi.fn()}
              onCancel={vi.fn()}
            />,
          );

          try {
            // Assert Save is disabled when unmodified
            const saveBtn = screen.getByRole("button", {
              name: "Save",
            });
            expect(saveBtn).toBeDisabled();

            // Mutate the name field by appending "X" (ensures it differs from original)
            // Use container.querySelector to find the name input (first text input in the form)
            // Use fireEvent.change for speed across 100 iterations
            const nameInput = container.querySelector<HTMLInputElement>(
              'input:not([type="number"])',
            )!;
            fireEvent.change(nameInput, {
              target: { value: emp.firstName + "X" },
            });

            // Assert Save is enabled after mutation
            expect(screen.getByRole("button", { name: "Save" })).not.toBeDisabled();
          } finally {
            unmount();
          }
        }),
        { numRuns: 25 },
      );
    }, 30000);
  });
});
