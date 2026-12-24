import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Employee } from "@/types";
import { MoveEmailDialog } from "./MoveEmailDialog";

const moveEmployeeToNewEmail = vi.hoisted(() => vi.fn());

vi.mock("@/features/employees/client", () => ({ moveEmployeeToNewEmail }));
vi.mock("@/features/account/client", () => ({ requireCredentialAssurance: vi.fn() }));
vi.mock("@/hooks/useStepUpAction", () => ({
  useStepUpAction: () => ({
    run: (action: (token: string) => Promise<unknown>) => action("token"),
    dialog: null,
  }),
}));

const employee = {
  id: "emp-1",
  firstName: "Margaret",
  email: "old@dubgrid.test",
  version: 3,
} as Employee;

function renderDialog(canMove: boolean) {
  const onMoved = vi.fn();
  render(
    <MoveEmailDialog
      employee={employee}
      orgId="org-1"
      orgName="Calm Haven"
      canMove={canMove}
      onMoved={onMoved}
      onClose={vi.fn()}
    />,
  );
  return { onMoved };
}

describe("MoveEmailDialog", () => {
  afterEach(cleanup);

  it("explains first, then grows into the move and sends the new email", async () => {
    const user = userEvent.setup();
    moveEmployeeToNewEmail.mockResolvedValue({ employee, invited: true });
    const { onMoved } = renderDialog(true);

    expect(screen.getByText("Only users can change their own email")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Move and invite" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Move to a new email" }));

    expect(screen.getByText("Margaret can't open Calm Haven with it.")).toBeTruthy();
    const submit = screen.getByRole<HTMLButtonElement>("button", { name: "Move and invite" });
    expect(submit.disabled).toBe(true);
    await user.type(screen.getByLabelText("New email"), " New@DubGrid.test ");
    await user.click(submit);

    await waitFor(() => expect(onMoved).toHaveBeenCalledWith(employee));
    expect(moveEmployeeToNewEmail).toHaveBeenCalledWith({
      orgId: "org-1",
      empId: "emp-1",
      email: "new@dubgrid.test",
      expectedVersion: 3,
    });
  });

  it("only says whose email it is to someone who can't move them", () => {
    renderDialog(false);

    expect(screen.getByText("Ask Margaret to change it on their profile.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Move to a new email" })).toBeNull();
  });
});
