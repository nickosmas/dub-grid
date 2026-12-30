import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Employee } from "@/types";
import { MoveEmailDialog } from "./MoveEmailDialog";

const { moveEmployeeToNewEmail, EmployeeContactConflictError, toastError } = vi.hoisted(() => ({
  moveEmployeeToNewEmail: vi.fn(),
  EmployeeContactConflictError: class extends Error {},
  toastError: vi.fn(),
}));

vi.mock("@/features/employees/client", () => ({
  moveEmployeeToNewEmail,
  EmployeeContactConflictError,
}));
vi.mock("@/components/AuthProvider", () => ({
  useAuth: () => ({ user: { id: "me", email: "me@dubgrid.test" } }),
}));
vi.mock("sonner", () => ({
  toast: { error: toastError, success: vi.fn(), warning: vi.fn() },
}));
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

    expect(screen.getByText("People change their own email")).toBeTruthy();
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

  it("shows a taken email under the field until the address changes", async () => {
    const user = userEvent.setup();
    const message = "That email is already used by another person.";
    moveEmployeeToNewEmail.mockRejectedValueOnce(new EmployeeContactConflictError(message));
    renderDialog(true);

    await user.click(screen.getByRole("button", { name: "Move to a new email" }));
    const field = screen.getByLabelText("New email");
    const submit = screen.getByRole<HTMLButtonElement>("button", { name: "Move and invite" });
    await user.type(field, "taken@dubgrid.test");
    await user.click(submit);

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(message);
    expect(field.getAttribute("aria-describedby")).toBe(alert.id);
    expect(submit.disabled).toBe(true);
    expect(toastError).not.toHaveBeenCalled();

    await user.type(field, "x");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(submit.disabled).toBe(false);
  });

  it("catches the viewer's own email before anything is sent", async () => {
    const user = userEvent.setup();
    moveEmployeeToNewEmail.mockClear();
    renderDialog(true);

    await user.click(screen.getByRole("button", { name: "Move to a new email" }));
    await user.type(screen.getByLabelText("New email"), "Me@DubGrid.test");

    expect(screen.getByRole("alert").textContent).toBe(
      "That's your email. Margaret can't move in with you.",
    );
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "Move and invite" }).disabled,
    ).toBe(true);
    expect(moveEmployeeToNewEmail).not.toHaveBeenCalled();
  });

  it("only says whose email it is to someone who can't move them", () => {
    renderDialog(false);

    expect(screen.getByText("Ask Margaret to change it on their profile.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Move to a new email" })).toBeNull();
  });
});
