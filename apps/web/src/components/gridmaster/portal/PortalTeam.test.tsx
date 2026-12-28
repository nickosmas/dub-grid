import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import type { PlatformTeamMember } from "@/features/gridmaster/team";
import type { PlatformAccess } from "@dubgrid/authz";
import { TestPortal } from "./portal-test-utils";
import PortalTeam from "./PortalTeam";

const client = vi.hoisted(() => ({
  fetchPlatformTeam: vi.fn(),
  fetchPlatformSuccession: vi.fn(async () => ({ succession: null })),
  changePlatformSuccession: vi.fn(),
  resetGridmasterPersonTwoFactor: vi.fn(),
  fetchPlatformOrganizations: vi.fn(),
  changePlatformTeam: vi.fn(),
  promoteGridmasterAccount: vi.fn(),
  demoteGridmasterAccount: vi.fn(),
  updateGridmasterAccountActivation: vi.fn(),
  forceLogoutGridmasterUser: vi.fn(),
  sendGridmasterPasswordReset: vi.fn(),
}));
const stepUpRun = vi.fn();
const requireCredentialAssurance = vi.fn();

vi.mock("@/features/gridmaster/client", () => client);
vi.mock("@/hooks/useStepUpAction", () => ({
  useStepUpAction: () => ({ run: stepUpRun, dialog: null }),
}));
vi.mock("@/features/account/client", () => ({
  requireCredentialAssurance: (...args: unknown[]) => requireCredentialAssurance(...args),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const YOU = "11111111-1111-4111-8111-111111111111";
const OTHER_OWNER = "33333333-3333-4333-8333-333333333333";
const OTHER_ADMIN = "55555555-5555-4555-8555-555555555555";
const SUPPORT = "44444444-4444-4444-8444-444444444444";

function member(id: string, access: PlatformAccess, firstName: string): PlatformTeamMember {
  return {
    id,
    access,
    firstName,
    lastName: "Example",
    email: `${firstName.toLowerCase()}@example.com`,
    lastSignInAt: "2026-12-01T10:00:00Z",
    deactivatedAt: null,
    invitedUntil: null,
  } as PlatformTeamMember;
}

function renderTeam(memberId?: string, role: "owner" | "administrator" = "owner") {
  const go = vi.fn();
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <TestPortal role={role} start={{ page: "team", memberId }} userId={YOU} go={go}>
        {() => <PortalTeam memberId={memberId} />}
      </TestPortal>
    </QueryClientProvider>,
  );
  return { go };
}

async function confirm(button: string, dialog: RegExp, answer: string) {
  fireEvent.click(await screen.findByRole("button", { name: button }));
  fireEvent.click(
    within(screen.getByRole("alertdialog", { name: dialog })).getByRole("button", { name: answer }),
  );
}

describe("the team page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    client.fetchPlatformTeam.mockResolvedValue({
      members: [
        member(YOU, ["owner"], "Ada"),
        member(OTHER_OWNER, ["owner"], "Grace"),
        member(OTHER_ADMIN, ["administrator"], "Kim"),
        member(SUPPORT, ["support"], "Sam"),
      ],
    });
    client.fetchPlatformOrganizations.mockResolvedValue({ organizations: [] });
    for (const action of [
      client.changePlatformTeam,
      client.promoteGridmasterAccount,
      client.demoteGridmasterAccount,
      client.updateGridmasterAccountActivation,
      client.forceLogoutGridmasterUser,
      client.sendGridmasterPasswordReset,
    ]) {
      action.mockResolvedValue({ success: true });
    }
    stepUpRun.mockImplementation(async (action: (token: string) => Promise<unknown>) => {
      await action("fresh-token");
      return true;
    });
    requireCredentialAssurance.mockResolvedValue({ success: true });
  });

  it("lists each person with their role and opens one", async () => {
    const { go } = renderTeam();
    fireEvent.click(await screen.findByRole("button", { name: /Sam Example/ }));
    expect(go).toHaveBeenCalledWith({ page: "team", memberId: SUPPORT });
  });

  it("offers nothing on your own account that would lock you out", async () => {
    renderTeam(YOU);
    expect(await screen.findByRole("heading", { name: "You" })).toBeInTheDocument();
    for (const name of ["Deactivate", "Remove from team", "End all sessions", "Change access"]) {
      expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
    }
  });

  it.each([
    [
      "End all sessions",
      /^End every session/,
      "End all sessions",
      client.forceLogoutGridmasterUser,
      [SUPPORT, "fresh-token"],
    ],
    [
      "Send password reset",
      /^Send a password reset/,
      "Send reset email",
      client.sendGridmasterPasswordReset,
      ["sam@example.com", "fresh-token"],
    ],
    [
      "Deactivate",
      /^Deactivate/,
      "Deactivate",
      client.changePlatformTeam,
      [{ action: "setActive", userId: SUPPORT, active: false }, "fresh-token"],
    ],
  ])("%s needs fresh proof first", async (button, dialog, answer, action, args) => {
    renderTeam(SUPPORT);
    await confirm(button, dialog, answer);
    await waitFor(() => expect(action).toHaveBeenCalledWith(...args));
    expect(requireCredentialAssurance.mock.invocationCallOrder[0]).toBeLessThan(
      action.mock.invocationCallOrder[0]!,
    );
  });

  it("deactivates another owner through the owner's own route", async () => {
    renderTeam(OTHER_OWNER);
    await confirm("Deactivate", /^Deactivate/, "Deactivate");
    await waitFor(() =>
      expect(client.updateGridmasterAccountActivation).toHaveBeenCalledWith(
        { userId: OTHER_OWNER, deactivate: true },
        "fresh-token",
      ),
    );
  });

  it("adds someone with a name, an email and a role", async () => {
    renderTeam();
    fireEvent.click(await screen.findByRole("button", { name: "Add someone" }));
    const dialog = within(screen.getByRole("alertdialog", { name: "Add someone to the team" }));
    fireEvent.click(dialog.getByRole("button", { name: "Add to team" }));
    expect(toast.error).toHaveBeenCalledWith("Fill in every field.");
    fireEvent.change(dialog.getByLabelText("First name"), { target: { value: "Bea" } });
    fireEvent.change(dialog.getByLabelText("Last name"), { target: { value: "Lin" } });
    fireEvent.change(dialog.getByLabelText("Email"), { target: { value: " bea@example.com " } });
    fireEvent.click(await dialog.findByRole("button", { name: "Add to team" }));
    expect(toast.error).toHaveBeenCalledWith("Choose at least one role.");
    fireEvent.click(dialog.getByRole("checkbox", { name: /^Billing/ }));
    fireEvent.click(dialog.getByRole("checkbox", { name: /^Support/ }));
    fireEvent.click(await dialog.findByRole("button", { name: "Add to team" }));
    await waitFor(() =>
      expect(client.changePlatformTeam).toHaveBeenCalledWith(
        {
          action: "add",
          email: "bea@example.com",
          access: ["support", "billing"],
          firstName: "Bea",
          lastName: "Lin",
        },
        "fresh-token",
      ),
    );
  });

  it("offers an Administrator only the working roles to give out", async () => {
    renderTeam(undefined, "administrator");
    fireEvent.click(await screen.findByRole("button", { name: "Add someone" }));
    const dialog = within(screen.getByRole("alertdialog", { name: "Add someone to the team" }));
    expect(dialog.getAllByRole("checkbox")).toHaveLength(5);
    expect(dialog.queryByLabelText("Access")).not.toBeInTheDocument();
  });

  it("lets an Administrator only deactivate another one, and says who can undo it", async () => {
    renderTeam(OTHER_ADMIN, "administrator");
    fireEvent.click(await screen.findByRole("button", { name: "Deactivate" }));
    expect(screen.getByRole("alertdialog")).toHaveTextContent(
      "They cannot sign in until an Owner reactivates them.",
    );
    for (const name of ["Remove from team", "End all sessions", "Change access"]) {
      expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
    }
  });

  it("offers an Administrator nothing on an Owner's account", async () => {
    renderTeam(OTHER_OWNER, "administrator");
    expect(await screen.findByRole("heading", { name: "Grace Example" })).toBeInTheDocument();
    for (const name of [
      "Deactivate",
      "Remove from team",
      "End all sessions",
      "Send password reset",
    ]) {
      expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
    }
  });

  it("sends a new invitation to someone who hasn't joined", async () => {
    client.fetchPlatformTeam.mockResolvedValue({
      members: [
        member(YOU, ["owner"], "Ada"),
        {
          ...member(SUPPORT, ["support"], "Sam"),
          lastSignInAt: null,
          invitedUntil: "2020-01-01T00:00:00Z",
        },
      ],
    });
    client.changePlatformTeam.mockResolvedValue({ success: true, emailSent: false });
    renderTeam(SUPPORT);
    expect(await screen.findByText(/Their invitation ran out/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Send password reset" })).not.toBeInTheDocument();
    await confirm("Send new invitation", /^Send a new invitation/, "Send invitation");
    await waitFor(() =>
      expect(client.changePlatformTeam).toHaveBeenCalledWith(
        { action: "invite", userId: SUPPORT },
        "fresh-token",
      ),
    );
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("The email didn't send. Try again."),
    );
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("changes nothing when the proof is cancelled", async () => {
    stepUpRun.mockResolvedValue(false);
    renderTeam(SUPPORT);
    await confirm("Send password reset", /^Send a password reset/, "Send reset email");
    await waitFor(() => expect(stepUpRun).toHaveBeenCalledOnce());
    expect(client.sendGridmasterPasswordReset).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
  });
});
