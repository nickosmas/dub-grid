import { render, screen } from "@testing-library/react";
import { BULK_STATUS_MAX_PEOPLE } from "@dubgrid/domain";
import { describe, expect, it, vi } from "vitest";
import { BulkStatusDialog } from "./BulkStatusDialog";

function renderFor(count: number) {
  render(
    <BulkStatusDialog
      state={{
        action: "suspend",
        eligible: Array.from({ length: count }, (_, index) => ({
          id: `emp-${index}`,
          name: `Person ${index}`,
          status: "active" as const,
          focusAreaIds: [],
        })),
        skipped: [],
        note: "",
        returnDate: "",
        result: null,
      }}
      onChange={vi.fn()}
      onConfirm={vi.fn()}
      onClose={vi.fn()}
      running={false}
    />,
  );
  return screen.getByRole("button", { name: /^suspend/i });
}

describe("BulkStatusDialog", () => {
  it("changes as many people as the server takes", () => {
    expect(renderFor(BULK_STATUS_MAX_PEOPLE)).toBeEnabled();
    expect(screen.queryByText(/people at a time/)).not.toBeInTheDocument();
  });

  it("says how many can be changed at a time instead of failing", () => {
    expect(renderFor(BULK_STATUS_MAX_PEOPLE + 1)).toBeDisabled();
    expect(screen.getByText(/You can change 100 people at a time/)).toBeInTheDocument();
  });
});
