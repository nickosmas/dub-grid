import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Indicators from "@/components/settings/Indicators";
import {
  checkIndicatorTypeDependencies,
  deleteIndicatorType,
  type DependencyInfo,
  upsertIndicatorType,
} from "@/features/settings/client";
import type { IndicatorType } from "@/types";

vi.mock("@/features/settings/client", () => ({
  upsertIndicatorType: vi.fn(),
  deleteIndicatorType: vi.fn(),
  checkIndicatorTypeDependencies: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const note = (id: number, name: string, color = "#2563EB"): IndicatorType => ({
  id,
  orgId: "org-1",
  name,
  color,
  sortOrder: id,
});

function renderNotes(indicatorTypes: IndicatorType[]) {
  const onChange = vi.fn();
  const view = (types: IndicatorType[]) => (
    <Indicators indicatorTypes={types} orgId="org-1" onChange={onChange} canManageIndicatorTypes />
  );
  const { rerender } = render(view(indicatorTypes));
  return { onChange, update: (types: IndicatorType[]) => rerender(view(types)) };
}

describe("Schedule notes settings", () => {
  beforeEach(() => vi.clearAllMocks());

  it("saves a color from the list, or one of the organization's own", async () => {
    const user = userEvent.setup();
    vi.mocked(upsertIndicatorType).mockResolvedValue(note(1, "Shower", "#123456"));
    renderNotes([note(1, "Shower")]);

    await user.click(screen.getByRole("button", { name: "Edit Shower" }));
    expect(screen.getByRole("radio", { name: "Blue" })).toBeChecked();
    await user.click(screen.getByRole("radio", { name: "Teal" }));
    expect(screen.getByRole("radio", { name: "Teal" })).toBeChecked();

    fireEvent.change(screen.getByLabelText("Custom color"), { target: { value: "#123456" } });
    expect(screen.getByRole("radio", { name: "Teal" })).not.toBeChecked();
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(upsertIndicatorType).toHaveBeenCalledWith(
      expect.objectContaining({ id: 1, name: "Shower", color: "#123456" }),
    );
  });

  it("keeps an edit open in one note when another is archived", async () => {
    const user = userEvent.setup();
    let answer = (_uses: DependencyInfo) => {};
    vi.mocked(checkIndicatorTypeDependencies).mockReturnValue(
      new Promise<DependencyInfo>((resolve) => {
        answer = resolve;
      }),
    );
    vi.mocked(deleteIndicatorType).mockResolvedValue({ success: true });
    const { onChange } = renderNotes([note(1, "Shower"), note(2, "Readings")]);

    await user.click(screen.getByRole("button", { name: "Edit Shower" }));
    await user.click(screen.getByRole("button", { name: "Archive" }));
    await user.click(screen.getByRole("button", { name: "Edit Readings" }));
    await user.type(screen.getByLabelText("Name"), " aloud");
    answer({ hasDependencies: false, hasAnyReferences: false, summary: "" });
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "Delete" }));

    await waitFor(() => expect(onChange).toHaveBeenCalled());
    expect(screen.getByDisplayValue("Readings aloud")).toBeInTheDocument();
  });

  it("doesn't list a new note twice when it arrives before its save returns", async () => {
    const user = userEvent.setup();
    let finish = (_saved: IndicatorType) => {};
    vi.mocked(upsertIndicatorType).mockReturnValue(
      new Promise<IndicatorType>((resolve) => {
        finish = resolve;
      }),
    );
    const { onChange, update } = renderNotes([note(1, "Shower")]);

    await user.click(screen.getByRole("button", { name: "Add schedule note" }));
    await user.type(screen.getByLabelText("Name"), "Readings");
    await user.click(screen.getByRole("button", { name: "Save" }));
    const both = [note(1, "Shower"), note(2, "Readings")];
    update(both);

    expect(screen.queryByRole("button", { name: "Edit Readings" })).not.toBeInTheDocument();
    finish(note(2, "Readings"));
    expect(await screen.findByRole("button", { name: "Edit Readings" })).toBeInTheDocument();
    expect(onChange).toHaveBeenCalledWith(both);
  });

  it("won't give two notes one name", async () => {
    const user = userEvent.setup();
    renderNotes([note(1, "Shower")]);

    await user.click(screen.getByRole("button", { name: "Add schedule note" }));
    await user.type(screen.getByLabelText("Name"), " shower ");

    expect(screen.getByText("Another schedule note already uses that name.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });

  it("deletes a note nothing uses for good", async () => {
    const user = userEvent.setup();
    vi.mocked(checkIndicatorTypeDependencies).mockResolvedValue({
      hasDependencies: false,
      hasAnyReferences: false,
      summary: "",
    } as never);
    const { onChange } = renderNotes([note(1, "Shower")]);

    await user.click(screen.getByRole("button", { name: "Edit Shower" }));
    await user.click(screen.getByRole("button", { name: "Archive" }));
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "Delete" }));

    expect(deleteIndicatorType).toHaveBeenCalledWith(1, "org-1", true);
    expect(onChange).toHaveBeenCalledWith([]);
  });
});
