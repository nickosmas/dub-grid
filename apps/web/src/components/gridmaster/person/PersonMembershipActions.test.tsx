import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import type { GridmasterPersonOrganization } from "@/features/gridmaster/person-record";
import { PersonMembershipActions } from "./PersonMembershipActions";

const stepUpRun = vi.fn();
const requireCredentialAssurance = vi.fn();
const updateOrganizationMembershipGuarded = vi.fn();
const removeOrganizationMembershipGuarded = vi.fn();
const updateAppOnlyUser = vi.fn();
const onChanged = vi.fn();

let stepUpDialog: React.ReactNode = null;

vi.mock("@/hooks/useStepUpAction", () => ({
  useStepUpAction: () => ({ run: stepUpRun, dialog: stepUpDialog }),
}));
vi.mock("@/features/account/client", () => ({
  requireCredentialAssurance: (...args: unknown[]) => requireCredentialAssurance(...args),
}));
vi.mock("@/features/organization/client", () => ({
  updateAppOnlyUser: (...args: unknown[]) => updateAppOnlyUser(...args),
  OrganizationAccessConflictError: class extends Error {},
  removeOrganizationMembershipGuarded: (...args: unknown[]) =>
    removeOrganizationMembershipGuarded(...args),
  updateOrganizationMembershipGuarded: (...args: unknown[]) =>
    updateOrganizationMembershipGuarded(...args),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const ORG_ID = "22222222-2222-4222-8222-222222222222";

function renderActions(userId: string, orgRole: "user" | "admin", updatedAt: string) {
  const organization = {
    org: { id: ORG_ID, name: "Calm Haven" },
    names: {
      administrativeTeams: [
        { id: 1, name: "Administration" },
        { id: 2, name: "Tech" },
      ],
    },
    membership: {
      orgRole,
      adminPermissions: null,
      updatedAt,
      archivedAt: null,
      departmentIds: [1, 99],
    },
  } as unknown as GridmasterPersonOrganization;
  render(
    <PersonMembershipActions
      organization={organization}
      userId={userId}
      name="Mo Member"
      onChanged={onChanged}
    />,
  );
}

describe("Membership permissions (41d4, F-61)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stepUpRun.mockImplementation(async (action: (token: string) => Promise<unknown>) => {
      await action("fresh-token");
      return true;
    });
    requireCredentialAssurance.mockResolvedValue({ success: true });
    updateOrganizationMembershipGuarded.mockResolvedValue({});
  });

  async function saveAPermission() {
    renderActions("user-1", "admin", "2026-09-26T00:00:00.000Z");
    fireEvent.click(screen.getByRole("button", { name: "Edit permissions" }));
    fireEvent.click(await screen.findByRole("switch", { name: "Coverage view" }));
    fireEvent.click(screen.getByRole("button", { name: /^save$/i }));
    const confirm = screen.queryByRole("button", { name: /^save$/i });
    if (confirm) fireEvent.click(confirm);
  }

  it("saves a permission change with the assured token", async () => {
    await saveAPermission();

    await waitFor(() =>
      expect(updateOrganizationMembershipGuarded).toHaveBeenCalledWith(
        expect.objectContaining({ orgId: ORG_ID, userId: "user-1" }),
        "fresh-token",
      ),
    );
    expect(requireCredentialAssurance).toHaveBeenCalledWith("fresh-token");
    expect(toast.success).toHaveBeenCalledWith("Permissions updated");
  });

  it("saves nothing when step-up is cancelled", async () => {
    stepUpRun.mockResolvedValue(false);

    await saveAPermission();

    await waitFor(() => expect(stepUpRun).toHaveBeenCalled());
    expect(updateOrganizationMembershipGuarded).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
  });
});

describe("Membership role change (41d3, F-16)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stepUpDialog = null;
    stepUpRun.mockImplementation(async (action: (token: string) => Promise<unknown>) => {
      await action("fresh-token");
      return true;
    });
    requireCredentialAssurance.mockResolvedValue({ success: true });
    updateOrganizationMembershipGuarded.mockResolvedValue({});
  });

  function chooseAdminForMember() {
    renderActions("user-2", "user", "2026-09-26T00:00:00.000Z");
    fireEvent.click(screen.getByRole("button", { name: "Change access role" }));
  }

  it("changes the role with the assured token", async () => {
    chooseAdminForMember();
    fireEvent.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", {
        name: "Change access role",
      }),
    );

    await waitFor(() =>
      expect(updateOrganizationMembershipGuarded).toHaveBeenCalledWith(
        {
          orgId: ORG_ID,
          userId: "user-2",
          expectedUpdatedAt: "2026-09-26T00:00:00.000Z",
          orgRole: "admin",
          adminPermissions: null,
        },
        "fresh-token",
      ),
    );
    expect(requireCredentialAssurance).toHaveBeenCalledWith("fresh-token");
    expect(requireCredentialAssurance.mock.invocationCallOrder[0]).toBeLessThan(
      updateOrganizationMembershipGuarded.mock.invocationCallOrder[0],
    );
    expect(toast.success).toHaveBeenCalledWith("Access role updated");
  });

  it("changes nothing when step-up is cancelled, and clears the loading state", async () => {
    stepUpRun.mockResolvedValue(false);

    chooseAdminForMember();
    fireEvent.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", {
        name: "Change access role",
      }),
    );

    await waitFor(() => expect(stepUpRun).toHaveBeenCalled());
    await waitFor(() =>
      expect(
        within(screen.getByRole("alertdialog")).getByRole("button", {
          name: "Change access role",
        }),
      ).toBeEnabled(),
    );
    expect(updateOrganizationMembershipGuarded).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("hides the role confirmation while the step-up dialog shows", () => {
    stepUpDialog = <div role="dialog" aria-label="Confirm it's you" />;

    chooseAdminForMember();

    expect(screen.getByRole("dialog", { name: "Confirm it's you" })).toBeInTheDocument();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });
});

describe("Membership removal (F-96)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stepUpDialog = null;
    stepUpRun.mockImplementation(async (action: (token: string) => Promise<unknown>) => {
      await action("fresh-token");
      return true;
    });
    requireCredentialAssurance.mockResolvedValue({ success: true });
    removeOrganizationMembershipGuarded.mockResolvedValue(undefined);
  });

  function openRemoveConfirm() {
    renderActions("user-3", "user", "2026-09-27T00:00:00.000Z");
    fireEvent.click(screen.getByRole("button", { name: "Remove from organization" }));
  }

  it("removes with the assured token after the credential check", async () => {
    openRemoveConfirm();
    fireEvent.click(await screen.findByRole("button", { name: "Remove" }));

    await waitFor(() =>
      expect(removeOrganizationMembershipGuarded).toHaveBeenCalledWith(
        { orgId: ORG_ID, userId: "user-3", expectedUpdatedAt: "2026-09-27T00:00:00.000Z" },
        "fresh-token",
      ),
    );
    expect(requireCredentialAssurance).toHaveBeenCalledWith("fresh-token");
    expect(toast.success).toHaveBeenCalledWith("Removed from Calm Haven");
  });

  it("removes nothing when step-up is cancelled", async () => {
    stepUpRun.mockResolvedValue(false);
    openRemoveConfirm();
    fireEvent.click(await screen.findByRole("button", { name: "Remove" }));

    await waitFor(() => expect(stepUpRun).toHaveBeenCalled());
    expect(removeOrganizationMembershipGuarded).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
  });
});

describe("Administrative teams", () => {
  it("saves the chosen teams with fresh proof, leaving out one that was removed", async () => {
    vi.clearAllMocks();
    stepUpRun.mockImplementation(async (action: (token: string) => Promise<unknown>) => {
      await action("fresh-token");
      return true;
    });
    renderActions("user-1", "user", "2026-09-26T00:00:00.000Z");
    fireEvent.click(screen.getByRole("button", { name: "Change teams" }));
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox", { name: "Tech" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(updateAppOnlyUser).toHaveBeenCalledWith(
        "user-1",
        ORG_ID,
        { departmentIds: [1, 2] },
        "fresh-token",
      ),
    );
    expect(requireCredentialAssurance).toHaveBeenCalledWith("fresh-token");
    expect(onChanged).toHaveBeenCalled();
  });
});
