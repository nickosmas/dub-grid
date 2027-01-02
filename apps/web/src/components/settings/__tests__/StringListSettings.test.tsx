import { useEffect, type ReactNode } from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useWizardEditorCollector } from "@/components/onboarding/WizardModeContext";
import StringListSettings, {
  type StringListSettingsProps,
} from "@/components/settings/StringListSettings";
import type { NamedItem } from "@/types";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const item = (id: number, name: string, abbr: string, more: Partial<NamedItem> = {}) =>
  ({ id, orgId: "org-1", name, abbr, sortOrder: id - 1, ...more }) satisfies NamedItem;
const rn = item(1, "Registered Nurse", "RN");
const lpn = item(2, "Licensed Practical Nurse", "LPN");
const cna = item(3, "Nursing Assistant", "CNA");

const onSave = vi.fn<StringListSettingsProps["onSave"]>();

const list = (props: Partial<StringListSettingsProps> = {}) => (
  <StringListSettings
    label="Certifications"
    items={[rn, lpn, cna]}
    onSave={onSave}
    placeholder="e.g. Registered Nurse"
    {...props}
  />
);
const button = (name: string) => screen.getByRole("button", { name });
const savedNames = () => onSave.mock.calls.at(-1)![0].map(({ name }) => name);
const shownRows = () =>
  screen.getAllByRole("button", { name: /^Edit / }).map((edit) => edit.getAttribute("aria-label"));
const usedBy = (hasDependencies: boolean, hasAnyReferences: boolean) =>
  vi.fn().mockResolvedValue({ hasDependencies, hasAnyReferences, summary: "Held by 2 staff" });

beforeEach(() => {
  onSave.mockReset().mockResolvedValue(undefined);
});

describe("a roles or certifications row", () => {
  it("saves the whole list with only that row changed", async () => {
    const user = userEvent.setup();
    render(list());

    await user.click(button("Edit Licensed Practical Nurse"));
    const name = screen.getByLabelText("Name");
    await user.clear(name);
    await user.type(name, "Practical Nurse");
    await user.click(button("Save"));

    expect(onSave).toHaveBeenCalledWith(
      [
        expect.objectContaining({ id: 1, name: "Registered Nurse", abbr: "RN" }),
        expect.objectContaining({ id: 2, name: "Practical Nurse", sortOrder: 1 }),
        expect.objectContaining({ id: 3, name: "Nursing Assistant", abbr: "CNA" }),
      ],
      [],
    );
    await waitFor(() => expect(screen.queryByLabelText("Name")).not.toBeInTheDocument());
  });

  it("gives a renamed item a new automatic abbreviation and keeps a chosen one", async () => {
    const user = userEvent.setup();
    render(list());

    await user.click(button("Edit Registered Nurse"));
    expect(screen.getByLabelText("Abbreviation")).toHaveValue("");
    await user.clear(screen.getByLabelText("Name"));
    await user.type(screen.getByLabelText("Name"), "Charge Nurse");
    expect(screen.getByText("Leave empty to use CN.")).toBeInTheDocument();
    await user.click(button("Save"));
    expect(onSave.mock.calls[0]![0][0]).toMatchObject({ name: "Charge Nurse", abbr: "CN" });

    await user.click(button("Edit Nursing Assistant"));
    expect(screen.getByLabelText("Abbreviation")).toHaveValue("CNA");
  });

  it("adds one at the end", async () => {
    const user = userEvent.setup();
    render(list());

    await user.click(button("Add certification"));
    await user.type(screen.getByLabelText("Name"), "Medication Aide");
    await user.click(button("Save"));

    expect(onSave.mock.calls[0]![0].at(-1)).toMatchObject({
      name: "Medication Aide",
      abbr: "MA",
      sortOrder: 3,
    });
    expect(onSave.mock.calls[0]![0].at(-1)!.id).toBeLessThan(0);
  });

  it("names one of the organization's own word", async () => {
    const user = userEvent.setup();
    render(list({ label: "Specialties" }));

    await user.click(button("Add specialty"));
    await user.type(screen.getByLabelText("Name"), "registered  nurse");

    expect(screen.getByText("Another specialty already uses that name.")).toBeInTheDocument();
    expect(button("Save")).toBeDisabled();
  });

  it("keeps the editor open when the save fails", async () => {
    const user = userEvent.setup();
    onSave.mockRejectedValue(new Error("nope"));
    render(list());

    await user.click(button("Edit Registered Nurse"));
    await user.type(screen.getByLabelText("Name"), " II");
    await user.click(button("Save"));

    await waitFor(() => expect(button("Save")).toBeEnabled());
    expect(screen.getByLabelText("Name")).toHaveValue("Registered Nurse II");
  });

  it("asks before opening another row drops an edit, then opens it", async () => {
    const user = userEvent.setup();
    render(list());

    await user.click(button("Edit Registered Nurse"));
    await user.type(screen.getByLabelText("Name"), " II");
    await user.click(button("Edit Nursing Assistant"));
    const dialog = await screen.findByRole("alertdialog");
    expect(screen.getByLabelText("Name")).toHaveValue("Registered Nurse II");

    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.getByLabelText("Name")).toHaveValue("Nursing Assistant"));
    expect(savedNames()[0]).toBe("Registered Nurse II");
  });

  it("shows a viewer the list with nothing to change", () => {
    render(list({ canEdit: false }));
    expect(screen.getByText("Registered Nurse")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});

describe("the order of the list", () => {
  const moveLpnUp = async (user: ReturnType<typeof userEvent.setup>) => {
    button("Reorder Licensed Practical Nurse. Use Arrow Up or Arrow Down to move.").focus();
    await user.keyboard("{ArrowUp}");
    await waitFor(() => expect(shownRows()[0]).toBe("Edit Licensed Practical Nurse"));
  };

  it("waits for Save order once a row moves", async () => {
    const user = userEvent.setup();
    render(list());
    await moveLpnUp(user);
    expect(onSave).not.toHaveBeenCalled();

    await user.click(button("Save order"));
    await waitFor(() => expect(onSave).toHaveBeenCalledOnce());
    expect(onSave.mock.calls[0]![0].map(({ id, sortOrder }) => [id, sortOrder])).toEqual([
      [2, 0],
      [1, 1],
      [3, 2],
    ]);
  });

  it("goes back on Discard", async () => {
    const user = userEvent.setup();
    render(list());
    const before = shownRows();
    await moveLpnUp(user);

    await user.click(button("Discard"));
    await waitFor(() => expect(shownRows()).toEqual(before));
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Save order" })).not.toBeInTheDocument();
  });

  it("keeps the new order on screen when it can't be saved", async () => {
    const user = userEvent.setup();
    onSave.mockRejectedValue(new Error("nope"));
    render(list());
    await moveLpnUp(user);

    await user.click(button("Save order"));
    await waitFor(() => expect(onSave).toHaveBeenCalledOnce());
    await waitFor(() => expect(button("Save order")).toBeEnabled());
    expect(shownRows()[0]).toBe("Edit Licensed Practical Nurse");
  });
});
