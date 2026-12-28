import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { TestPortal } from "@/components/gridmaster/portal/portal-test-utils";
import { UsersTab } from "@/components/gridmaster/organization-detail/UsersTab";

const stepUpRun = vi.fn();
const requireCredentialAssurance = vi.fn();
const assignGridmasterOrgRoleByEmail = vi.fn();
const createOrganizationInvitation = vi.fn();

let stepUpDialog: React.ReactNode = null;

vi.mock("@/hooks/useStepUpAction", () => ({
  useStepUpAction: () => ({ run: stepUpRun, dialog: stepUpDialog }),
}));
vi.mock("@/features/account/client", () => ({
  requireCredentialAssurance: (...args: unknown[]) => requireCredentialAssurance(...args),
}));
vi.mock("@/features/gridmaster/client", () => ({
  assignGridmasterOrgRoleByEmail: (...args: unknown[]) => assignGridmasterOrgRoleByEmail(...args),
}));
vi.mock("@/features/organization/client", () => ({
  createOrganizationInvitation: (...args: unknown[]) => createOrganizationInvitation(...args),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const ORG_ID = "22222222-2222-4222-8222-222222222222";

async function addAsSuperAdmin(email: string) {
  renderUsers([]);
  fireEvent.click(screen.getByRole("button", { name: "Add someone" }));
  fireEvent.change(screen.getByLabelText("Email"), {
    target: { value: email },
  });
  fireEvent.click(screen.getByRole("button", { name: "Access role" }));
  fireEvent.click(await screen.findByRole("option", { name: "Super Admin" }));
  fireEvent.click(await screen.findByRole("button", { name: "Add" }));
}

function renderUsers(users: React.ComponentProps<typeof UsersTab>["users"]) {
  render(
    <TestPortal start={{ page: "organization", orgId: ORG_ID }}>
      {() => <UsersTab users={users} orgId={ORG_ID} onUsersChanged={vi.fn()} />}
    </TestPortal>,
  );
}

describe("Gridmaster Users tab: adding a person (41d4)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stepUpRun.mockImplementation(async (action: (token: string) => Promise<unknown>) => {
      await action("fresh-token");
      return true;
    });
    requireCredentialAssurance.mockResolvedValue({ success: true });
    assignGridmasterOrgRoleByEmail.mockResolvedValue(undefined);
    createOrganizationInvitation.mockResolvedValue({ invitationId: "inv-1", expiresAt: "x" });
  });

  it("assigns an existing account as Super Admin with the assured token", async () => {
    await addAsSuperAdmin("owner@example.com");

    await waitFor(() =>
      expect(assignGridmasterOrgRoleByEmail).toHaveBeenCalledWith(
        ORG_ID,
        "owner@example.com",
        "super_admin",
        "fresh-token",
      ),
    );
    expect(requireCredentialAssurance).toHaveBeenCalledWith("fresh-token");
    expect(createOrganizationInvitation).not.toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalledWith("Added as Super Admin");
  });

  it("invites an address with no account, still inside the step-up", async () => {
    assignGridmasterOrgRoleByEmail.mockRejectedValue(
      Object.assign(new Error("No account uses that email."), {
        status: 404,
        code: "ACCOUNT_NOT_FOUND",
      }),
    );

    await addAsSuperAdmin("new-owner@example.com");

    await waitFor(() =>
      expect(createOrganizationInvitation).toHaveBeenCalledWith(
        { orgId: ORG_ID, email: "new-owner@example.com", role: "super_admin" },
        "fresh-token",
      ),
    );
    expect(toast.success).toHaveBeenCalledWith("Invitation sent to new-owner@example.com");
  });

  it("sends nothing when step-up is cancelled", async () => {
    stepUpRun.mockResolvedValue(false);

    await addAsSuperAdmin("owner@example.com");

    await waitFor(() => expect(stepUpRun).toHaveBeenCalled());
    expect(assignGridmasterOrgRoleByEmail).not.toHaveBeenCalled();
    expect(createOrganizationInvitation).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("reports any other failure and invites nobody", async () => {
    assignGridmasterOrgRoleByEmail.mockRejectedValue(
      Object.assign(new Error("Unauthorized"), { status: 403 }),
    );

    await addAsSuperAdmin("owner@example.com");

    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(createOrganizationInvitation).not.toHaveBeenCalled();
  });
});

describe("Gridmaster Users tab: adding a person after a step-up retry (F-69)", () => {
  const stepUpRequired = () =>
    Object.assign(new Error("x"), { status: 403, code: "STEP_UP_REQUIRED", method: "password" });
  const accountNotFound = () =>
    Object.assign(new Error("No account uses that email."), {
      status: 404,
      code: "ACCOUNT_NOT_FOUND",
    });

  beforeEach(() => {
    vi.clearAllMocks();
    stepUpRun.mockImplementation(async (action: (token: string) => Promise<unknown>) => {
      try {
        await action("stale-token");
      } catch (err) {
        if ((err as { code?: unknown }).code !== "STEP_UP_REQUIRED") throw err;
        await action("fresh-token");
      }
      return true;
    });
    requireCredentialAssurance.mockResolvedValue({ success: true });
    assignGridmasterOrgRoleByEmail.mockResolvedValue(undefined);
    createOrganizationInvitation.mockResolvedValue({ invitationId: "inv-1", expiresAt: "x" });
  });

  it("invites once, with the fresh token, when the first attempt needed step-up", async () => {
    requireCredentialAssurance.mockRejectedValueOnce(stepUpRequired());
    assignGridmasterOrgRoleByEmail.mockRejectedValue(accountNotFound());

    await addAsSuperAdmin("new-owner@example.com");

    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("Invitation sent to new-owner@example.com"),
    );
    expect(requireCredentialAssurance).toHaveBeenCalledTimes(2);
    expect(createOrganizationInvitation).toHaveBeenCalledTimes(1);
    expect(createOrganizationInvitation).toHaveBeenCalledWith(
      { orgId: ORG_ID, email: "new-owner@example.com", role: "super_admin" },
      "fresh-token",
    );
  });

  it("reports an added user when the retry assigns after the first attempt fell back to inviting", async () => {
    assignGridmasterOrgRoleByEmail.mockRejectedValueOnce(accountNotFound());
    createOrganizationInvitation.mockRejectedValueOnce(stepUpRequired());

    await addAsSuperAdmin("owner@example.com");

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Added as Super Admin"));
    expect(assignGridmasterOrgRoleByEmail).toHaveBeenLastCalledWith(
      ORG_ID,
      "owner@example.com",
      "super_admin",
      "fresh-token",
    );
    expect(createOrganizationInvitation).toHaveBeenCalledTimes(1);
    expect(toast.success).toHaveBeenCalledTimes(1);
  });
});

describe("Gridmaster Users tab: who can do what", () => {
  const person = {
    id: "user-1",
    email: "ada@example.com",
    firstName: "Ada",
    lastName: "Admin",
    orgRole: "admin",
    adminPermissions: null,
  } as unknown as React.ComponentProps<typeof UsersTab>["users"][number];

  it("opens someone on their own page", () => {
    const go = vi.fn();
    render(
      <TestPortal role="support" start={{ page: "organization", orgId: ORG_ID }} go={go}>
        {() => <UsersTab users={[person]} orgId={ORG_ID} onUsersChanged={vi.fn()} />}
      </TestPortal>,
    );
    fireEvent.click(screen.getByRole("button", { name: /Ada Admin/ }));
    expect(go).toHaveBeenCalledWith({
      page: "person",
      target: { kind: "user", userId: "user-1" },
      orgId: "22222222-2222-4222-8222-222222222222",
    });
    expect(screen.queryByRole("button", { name: "Add someone" })).not.toBeInTheDocument();
  });
});
