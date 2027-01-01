import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { SelectableTag } from "@/components/ui/selectable-tag";

describe("SelectableTag", () => {
  it("is pressed while it is chosen, and never draws itself as a filled blue pill", () => {
    render(<SelectableTag selected>North</SelectableTag>);

    const button = screen.getByRole("button", { name: "North" });

    expect(button).toHaveAttribute("aria-pressed", "true");
    expect(button).not.toHaveAttribute("style");
    expect(button.querySelector(".dg-pill-action-circle")).toBeInTheDocument();
  });

  it("is not pressed until it is chosen", async () => {
    const user = userEvent.setup();
    const handleClick = vi.fn();

    const { rerender } = render(
      <SelectableTag selected={false} onClick={handleClick}>
        South
      </SelectableTag>,
    );

    const button = screen.getByRole("button", { name: "South" });
    expect(button).toHaveAttribute("aria-pressed", "false");

    await user.click(button);
    expect(handleClick).toHaveBeenCalledOnce();

    rerender(<SelectableTag selected>South</SelectableTag>);
    expect(button).toHaveAttribute("aria-pressed", "true");
  });

  it("truncates a long interactive label without changing its accessible name", () => {
    render(<SelectableTag selected={false}>Journal Listed Christian Science Nurse</SelectableTag>);

    const button = screen.getByRole("button", {
      name: "Journal Listed Christian Science Nurse",
    });
    expect(button).toHaveClass("dg-pill-action");
    expect(button).not.toHaveAttribute("title");
    expect(screen.getByText("Journal Listed Christian Science Nurse")).toHaveClass(
      "dg-pill-action-label",
    );
  });
});
