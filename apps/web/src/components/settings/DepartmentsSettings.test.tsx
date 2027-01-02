import { useState } from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { makeDepartment, makeFocusArea } from "@/__tests__/factories";
import { useWizardEditorCollector } from "@/components/onboarding/WizardModeContext";
import {
  checkDepartmentDependencies,
  checkFocusAreaDependencies,
  saveDepartments,
  saveFocusAreas,
} from "@/features/settings/client";
import type { Department, FocusArea } from "@/types";
import DepartmentsSettings from "./DepartmentsSettings";

vi.mock("@/features/settings/client", () => ({
  saveDepartments: vi.fn(),
  saveFocusAreas: vi.fn(),
  checkDepartmentDependencies: vi.fn(),
  checkFocusAreaDependencies: vi.fn(),
}));
vi.mock("@/lib/sentry", () => ({ captureException: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const nursing = makeDepartment({ id: 1, name: "Nursing", type: "scheduled", sortOrder: 0 });
const kitchen = makeDepartment({ id: 2, name: "Kitchen", type: "scheduled", sortOrder: 1 });
const hr = makeDepartment({ id: 3, name: "HR", type: "management", sortOrder: 0 });
const area = (id: number, name: string, departmentId: number, sortOrder: number) =>
  makeFocusArea({ id, name, departmentId, sortOrder });
const AREAS = [area(11, "Cedar", 1, 0), area(12, "Birch", 1, 1), area(13, "Kitchen", 2, 2)];

const IN_USE = { hasDependencies: true, hasAnyReferences: true, summary: "Used by 3 people" };
const UNUSED = { hasDependencies: false, hasAnyReferences: false, summary: "" };

let nextId = 100;

/** What the server does: gives new rows an id, archives what a list leaves out. */
beforeEach(() => {
  nextId = 100;
  vi.clearAllMocks();
  vi.mocked(saveDepartments).mockImplementation(async (_org, items) =>
    items.map((item) => (item.id < 0 ? { ...item, id: nextId++ } : item)),
  );
  vi.mocked(saveFocusAreas).mockImplementation(async (_org, upserts, deletes) => ({
    upserts: upserts.map((item) => ({
      ok: true as const,
      item: { ...item, id: item.id ?? nextId++ } as FocusArea,
    })),
    deletes: deletes.map(({ itemId }) => ({ ok: true as const, itemId })),
  }));
});

function Harness({ wizard }: { wizard?: boolean }) {
  const [departments, setDepartments] = useState<Department[]>([nursing, kitchen, hr]);
  const [focusAreas, setFocusAreas] = useState<FocusArea[]>(AREAS);
  const { Provider, saveAll } = useWizardEditorCollector();
  const settings = (
    <DepartmentsSettings
      departments={departments}
      focusAreas={focusAreas}
      orgId="org-1"
      focusAreaLabel="Wings"
      departmentLabel="Departments"
      canManageFocusAreas
      onDepartmentsChange={setDepartments}
      onFocusAreasChange={setFocusAreas}
    />
  );
  return wizard ? (
    <>
      <Provider>{settings}</Provider>
      <button onClick={() => void saveAll()}>Continue</button>
    </>
  ) : (
    settings
  );
}

const sentDepartments = () =>
  vi
    .mocked(saveDepartments)
    .mock.calls.at(-1)![1]
    .map(({ id, name }) => [id, name]);

describe("department editors", () => {
  it("saves one department and sends the rest as they were", async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await user.click(screen.getByRole("button", { name: "Edit Kitchen" }));
    const name = screen.getByLabelText("Department name");
    await user.clear(name);
    await user.type(name, "Dining Services Department");
    await user.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Department saved"));
    expect(sentDepartments()).toEqual([
      [3, "HR"],
      [1, "Nursing"],
      [2, "Dining Services Department"],
    ]);
    // The server takes 20 characters at most.
    expect(vi.mocked(saveDepartments).mock.calls[0][1][2].abbr).toBe("Dining Services Depa");
    // Its only wing is the department itself, so the name follows.
    expect(vi.mocked(saveFocusAreas).mock.calls[0][1]).toEqual([
      expect.objectContaining({ id: 13, name: "Dining Services Department", departmentId: 2 }),
    ]);
    expect(screen.queryByLabelText("Department name")).not.toBeInTheDocument();
  });

  it("splits into wings with the department's own section first", async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await user.click(screen.getByRole("button", { name: "Edit Kitchen" }));
    expect(screen.queryByLabelText("Wing name")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Split into wings" }));
    const wings = screen.getAllByLabelText("Wing name");
    expect(wings[0]).toHaveValue("Kitchen");
    expect(wings[1]).toHaveFocus();
    await user.keyboard("Bakery");
    await user.click(screen.getByRole("button", { name: "Save" }));

    await screen.findByText("Wings: Kitchen, Bakery");
    expect(vi.mocked(saveFocusAreas).mock.calls[0].slice(1)).toEqual([
      [expect.objectContaining({ name: "Bakery", departmentId: 2, sortOrder: 3 })],
      [],
    ]);
    expect(vi.mocked(saveFocusAreas).mock.calls[0][1][0]).not.toHaveProperty("id");
  });

  it("archives a department at once, after saying who uses it", async () => {
    const user = userEvent.setup();
    vi.mocked(checkDepartmentDependencies).mockResolvedValue(IN_USE);
    render(<Harness />);

    await user.click(screen.getByRole("button", { name: "Edit Nursing" }));
    await user.click(screen.getByRole("button", { name: "Archive department" }));
    const dialog = await screen.findByRole("alertdialog", { name: 'Archive "Nursing"?' });
    expect(dialog).toHaveTextContent(
      "Nursing is used by 3 people. It stays on past schedules but can't be picked for anything new.",
    );
    await user.click(within(dialog).getByRole("button", { name: "Archive" }));

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Nursing archived"));
    expect(sentDepartments()).toEqual([
      [3, "HR"],
      [2, "Kitchen"],
    ]);
    expect(vi.mocked(saveDepartments).mock.calls[0][3]).toEqual([]);
    expect(vi.mocked(saveFocusAreas).mock.calls[0][2]).toEqual([
      { itemId: 11, hard: false },
      { itemId: 12, hard: false },
    ]);
    expect(screen.queryByText("Nursing")).not.toBeInTheDocument();
  });

  it("holds an archived wing until Save, and deletes one nothing uses", async () => {
    const user = userEvent.setup();
    vi.mocked(checkFocusAreaDependencies).mockResolvedValue(UNUSED);
    render(<Harness />);

    await user.click(screen.getByRole("button", { name: "Edit Nursing" }));
    await user.click(screen.getByRole("button", { name: "Archive Birch" }));
    const dialog = await screen.findByRole("alertdialog", { name: 'Delete "Birch"?' });
    await user.click(within(dialog).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(screen.getByText("No separate wings")).toBeInTheDocument());
    expect(saveDepartments).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(vi.mocked(saveFocusAreas).mock.calls[0][2]).toEqual([{ itemId: 12, hard: true }]);
  });

  it("keeps a new department open over its saved row when its wing fails", async () => {
    const user = userEvent.setup();
    vi.mocked(saveFocusAreas).mockRejectedValueOnce(new Error("offline"));
    render(<Harness />);

    await user.click(screen.getByRole("button", { name: "Add department" }));
    await user.type(screen.getByLabelText("Department name"), "Laundry");
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Laundry saved, but the wings didn't update. Review and try again.",
      ),
    );

    // The retry names the department that now exists rather than adding another.
    expect(await screen.findByLabelText("Department name")).toHaveValue("Laundry");
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Department saved"));
    expect(sentDepartments()).toContainEqual([100, "Laundry"]);
    expect(vi.mocked(saveFocusAreas).mock.calls[1][1]).toEqual([
      expect.objectContaining({ name: "Laundry", departmentId: 100 }),
    ]);
    expect(screen.getAllByText("Laundry")).toHaveLength(1);
  });

  it("refuses a name another team has, and says what archiving a team does", async () => {
    const user = userEvent.setup();
    vi.mocked(checkDepartmentDependencies).mockResolvedValue({ ...UNUSED, hasAnyReferences: true });
    render(<Harness />);

    await user.click(screen.getByRole("button", { name: "Add team" }));
    await user.type(screen.getByLabelText("Team name"), "hr");
    expect(screen.getByRole("alert")).toHaveTextContent("Another team already uses that name.");
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Cancel" }));

    await user.click(screen.getByRole("button", { name: "Edit HR" }));
    await user.click(screen.getByRole("button", { name: "Archive" }));
    expect(await screen.findByRole("alertdialog")).toHaveTextContent(
      "Its people keep their access, but nobody new can be added to it.",
    );
  });

  it("shows a new order at once and saves it only on Save order", async () => {
    const user = userEvent.setup();
    render(<Harness />);

    screen.getByRole("button", { name: /reorder kitchen/i }).focus();
    await user.keyboard("{ArrowUp}");
    const first = () => screen.getAllByRole("button", { name: /^Edit / })[0];
    expect(first()).toHaveAccessibleName("Edit Kitchen");
    expect(saveDepartments).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Discard" }));
    expect(first()).toHaveAccessibleName("Edit Nursing");
    expect(screen.queryByRole("button", { name: "Save order" })).not.toBeInTheDocument();

    screen.getByRole("button", { name: /reorder kitchen/i }).focus();
    await user.keyboard("{ArrowUp}");
    await user.click(screen.getByRole("button", { name: "Save order" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Order saved"));
    expect(sentDepartments()).toEqual([
      [3, "HR"],
      [2, "Kitchen"],
      [1, "Nursing"],
    ]);
    expect(first()).toHaveAccessibleName("Edit Kitchen");
    expect(screen.queryByRole("button", { name: "Save order" })).not.toBeInTheDocument();
  });
});

describe("departments in the onboarding wizard", () => {
  it("keeps every row open and saves both sections once, on Continue", async () => {
    const user = userEvent.setup();
    render(<Harness wizard />);

    expect(screen.getAllByLabelText("Department name")).toHaveLength(2);
    expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Add department" }));
    await user.type(screen.getAllByLabelText("Department name")[2], "Laundry");
    await user.click(screen.getByRole("button", { name: "Add team" }));
    await user.type(screen.getAllByLabelText("Team name")[1], "Reception");
    expect(saveDepartments).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Continue" }));

    await waitFor(() => expect(saveDepartments).toHaveBeenCalledTimes(2));
    expect(vi.mocked(saveDepartments).mock.calls[0][1].map(({ name }) => name)).toContain(
      "Laundry",
    );
    expect(sentDepartments().map(([, name]) => name)).toContain("Reception");
  });
});
