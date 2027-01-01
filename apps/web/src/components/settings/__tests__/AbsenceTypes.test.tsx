import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import AbsenceTypesSettings from "@/components/settings/AbsenceTypes";
import {
  checkAbsenceTypeDependencies,
  deleteAbsenceType,
  upsertAbsenceType,
} from "@/features/settings/client";
import type { AbsenceType } from "@/types";

vi.mock("@/features/settings/client", () => ({
  upsertAbsenceType: vi.fn(),
  deleteAbsenceType: vi.fn(),
  checkAbsenceTypeDependencies: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const absenceType: AbsenceType = {
  id: 1,
  orgId: "org-1",
  label: "VAC",
  name: "Vacation Leave",
  color: "#E2E8F0",
  border: "#CBD5E1",
  text: "#475569",
  sortOrder: 0,
  archivedAt: null,
};

describe("AbsenceTypesSettings previews", () => {
  it("shows the short code in code mode", () => {
    render(
      <AbsenceTypesSettings
        absenceTypes={[absenceType]}
        orgId="org-1"
        onChange={vi.fn()}
        canManageScheduleDefinitions
        shiftDisplayMode="code"
      />,
    );

    const preview = document.querySelector('[data-absence-type-preview="code"]');
    expect(preview).toHaveTextContent("VAC");
    // An absence preview is drawn in its own color, striped.
    expect((preview as HTMLElement).style.background).toContain("repeating-linear-gradient(135deg");
    expect(screen.getByText("Vacation Leave")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit Vacation Leave" })).toBeInTheDocument();
  });

  it("keeps the colored preview visible with the full name in name mode", () => {
    render(
      <AbsenceTypesSettings
        absenceTypes={[absenceType]}
        orgId="org-1"
        onChange={vi.fn()}
        canManageScheduleDefinitions
        shiftDisplayMode="name"
      />,
    );

    const preview = document.querySelector('[data-absence-type-preview="name"]');
    expect(preview).toHaveTextContent("Vacation Leave");
    // An absence preview is drawn in its own color, striped.
    expect((preview as HTMLElement).style.background).toContain("repeating-linear-gradient(135deg");
    expect(screen.getAllByText("Vacation Leave")).toHaveLength(1);
  });
});

describe("AbsenceTypesSettings editor", () => {
  beforeEach(() => vi.clearAllMocks());

  const renderList = (canManage = true) => {
    const onChange = vi.fn();
    render(
      <AbsenceTypesSettings
        absenceTypes={[absenceType, { ...absenceType, id: 2, label: "S", name: "Sick" }]}
        orgId="org-1"
        onChange={onChange}
        canManageScheduleDefinitions={canManage}
      />,
    );
    return onChange;
  };

  it("previews the color, code and name being typed, then saves that row alone", async () => {
    const user = userEvent.setup();
    const saved = { ...absenceType, label: "PTO" };
    vi.mocked(upsertAbsenceType).mockResolvedValue(saved);
    const onChange = renderList();

    await user.click(screen.getByRole("button", { name: "Edit Vacation Leave" }));
    await user.clear(screen.getByLabelText("Code"));
    await user.type(screen.getByLabelText("Code"), "pto");
    const swatches = screen.getByRole("radiogroup", { name: "Color" });
    const other = within(swatches)
      .getAllByRole("radio")
      .find((swatch) => !(swatch as HTMLInputElement).checked) as HTMLInputElement;
    await user.click(other);

    const samples = [...document.querySelectorAll('[data-absence-type-preview="sample"]')];
    expect(samples.map((sample) => sample.textContent)).toEqual(["PTO", "Vacation Leave"]);

    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(upsertAbsenceType).toHaveBeenCalledWith(
      expect.objectContaining({ id: 1, label: "PTO", color: other.value }),
    );
    expect(onChange).toHaveBeenCalledWith([saved, expect.objectContaining({ id: 2 })]);
  });

  it("says which field repeats another absence type", async () => {
    const user = userEvent.setup();
    renderList();

    await user.click(screen.getByRole("button", { name: "Add absence type" }));
    await user.type(screen.getByLabelText("Name"), "sick");
    await user.type(screen.getByLabelText("Code"), "vac");

    expect(screen.getByText("Another absence type already uses that name.")).toBeInTheDocument();
    expect(screen.getByText("Another absence type already uses that code.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });

  it("archives one in use as soon as it is confirmed", async () => {
    const user = userEvent.setup();
    vi.mocked(checkAbsenceTypeDependencies).mockResolvedValue({
      hasDependencies: true,
      hasAnyReferences: true,
      summary: "On 3 shifts",
    } as never);
    const onChange = renderList();

    await user.click(screen.getByRole("button", { name: "Edit Sick" }));
    await user.click(screen.getByRole("button", { name: "Archive" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog.querySelector(".lucide-archive")).not.toBeNull();
    await user.click(within(dialog).getByRole("button", { name: "Archive" }));

    expect(deleteAbsenceType).toHaveBeenCalledWith(2, "org-1", false);
    expect(onChange).toHaveBeenCalledWith([absenceType]);
  });

  it("offers no change to someone who can only look", () => {
    renderList(false);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
