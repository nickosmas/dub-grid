import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import type { PlatformTeamMember } from "@/features/gridmaster/team";
import { TestPortal } from "./portal-test-utils";
import PortalTeam from "./PortalTeam";

const client = vi.hoisted(() => ({
  fetchPlatformTeam: vi.fn(),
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
const SUPPORT = "44444444-4444-4444-8444-444444444444";

function member(
  id: string,
  role: PlatformTeamMember["role"],
  firstName: string,
): PlatformTeamMember {
  return {
    id,
    role,
    firstName,
    lastName: "Example",
    email: `${firstName.toLowerCase()}@example.com`,
    lastSignInAt: null,
    deactivatedAt: null,
  } as PlatformTeamMember;
}

function renderTeam(memberId?: string) {
  const go = vi.fn();
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <TestPortal start={{ page: "team", memberId }} userId={YOU} go={go}>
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
        member(YOU, "owner", "Ada"),
        member(OTHER_OWNER, "owner", "Grace"),
        member(SUPPORT, "support", "Sam"),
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
    for (const name of ["Deactivate", "Remove from team", "End all sessions", "Change role"]) {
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
    await waitFor(() =>
      expect(client.changePlatformTeam).toHaveBeenCalledWith(
        {
          action: "add",
          email: "bea@example.com",
          role: "support",
          firstName: "Bea",
          lastName: "Lin",
        },
        "fresh-token",
      ),
    );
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
