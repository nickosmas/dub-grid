import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Employee } from "@/types";
import { MoveBackAction } from "./MoveBackAction";

const { fetchMoveBackEmail, moveEmployeeBackToOldEmail } = vi.hoisted(() => ({
  fetchMoveBackEmail: vi.fn(),
  moveEmployeeBackToOldEmail: vi.fn(),
}));

vi.mock("@/features/employees/client", () => ({ fetchMoveBackEmail, moveEmployeeBackToOldEmail }));
vi.mock("@/features/account/client", () => ({ requireCredentialAssurance: vi.fn() }));
vi.mock("@/hooks/useStepUpAction", () => ({
  useStepUpAction: () => ({
    run: (action: (token: string) => Promise<unknown>) => action("token"),
    dialog: null,
  }),
}));

const employee = { id: "emp-1", email: "new@dubgrid.test", version: 4 } as Employee;

function renderAction() {
  const onMovedBack = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MoveBackAction
        employee={employee}
        orgId="org-1"
        pendingInviteEmail="new@dubgrid.test"
        onMovedBack={onMovedBack}
      />
    </QueryClientProvider>,
  );
  return onMovedBack;
}

describe("MoveBackAction", () => {
  afterEach(cleanup);

  it("confirms what happens, then moves them back", async () => {
    const user = userEvent.setup();
    const moved = { ...employee, email: "old@dubgrid.test" };
    fetchMoveBackEmail.mockResolvedValue({ email: "old@dubgrid.test" });
    moveEmployeeBackToOldEmail.mockResolvedValue({ employee: moved });
    const onMovedBack = renderAction();

    await user.click(await screen.findByRole("button", { name: "Move back to old email" }));
    expect(screen.getByText("Move back to old@dubgrid.test?")).toBeTruthy();
    expect(screen.getByText("The invite to new@dubgrid.test stops working.")).toBeTruthy();
    expect(moveEmployeeBackToOldEmail).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Move back" }));

    await waitFor(() => expect(onMovedBack).toHaveBeenCalledWith(moved));
    expect(moveEmployeeBackToOldEmail).toHaveBeenCalledWith({
      orgId: "org-1",
      empId: "emp-1",
      expectedVersion: 4,
    });
  });

  it("offers nothing to someone with no old email to go back to", async () => {
    fetchMoveBackEmail.mockResolvedValue({ email: null });
    renderAction();

    await waitFor(() => expect(fetchMoveBackEmail).toHaveBeenCalled());
    expect(screen.queryByRole("button")).toBeNull();
  });
});
