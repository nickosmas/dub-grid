import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { StaffDetailPanel } from "@/components/staff/StaffDetailPanel";
import type { Employee, Invitation } from "@/types";

vi.mock("next-themes", () => ({
  useTheme: () => ({ resolvedTheme: "dark" }),
}));

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

vi.mock("@/components/AuthProvider", () => ({
  useAuth: () => ({ user: { id: "viewer-1" }, signOut: vi.fn(), isLoading: false }),
}));

vi.mock("@/hooks", () => ({
  useIsInSandbox: () => false,
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

const editorHarness = vi.hoisted(() => ({ saveResult: true, focusEmail: vi.fn() }));

vi.mock("@/components/EditEmployeePanel", async () => {
  const React = await import("react");
  return {
    default: React.forwardRef(
      (
        props: {
          onDirtyChange?: (dirty: boolean) => void;
          onSaveCompleted?: () => void;
          onLockedEmailPress?: () => void;
        },
        ref: React.ForwardedRef<{
          save: () => Promise<boolean>;
          requestDismiss: () => void;
          focusEmail: () => void;
        }>,
      ) => {
        React.useImperativeHandle(ref, () => ({
          save: async () => {
            if (editorHarness.saveResult) props.onSaveCompleted?.();
            return editorHarness.saveResult;
          },
          requestDismiss: () => undefined,
          focusEmail: editorHarness.focusEmail,
        }));
        return (
          <div data-testid="edit-employee-panel">
            <button onClick={() => props.onDirtyChange?.(true)}>Modify employee</button>
            {props.onLockedEmailPress ? (
              <button onClick={props.onLockedEmailPress}>Locked email</button>
            ) : null}
          </div>
        );
      },
    ),
  };
});

vi.mock("@/components/staff-detail/EmployeeStatusActions", () => ({
  EmployeeStatusActions: () => <div data-testid="employee-status-actions" />,
  StatusCardActions: () => <div data-testid="employee-status-actions" />,
}));

const employee: Employee = {
  id: "emp-1",
  firstName: "Pat",
  lastName: "Doe",
  employmentType: "full_time",
  status: "active",
  statusChangedAt: null,
  statusNote: "",
  certificationId: null,
  roleIds: [],
  seniority: 1,
  focusAreaIds: [1],
  phone: "",
  email: "pat@example.com",
  contactNotes: "",
  userId: "user-1",
  departmentIds: [],
  deptAdminIds: [],
  version: 1,
};

function renderPanel(props: Partial<React.ComponentProps<typeof StaffDetailPanel>> = {}) {
  return render(
    <StaffDetailPanel
      employee={employee}
      focusAreas={[]}
      certifications={[]}
      roles={[]}
      roleLabel="Roles"
      focusAreaLabel="Focus Areas"
      certificationLabel="Certifications"
      canManageEmployees
      orgId="org-1"
      pendingInviteByEmployeeId={new Map<string, Invitation>()}
      onSave={vi.fn()}
      onRemove={vi.fn()}
      onDeactivate={vi.fn()}
      onActivate={vi.fn()}
      onClose={vi.fn()}
      {...props}
    />,
  );
}

function getSlot(slot: string) {
  return document.querySelector<HTMLElement>(`[data-slot="${slot}"]`);
}

function getPanelStructureContract() {
  const editorFooter = getSlot("staff-panel-editor-actions");
  const teams = getSlot("staff-administrative-teams");

  expect(editorFooter).not.toBeNull();
  expect(teams).not.toBeNull();

  return {
    editorFooterClass: editorFooter?.className,
    paneClass: editorFooter?.parentElement?.className,
    teamsText: teams?.textContent,
    editorLabels: Array.from(editorFooter?.querySelectorAll("button") ?? []).map(
      (button) => button.textContent,
    ),
  };
}

describe("StaffDetailPanel access controls", () => {
  it("closes after the embedded editor reports a successful save", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    editorHarness.saveResult = true;
    renderPanel({ onClose });

    await user.click(screen.getByRole("button", { name: "Modify employee" }));
    await user.click(screen.getByRole("button", { name: /^save$/i }));

    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  });

  it("stays open when the embedded editor reports a failed save", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    editorHarness.saveResult = false;
    renderPanel({ onClose });

    await user.click(screen.getByRole("button", { name: "Modify employee" }));
    await user.click(screen.getByRole("button", { name: /^save$/i }));

    expect(onClose).not.toHaveBeenCalled();
    editorHarness.saveResult = true;
  });

  it("renders an editable role dropdown when the viewer can change access", () => {
    renderPanel({ orgRole: "user", onRoleChange: vi.fn() });

    // CustomSelect renders its trigger as a collapsed listbox button.
    const trigger = screen.getByRole("button", { expanded: false });
    expect(trigger.getAttribute("aria-disabled")).not.toBe("true");
    expect(screen.getByText("User")).toBeTruthy();
  });

  it("disables the dropdown rather than hiding it for the viewer's own record", () => {
    renderPanel({
      employee: { ...employee, userId: "viewer-1" },
      orgRole: "admin",
      onRoleChange: vi.fn(),
    });

    // The dropdown still renders so the row reads consistently, but self can't
    // change their own role.
    const trigger = screen.getByText("Admin").closest("button");
    expect(trigger?.getAttribute("aria-disabled")).toBe("true");
  });

  it("falls back to a read-only badge when the viewer cannot change access", () => {
    renderPanel({ orgRole: "admin" });

    expect(screen.getByText("Admin")).toBeTruthy();
    expect(screen.queryByRole("button", { expanded: false })).toBeNull();
  });

  it("says where an invitation stands for someone with no login, under the status card", () => {
    renderPanel({
      orgRole: null,
      employee: { ...employee, userId: null },
      accountState: { kind: "not-invited" },
      onInvite: vi.fn(),
    });

    expect(screen.queryByText(/No app access/)).toBeNull();
    const card = screen.getByRole("region", { name: "Invitation" });
    expect(card).toHaveTextContent("Not invited yet");
    expect(card).toHaveTextContent("Invite them to see their schedule and requests in the app.");
    expect(within(card).getByRole("button", { name: "Invite" })).toBeTruthy();
  });

  it("offers Resend and Revoke on a pending invitation, and no card once offboarded", () => {
    const pending = {
      kind: "pending" as const,
      invitationId: "inv-1",
      email: "pat@example.com",
      sentAt: "2026-10-30T12:00:00.000Z",
      expiresAt: "2026-11-06T12:00:00.000Z",
    };
    renderPanel({
      employee: { ...employee, userId: null },
      accountState: pending,
      onResend: vi.fn(),
      onRevoke: vi.fn(),
    });

    const card = screen.getByRole("region", { name: "Invitation" });
    expect(card).toHaveTextContent("Invited Oct 30, hasn't joined");
    expect(card).toHaveTextContent("The invite expires Nov 6.");
    expect(within(card).getByRole("button", { name: "Resend" })).toBeTruthy();
    expect(within(card).getByRole("button", { name: "Revoke" })).toBeTruthy();

    cleanup();
    renderPanel({
      employee: { ...employee, userId: null, status: "removed" },
      accountState: pending,
      onResend: vi.fn(),
      onRevoke: vi.fn(),
    });
    expect(screen.queryByRole("region", { name: "Invitation" })).toBeNull();
  });

  it("gives access role and administrative teams a named row each, under the status card", () => {
    renderPanel({
      orgRole: "user",
      onRoleChange: vi.fn(),
      canManageManagementAccess: true,
      onManageManagementAccess: vi.fn(),
    });

    const role = getSlot("staff-access-role");
    expect(role).toHaveTextContent("Access role");
    expect(role).toContainElement(screen.getByText("User"));
    expect(role).not.toContainElement(screen.getByTestId("employee-status-actions"));

    const teams = getSlot("staff-administrative-teams");
    expect(teams).toHaveTextContent("Administrative Teams");
    expect(teams).toHaveTextContent("None");
    expect(teams).toContainElement(
      screen.getByRole("button", { name: "Add to an administrative team" }),
    );
  });

  it("names the teams someone is on and opens them to edit", async () => {
    const user = userEvent.setup();
    const onManageManagementAccess = vi.fn();
    const team = (id: number, name: string) => ({
      id,
      orgId: "org-1",
      name,
      abbr: "",
      sortOrder: 0,
    });
    renderPanel({
      hasManagementAccess: true,
      canManageManagementAccess: true,
      onManageManagementAccess,
      departments: [team(7, "Nursing leads"), team(8, "Front office")],
      administrativeTeamIds: [7],
    });

    const teams = getSlot("staff-administrative-teams");
    expect(teams).toHaveTextContent("Nursing leads");
    expect(teams).not.toHaveTextContent("Front office");
    await user.click(screen.getByRole("button", { name: "Edit administrative teams" }));
    expect(onManageManagementAccess).toHaveBeenCalledWith(employee);
  });

  it("puts Change staff status in the status card under the name", () => {
    renderPanel({ orgRole: "user" });

    const card = screen.getByRole("region", { name: "Staff status" });
    expect(card).toHaveTextContent("Active");
    expect(card).toHaveTextContent("Can sign in and be scheduled.");
    expect(card).toContainElement(screen.getByTestId("employee-status-actions"));
    expect(getSlot("staff-administrative-teams")).toBeNull();
  });

  it("shows the status card without its button to someone who can't change it", () => {
    renderPanel({
      canManageEmployees: false,
      employee: { ...employee, status: "active", suspendedAt: "2026-10-26T12:00:00Z" },
    });

    const card = screen.getByRole("region", { name: "Staff status" });
    expect(card).toHaveTextContent("Suspended since Oct 26");
    expect(screen.queryByTestId("employee-status-actions")).toBeNull();
    expect(
      screen.getByRole("img", { name: "Suspended. They can't sign in to see their shifts." }),
    ).toBeTruthy();
  });

  it("adds a dashed planned card with its own Edit plan when an away is planned", () => {
    renderPanel({
      employee: {
        ...employee,
        plannedStatus: "away",
        plannedFrom: "2026-11-10",
        plannedUntil: "2027-01-04",
      },
    });

    const planned = screen.getByRole("region", { name: "Planned" });
    expect(planned).toHaveTextContent("Away from Tue, Nov 10");
    expect(planned).toHaveTextContent("Back Mon, Jan 4.");
    expect(planned).toContainElement(screen.getAllByTestId("employee-status-actions")[1]);
    expect(screen.getByRole("img", { name: "Away from Nov 10, back Jan 4" })).toBeTruthy();
  });

  it("puts Invite on the invite card, not in the footer", () => {
    renderPanel({
      employee: { ...employee, userId: null, email: "pat@example.com" },
      accountState: { kind: "not-invited" },
      canManageEmployees: true,
      orgId: "org-1",
      canManageManagementAccess: true,
      onManageManagementAccess: vi.fn(),
      onInvite: vi.fn(),
    });

    const inviteButton = screen.getByRole("button", { name: "Invite" });
    expect(screen.getByRole("region", { name: "Invitation" })).toContainElement(inviteButton);
    expect(getSlot("staff-panel-editor-actions")).not.toContainElement(inviteButton);
    expect(screen.queryByRole("button", { name: /Send invitation/ })).toBeNull();
  });

  it("keeps one footer, outside the scrolling form, with only the editor's buttons", () => {
    renderPanel({
      orgRole: "admin",
      onPermissionsChange: vi.fn(),
      canManageManagementAccess: true,
      onManageManagementAccess: vi.fn(),
    });

    const footer = getSlot("staff-panel-editor-actions");
    const scrollRegion = screen.getByTestId("edit-employee-panel").parentElement;

    expect(scrollRegion).not.toContainElement(footer);
    expect(
      Array.from(footer?.querySelectorAll("button") ?? []).map((button) => button.textContent),
    ).toEqual(["Close", "Save"]);
  });

  it("keeps the footer structure identical for equivalent records in distinct organizations", () => {
    renderPanel({
      orgId: "calm-haven",
      focusAreaLabel: "Wings",
      certificationLabel: "Credentials",
      canManageManagementAccess: true,
      onManageManagementAccess: vi.fn(),
    });
    const calmHavenContract = getPanelStructureContract();

    cleanup();

    renderPanel({
      orgId: "arden-wood",
      focusAreaLabel: "Focus areas",
      certificationLabel: "Certifications",
      canManageManagementAccess: true,
      onManageManagementAccess: vi.fn(),
    });

    expect(getPanelStructureContract()).toEqual(calmHavenContract);
  });

  // Permissions were only reachable from inside the management-access popup,
  // which now edits departments and nothing else. The launcher lives on the
  // panel instead, and this is the panel's only route to it.
  it("offers a self-descriptive admin-access action for an editable admin", () => {
    renderPanel({ orgRole: "admin", onPermissionsChange: vi.fn() });

    const row = getSlot("staff-permissions");
    expect(row).toHaveTextContent(/\d+ of \d+/);
    expect(row).toContainElement(screen.getByRole("button", { name: "Edit permissions" }));
  });

  it("withholds the admin-access action when the role carries no permission set", () => {
    renderPanel({ orgRole: "user", onPermissionsChange: vi.fn() });

    expect(screen.queryByRole("button", { name: "Edit permissions" })).not.toBeInTheDocument();
  });
});

describe("StaffDetailPanel locked email", () => {
  it("passes a press on the locked email to the list", async () => {
    const user = userEvent.setup();
    const onLockedEmailPress = vi.fn();
    renderPanel({ onLockedEmailPress });

    await user.click(screen.getByRole("button", { name: "Locked email" }));
    expect(onLockedEmailPress).toHaveBeenCalledOnce();
    cleanup();
  });
});

describe("StaffDetailPanel invitation card", () => {
  it("takes someone with no email on file to the email field", async () => {
    const user = userEvent.setup();
    editorHarness.focusEmail.mockClear();
    renderPanel({
      orgRole: null,
      employee: { ...employee, userId: null, email: "" },
      accountState: { kind: "no-email" },
    });

    const card = screen.getByRole("region", { name: "Invitation" });
    await user.click(within(card).getByRole("button", { name: "Edit details" }));
    expect(editorHarness.focusEmail).toHaveBeenCalledOnce();
    cleanup();
  });
});
