import type { PlatformTeamRole } from "@dubgrid/authz";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { replaceOrganizationInvitationAccessGuarded } from "@/features/organization/client";
import { TestPortal } from "../portal/portal-test-utils";
import { InvitationActions, type OpenInvitation } from "./PersonInvitationActions";

vi.mock("@/features/organization/client", () => ({
  InvitationAccessConflictError: class extends Error {},
  replaceOrganizationInvitationAccessGuarded: vi.fn(),
  resendOrganizationInvitationGuarded: vi.fn(),
  revokeOrganizationInvitationGuarded: vi.fn(),
}));
vi.mock("@/hooks/useStepUpAction", () => ({
  useStepUpAction: () => ({
    run: async (action: (token: string) => Promise<void>) => {
      await action("fresh-token");
      return true;
    },
    dialog: null,
  }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const INVITATION: OpenInvitation = {
  id: "inv-1",
  orgId: "org-1",
  email: "ada@example.com",
  role: "user",
  expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
  version: "2026-12-28T18:00:00Z",
};

function renderActions(role: PlatformTeamRole, invitation = INVITATION) {
  const onChanged = vi.fn();
  render(
    <TestPortal role={role} start={{ page: "organization", orgId: "org-1" }}>
      {() => <InvitationActions invitation={invitation} onChanged={onChanged} />}
    </TestPortal>,
  );
  return { user: userEvent.setup(), onChanged };
}

describe("changing the role on an open invitation", () => {
  beforeEach(() => vi.clearAllMocks());

  it("sends the new role with fresh proof", async () => {
    const { user, onChanged } = renderActions("operations");
    await user.click(screen.getByRole("button", { name: "Change role" }));
    const buttons = screen.getAllByRole("button", { name: "Change role" });
    expect(buttons.at(-1)).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Access role" }));
    await user.click(await screen.findByRole("option", { name: "Admin" }));
    await user.click(screen.getAllByRole("button", { name: "Change role" }).at(-1)!);

    await waitFor(() =>
      expect(replaceOrganizationInvitationAccessGuarded).toHaveBeenCalledWith(
        {
          orgId: "org-1",
          invitationId: "inv-1",
          expectedUpdatedAt: "2026-12-28T18:00:00Z",
          roleToAssign: "admin",
        },
        "fresh-token",
      ),
    );
    expect(onChanged).toHaveBeenCalled();
  });

  it("isn't offered to Support, nor on an expired invitation", () => {
    renderActions("support");
    renderActions("operations", { ...INVITATION, expiresAt: "2026-01-01T00:00:00Z" });
    expect(screen.getAllByRole("button", { name: "Resend" })).toHaveLength(2);
    expect(screen.queryByRole("button", { name: "Change role" })).not.toBeInTheDocument();
  });
});
