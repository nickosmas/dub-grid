import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ManagementStaffPanel } from "@/components/staff/ManagementStaffPanel";
import type { DirectoryPerson } from "@/types";

function makePerson(overrides: Partial<DirectoryPerson> = {}): DirectoryPerson {
  return {
    personId: "user-1",
    source: "user_only",
    employeeId: null,
    employeeNumber: null,
    userId: "user-1",
    firstName: "Jordan",
    lastName: "Lee",
    email: "jordan@example.com",
    phone: "(415) 425-3334",
    employeeStatus: null,
    orgRole: "admin",
    hasAppAccess: true,
    focusAreaIds: [],
    certificationId: null,
    roleIds: [],
    seniority: null,
    lastSignInAt: "2024-01-01T00:00:00.000Z",
    invitationStatus: null,
    scheduledDepartmentIds: [],
    scheduledDeptAdminIds: [],
    managementDepartmentIds: [],
    managementDeptAdminIds: [],
    departmentIds: [],
    deptAdminIds: [],
    isManagementUser: false,
    ...overrides,
  };
}

function renderPanel(
  personOverrides: Partial<DirectoryPerson> = {},
  departments = [
    {
      id: 10,
      orgId: "org-1",
      name: "Leadership",
      abbr: "LEAD",
      sortOrder: 0,
    },
  ],
  contactEmail: string | null = null,
  panelOverrides: Partial<
    Pick<
      React.ComponentProps<typeof ManagementStaffPanel>,
      | "canManageScheduleEmployees"
      | "canManageManagementAccess"
      | "onAddToSchedule"
      | "onRoleChange"
      | "onSave"
      | "onRevokeInvitation"
      | "onResendInvitation"
    >
  > = {},
) {
  const onSave = panelOverrides.onSave ?? vi.fn().mockResolvedValue(true);
  const onClose = vi.fn();

  render(
    <ManagementStaffPanel
      person={makePerson({
        managementDepartmentIds: [10],
        isManagementUser: true,
        ...personOverrides,
      })}
      contactEmail={contactEmail}
      departments={departments}
      departmentLabel="Departments"
      canManageScheduleEmployees
      canManageManagementAccess
      onClose={onClose}
      onSave={onSave}
      {...panelOverrides}
    />,
  );

  return { onSave, onClose };
}

describe("ManagementStaffPanel", () => {
  it("keeps what was typed when the directory refetches, even if the person changed", async () => {
    const user = userEvent.setup();
    const props = {
      contactEmail: null,
      departments: [{ id: 10, orgId: "org-1", name: "Leadership", abbr: "LEAD", sortOrder: 0 }],
      departmentLabel: "Departments",
      canManageScheduleEmployees: true,
      canManageManagementAccess: true,
      onClose: vi.fn(),
      onSave: vi.fn().mockResolvedValue(true),
    };
    const person = () => makePerson({ managementDepartmentIds: [10], isManagementUser: true });
    const view = render(<ManagementStaffPanel person={person()} {...props} />);

    const firstNameInput = screen.getByDisplayValue("Jordan");
    await user.clear(firstNameInput);
    await user.type(firstNameInput, "Jordyn");

    // A refetch hands over a new object, then a teammate's change to the phone.
    view.rerender(<ManagementStaffPanel person={person()} {...props} />);
    view.rerender(
      <ManagementStaffPanel person={{ ...person(), phone: "(415) 425-0000" }} {...props} />,
    );

    expect(screen.getByDisplayValue("Jordyn")).toBeInTheDocument();
  });

  it("closes after a successful save", async () => {
    const user = userEvent.setup();
    const { onSave, onClose } = renderPanel();

    const saveButton = await screen.findByRole("button", { name: /^save$/i });
    expect(saveButton).toBeDisabled();

    const firstNameInput = screen.getByDisplayValue("Jordan");
    await user.clear(firstNameInput);
    await user.type(firstNameInput, "Jordyn");
    expect(screen.getByRole("button", { name: /^save$/i })).toBeEnabled();

    await user.click(screen.getByRole("button", { name: /^save$/i }));

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith({
        firstName: "Jordyn",
        lastName: "Lee",
        email: "jordan@example.com",
        phone: "(415) 425-3334",
        managementDepartmentIds: [10],
      });
      expect(saveButton).toBeDisabled();
      expect(onClose).toHaveBeenCalledOnce();
    });
  });

  it("stays open with the draft intact when saving fails", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn().mockResolvedValue(false);
    const { onClose } = renderPanel({}, undefined, null, { onSave });

    const firstNameInput = screen.getByDisplayValue("Jordan");
    await user.clear(firstNameInput);
    await user.type(firstNameInput, "Jordyn");
    await user.click(screen.getByRole("button", { name: /^save$/i }));

    await waitFor(() => expect(onSave).toHaveBeenCalledOnce());
    expect(onClose).not.toHaveBeenCalled();
    expect(firstNameInput).toHaveValue("Jordyn");
    expect(screen.getByRole("button", { name: /^save$/i })).toBeEnabled();
  });

  it("requires a first name before enabling save", async () => {
    const user = userEvent.setup();
    renderPanel();

    await screen.findByRole("button", { name: /^save$/i });
    const firstNameInput = screen.getByDisplayValue("Jordan");

    await user.clear(firstNameInput);
    await user.tab();

    expect(screen.getByText("First name is required")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^save$/i })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });

  it("requires a last name before enabling save", async () => {
    const user = userEvent.setup();
    renderPanel();

    await screen.findByRole("button", { name: /^save$/i });
    const lastNameInput = screen.getByDisplayValue("Lee");

    await user.clear(lastNameInput);
    await user.tab();

    expect(screen.getByText("Last name is required")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^save$/i })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });

  it("trims first and last names before saving", async () => {
    const user = userEvent.setup();
    const { onSave } = renderPanel();

    const firstNameInput = screen.getByDisplayValue("Jordan");
    const lastNameInput = screen.getByDisplayValue("Lee");
    await screen.findByRole("button", { name: /^save$/i });

    await user.clear(firstNameInput);
    await user.type(firstNameInput, "  Jordyn  ");
    await user.clear(lastNameInput);
    await user.type(lastNameInput, "  Lane  ");
    await user.click(screen.getByRole("button", { name: /^save$/i }));

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith({
        firstName: "Jordyn",
        lastName: "Lane",
        email: "jordan@example.com",
        phone: "(415) 425-3334",
        managementDepartmentIds: [10],
      });
    });
  });

  it("blocks management-only people from clearing their last management department", async () => {
    const user = userEvent.setup();
    renderPanel(
      {
        managementDepartmentIds: [10],
        isManagementUser: true,
      },
      [
        {
          id: 10,
          orgId: "org-1",
          name: "Leadership",
          abbr: "LEAD",
          sortOrder: 0,
        },
      ],
    );

    await user.click(screen.getByRole("button", { name: "Leadership" }));

    expect(screen.getByText(/must stay on at least one administrative team/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^save$/i })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });

  it("prompts before closing the panel with unsaved changes", async () => {
    const user = userEvent.setup();
    const { onClose } = renderPanel();

    const firstNameInput = screen.getByDisplayValue("Jordan");
    await user.clear(firstNameInput);
    await user.type(firstNameInput, "Jordyn");

    // The footer dismiss button now reads "Discard" while dirty (it resets
    // the draft in place and never auto-closes). The icon close button in
    // the header is the only remaining "Close" affordance, and still goes
    // through the confirm-before-closing flow.
    await user.click(screen.getByRole("button", { name: /^close$/i }));

    expect(screen.getByRole("alertdialog", { name: /discard your changes/i })).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();

    await user.click(
      within(screen.getByRole("alertdialog", { name: /discard your changes/i })).getByRole(
        "button",
        {
          name: /^discard$/i,
        },
      ),
    );

    await waitFor(() => {
      expect(onClose).toHaveBeenCalledOnce();
    });
  });

  it("offers Add to schedule beside the person's facts, above the one row of editor buttons", () => {
    renderPanel({}, undefined, null, { onAddToSchedule: vi.fn() });

    const footers = document.querySelectorAll<HTMLElement>(
      '[data-slot="staff-panel-editor-actions"]',
    );
    const add = screen.getByRole("button", { name: /add to schedule/i });

    expect(footers).toHaveLength(1);
    expect(footers[0]).not.toContainElement(add);
    expect(document.querySelector('[data-slot="management-schedule"]')).toContainElement(add);
  });

  it("names the access role beside its dropdown, and leaves the header to who they are", () => {
    renderPanel({}, undefined, null, { onRoleChange: vi.fn().mockResolvedValue(undefined) });

    const row = document.querySelector<HTMLElement>('[data-slot="management-access-role"]');
    expect(row).toHaveTextContent("Access role");
    expect(row).toContainElement(screen.getByText("Admin"));
    expect(document.querySelector(".staff-detail-header")).not.toHaveTextContent("Admin");
  });

  it("links every field to its label", () => {
    renderPanel();

    expect(screen.getByLabelText(/^First name/)).toHaveValue("Jordan");
    expect(screen.getByLabelText(/^Last name/)).toHaveValue("Lee");
    expect(screen.getByLabelText("Phone")).toHaveValue("(415) 425-3334");
    expect(screen.getByLabelText("Email")).toHaveValue("jordan@example.com");
  });

  it("says where a pending invitation stands, with no buttons for a viewer who can't manage access", () => {
    renderPanel(
      {
        personId: "inv:invite-1",
        source: "pending_invite",
        userId: null,
        hasAppAccess: false,
        lastSignInAt: null,
        invitationStatus: "expired",
      },
      undefined,
      null,
      {
        canManageManagementAccess: false,
        onRevokeInvitation: vi.fn(),
        onResendInvitation: vi.fn(),
      },
    );

    const card = screen.getByRole("region", { name: "Invitation" });
    expect(card).toHaveTextContent("Invite expired");
    expect(within(card).queryByRole("button")).toBeNull();
  });

  describe("revoking a pending invitation", () => {
    const pending = {
      personId: "inv:invite-1",
      source: "pending_invite" as const,
      userId: null,
      hasAppAccess: false,
      lastSignInAt: null,
      invitationStatus: "pending" as const,
    };

    it("asks once in a dialog and only revokes once that is confirmed", async () => {
      const user = userEvent.setup();
      const onRevokeInvitation = vi.fn().mockResolvedValue(true);
      const { onClose } = renderPanel(pending, undefined, null, { onRevokeInvitation });

      await user.click(screen.getByRole("button", { name: "Revoke invitation" }));

      const dialog = await screen.findByRole("alertdialog", {
        name: /^Revoke the invitation for /,
      });
      expect(onRevokeInvitation).not.toHaveBeenCalled();
      expect(screen.queryByText(/Revoke this invitation\?/)).not.toBeInTheDocument();

      await user.click(within(dialog).getByRole("button", { name: "Revoke" }));

      expect(onRevokeInvitation).toHaveBeenCalledWith("invite-1");
      await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    });

    it("does nothing and stays open when the revoke is cancelled", async () => {
      const user = userEvent.setup();
      const onRevokeInvitation = vi.fn().mockResolvedValue(true);
      const { onClose } = renderPanel(pending, undefined, null, { onRevokeInvitation });

      await user.click(screen.getByRole("button", { name: "Revoke invitation" }));
      const dialog = await screen.findByRole("alertdialog", {
        name: /^Revoke the invitation for /,
      });
      await user.click(within(dialog).getByRole("button", { name: "Cancel" }));

      expect(onRevokeInvitation).not.toHaveBeenCalled();
      expect(onClose).not.toHaveBeenCalled();
      expect(screen.getByRole("button", { name: "Revoke invitation" })).toBeEnabled();
    });

    it("asks before reissuing, and resends only once confirmed", async () => {
      const user = userEvent.setup();
      const onResendInvitation = vi.fn().mockResolvedValue(undefined);
      renderPanel(pending, undefined, null, { onResendInvitation });

      await user.click(screen.getByRole("button", { name: "Resend invitation" }));
      const dialog = await screen.findByRole("alertdialog", { name: /^Resend the invitation to / });
      expect(onResendInvitation).not.toHaveBeenCalled();

      await user.click(within(dialog).getByRole("button", { name: "Resend" }));
      expect(onResendInvitation).toHaveBeenCalledWith("invite-1");
    });
  });
});
