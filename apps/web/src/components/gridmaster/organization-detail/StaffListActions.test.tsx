import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { PlatformTeamRole } from "@dubgrid/authz";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { insertEmployees } from "@/features/employees/client";
import type { Organization } from "@/types";
import { TestPortal } from "../portal/portal-test-utils";
import { StaffListActions } from "./StaffListActions";

const inviteAddedPeople = vi.fn();
const PERSON = { firstName: "Ada", lastName: "Reyes", email: "ada@example.com" };
const INVITE = { email: "ada@example.com", role: "user" };

vi.mock("@/components/AddEmployeeModal", () => ({
  default: ({ onAdd }: { onAdd: (people: unknown[], invites: unknown[]) => void }) => (
    <button onClick={() => onAdd([PERSON], [INVITE])}>Submit the form</button>
  ),
}));
vi.mock("@/features/employees/client", () => ({ insertEmployees: vi.fn() }));
vi.mock("@/features/employees/client/use-invite-new-staff", () => ({
  useInviteNewStaff: () => ({ inviteAddedPeople, dialog: null }),
}));
vi.mock("@/features/settings/client", () => ({
  fetchFocusAreas: vi.fn().mockResolvedValue([]),
  fetchCertifications: vi.fn().mockResolvedValue([]),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

const ORGANIZATION = { id: "org-1", name: "Calm Haven", archivedAt: null } as Organization;

function renderActions(role: PlatformTeamRole, organization = ORGANIZATION) {
  const onAdded = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TestPortal role={role} start={{ page: "organization", orgId: "org-1" }}>
        {() => <StaffListActions organization={organization} onAdded={onAdded} />}
      </TestPortal>
    </QueryClientProvider>,
  );
  return { user: userEvent.setup(), onAdded };
}

async function submit(user: ReturnType<typeof userEvent.setup>) {
  await waitFor(() => expect(screen.getByRole("button", { name: "Add staff" })).toBeEnabled());
  await user.click(screen.getByRole("button", { name: "Add staff" }));
  await user.click(screen.getByRole("button", { name: "Submit the form" }));
}

describe("adding staff to an organization from Gridmaster", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    inviteAddedPeople.mockResolvedValue({ status: "done", sent: 1, failed: [] });
  });

  it("adds them to this organization, then invites them", async () => {
    const added = [{ id: "e1", email: "ada@example.com" }];
    vi.mocked(insertEmployees).mockResolvedValue({ employees: added, failed: [] } as never);
    const { user, onAdded } = renderActions("owner");
    await submit(user);

    await waitFor(() => expect(inviteAddedPeople).toHaveBeenCalledWith(added, [INVITE]));
    expect(insertEmployees).toHaveBeenCalledWith([PERSON], "org-1");
    expect(toast.success).toHaveBeenCalledWith("1 person added to Calm Haven");
    expect(onAdded).toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Submit the form" })).not.toBeInTheDocument();
  });

  it("keeps the form open when nobody was added", async () => {
    vi.mocked(insertEmployees).mockResolvedValue({
      employees: [],
      failed: [{ index: 0, error: "Someone already uses that email." }],
    } as never);
    const { user } = renderActions("owner");
    await submit(user);

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Someone already uses that email."),
    );
    expect(inviteAddedPeople).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Submit the form" })).toBeInTheDocument();
  });

  it("offers Support neither, and an archived organization no new staff", () => {
    renderActions("support");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    renderActions("owner", { ...ORGANIZATION, archivedAt: "2026-12-01T00:00:00Z" });
    expect(screen.queryByRole("button", { name: "Add staff" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Download staff list" })).toBeInTheDocument();
  });
});
